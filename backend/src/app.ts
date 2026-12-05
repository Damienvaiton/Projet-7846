import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { createLogger, requestLogger } from "./logger.js";
import { createFuelPrices, FUELS } from "./services/fuel-prices.js";
import { createGeocoding } from "./services/geocoding.js";
import type { Fetch } from "./services/http.js";
import { createNearby } from "./services/nearby.js";
import { createRouting } from "./services/routing.js";

// Strict objects: unknown fields are rejected, not silently ignored.
const nearbyRequest = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  fuel: z.enum(FUELS),
  consumption: z.number().positive().max(50),
  liters: z.number().positive().max(200),
  radiusKm: z.number().int().min(1).max(30),
});

const geocodeRequest = z.strictObject({
  query: z.string().trim().min(3).max(200),
});

const roundToCents = (value: number) => Math.round(value * 100) / 100;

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
  requestsPerMinute = 60,
  logger = createLogger(),
  fetcher = fetch as Fetch,
  routingSpacingMs = undefined as number | undefined,
} = {}) {
  const app = express();

  const rankNearby = createNearby(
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
  // Stricter limit: these routes call external services.
  const external = [limiter(Math.min(20, requestsPerMinute)), requireJson, express.json({ limit: "2kb" })];

  app.post("/api/nearby", ...external, async (req, res) => {
    const parsed = nearbyRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const ranked = await rankNearby(parsed.data);
    res.json({
      stations: ranked.map((s) => ({
        ...s,
        distanceKm: roundToCents(s.distanceKm),
        tripLiters: roundToCents(s.tripLiters),
        totalCost: roundToCents(s.totalCost),
        savings: roundToCents(s.savings),
      })),
    });
  });

  app.post("/api/geocode", ...external, async (req, res) => {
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
