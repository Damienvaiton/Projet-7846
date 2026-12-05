import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { createLogger, requestLogger } from "./logger.js";
import type { Ranked } from "./profitability.js";
import { createFuelPrices, FUELS } from "./services/fuel-prices.js";
import { createGeocoding } from "./services/geocoding.js";
import type { Fetch } from "./services/http.js";
import { createRouting } from "./services/routing.js";
import { createSearch, type Found } from "./services/search.js";
import type { Point } from "./services/geo.js";

const point = {
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
};

const refill = {
  fuel: z.enum(FUELS),
  consumption: z.number().positive().max(50),
  liters: z.number().positive().max(200),
  hourlyValue: z.number().min(0).max(200).default(0),
  rangeKm: z.number().positive().max(5_000).optional(),
};

// Strict objects: unknown fields are rejected, not silently ignored.
const nearbyRequest = z.strictObject({
  ...point,
  ...refill,
  radiusKm: z.number().int().min(1).max(30),
});

const routeRequest = z.strictObject({
  ...point,
  ...refill,
  destination: z.strictObject(point),
  corridorKm: z.number().int().min(1).max(10),
});

const geocodeRequest = z.strictObject({
  query: z
    .string()
    .trim()
    .min(3)
    .max(200)
    .regex(/^[\p{L}\p{N}]/u),
});

const round2 = (value: number) => Math.round(value * 100) / 100;

const toResponse = (s: Ranked<Found>) => ({
  ...s,
  distanceKm: round2(s.distanceKm),
  extraKm: round2(s.extraKm),
  extraMin: Math.round(s.extraMin),
  tripLiters: round2(s.tripLiters),
  totalCost: round2(s.totalCost),
  timeCost: round2(s.timeCost),
  savings: round2(s.savings),
  worthFromLiters: s.worthFromLiters === null ? null : Math.ceil(s.worthFromLiters),
});

/** Thins a path out: the map does not need every point. */
const simplify = (path: Point[]) => {
  const step = Math.ceil(path.length / 500);
  return path
    .filter((_, i) => i % step === 0 || i === path.length - 1)
    .map((p) => [p.latitude, p.longitude]);
};

// Requiring JSON also forces a CORS preflight on cross-origin browser calls.
const requireJson: RequestHandler = (req, res, next) => {
  if (!req.is("application/json")) {
    res.status(415).json({ error: "Content-Type must be application/json" });
    return;
  }
  next();
};

// Malformed JSON, oversized body, etc.: JSON answer without internal details.
const handleError: ErrorRequestHandler = (err, req, res, _next) => {
  const status = typeof err?.status === "number" ? err.status : 500;
  if (status >= 500) req.log.error({ err }, "request failed");
  const message =
    status === 502 ? "Data service unavailable" : status >= 500 ? "Internal error" : "Invalid request";
  res.status(status).json({ error: message });
};

const limiter = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests" },
  });

export function createApp({
  requestsPerMinute = 120,
  logger = createLogger(),
  fetcher = fetch as Fetch,
  routingSpacingMs = undefined as number | undefined,
} = {}) {
  const app = express();

  const search = createSearch(
    createFuelPrices(fetcher),
    createRouting(fetcher, { spacingMs: routingSpacingMs }),
    (reason) => logger.warn({ reason }, "routing failed, distances estimated"),
  );
  const searchAddress = createGeocoding(fetcher);

  app.disable("x-powered-by");
  // Only a local proxy (Vite) may set the client address through X-Forwarded-For.
  app.set("trust proxy", "loopback");
  // First, so that rejected requests are logged too.
  app.use(requestLogger(logger));

  // JSON API: no content may be loaded or framed.
  app.use(
    helmet({
      // HSTS in production only: on https://localhost it would stick for a year.
      strictTransportSecurity: process.env.NODE_ENV === "production",
      xFrameOptions: { action: "deny" },
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(limiter(requestsPerMinute));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // POST keeps positions and addresses out of URLs, hence out of access logs.
  // Separate limits for the routes calling external services: address
  // suggestions are frequent and cheap, station searches are rare and costly.
  const external = (limit: number) => [
    limiter(Math.min(limit, requestsPerMinute)),
    requireJson,
    express.json({ limit: "2kb" }),
  ];
  const searches = external(20);
  const suggestions = external(60);

  app.post("/api/nearby", ...searches, async (req, res) => {
    const parsed = nearbyRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { latitude, longitude, radiusKm, ...options } = parsed.data;
    const stations = await search.nearby({ latitude, longitude }, radiusKm, options);
    res.json({ stations: stations.map(toResponse) });
  });

  app.post("/api/route", ...searches, async (req, res) => {
    const parsed = routeRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { latitude, longitude, destination, corridorKm, ...options } = parsed.data;
    const { route, stations } = await search.alongRoute(
      { latitude, longitude },
      destination,
      corridorKm,
      options,
    );
    res.json({
      route: {
        distanceKm: round2(route.distanceKm),
        durationMin: Math.round(route.durationMin),
        path: simplify(route.path),
      },
      stations: stations.map(toResponse),
    });
  });

  app.post("/api/geocode", ...suggestions, async (req, res) => {
    const parsed = geocodeRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }
    res.json({ addresses: await searchAddress(parsed.data.query) });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(handleError);

  return app;
}
