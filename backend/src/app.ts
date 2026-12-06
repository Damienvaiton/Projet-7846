import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { createLogger, requestLogger } from "./logger.js";
import type { Ranked } from "./profitability.js";
import { createBrands, type Brands } from "./services/brands.js";
import { createCompare, type RouteCost } from "./services/compare.js";
import { createFuelPrices, FUELS } from "./services/fuel-prices.js";
import { createGeocoding } from "./services/geocoding.js";
import type { Fetch } from "./services/http.js";
import { createRouting, type Route } from "./services/routing.js";
import { createSearch, type Found, type OutOfStock } from "./services/search.js";
import { createVehicles } from "./services/vehicles.js";
import type { Point } from "./services/geo.js";

const point = {
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
};

/** How the driver wants to drive. */
const driving = { avoidHighways: z.boolean().default(false) };

const refill = {
  ...driving,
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

const planRequest = z
  .strictObject({
    ...point,
    ...driving,
    destination: z.strictObject(point),
    corridorKm: z.number().int().min(1).max(10),
    fuel: z.enum(FUELS),
    consumption: z.number().positive().max(50),
    tank: z.number().min(3).max(200),
    startLiters: z.number().min(0).max(200),
    hourlyValue: z.number().min(0).max(200).default(0),
  })
  .refine((plan) => plan.startLiters <= plan.tank, {
    message: "startLiters cannot exceed the tank size",
    path: ["startLiters"],
  });

const compareRequest = z.strictObject({
  ...point,
  destination: z.strictObject(point),
  consumption: z.number().positive().max(50),
  pricePerLiter: z.number().min(0.3).max(5),
  hourlyValue: z.number().min(0).max(200).default(0),
  tollPer100Km: z.number().min(0).max(30).default(9),
});

const vehicleRequest = z.strictObject({
  query: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[\p{L}\p{N}]/u),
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

/** What is sent about a station: internal data replaced by the brand. */
const publish = <T extends { id: string; hours: unknown }>(
  { hours: _hours, ...station }: T,
  brands: Brands,
) => ({ ...station, brand: brands.get(station.id) ?? null });

const toResponse = ({ etaMin: _etaMin, extraLiters: _liters, ...s }: Ranked<Found>, brands: Brands) => ({
  ...publish(s, brands),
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

const routeResponse = (route: Route) => ({
  distanceKm: round2(route.distanceKm),
  durationMin: Math.round(route.durationMin),
  path: simplify(route.path),
  highways: route.highways,
});

const costResponse = (c: RouteCost) => ({
  ...c,
  distanceKm: round2(c.distanceKm),
  durationMin: Math.round(c.durationMin),
  highwayKm: round2(c.highwayKm),
  liters: round2(c.liters),
  fuelCost: round2(c.fuelCost),
  tollCost: round2(c.tollCost),
  timeCost: round2(c.timeCost),
  totalCost: round2(c.totalCost),
});

const shortageResponse = (s: OutOfStock, brands: Brands) => ({
  ...publish(s, brands),
  distanceKm: round2(s.distanceKm),
});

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
  now = undefined as (() => Date) | undefined,
  brands = undefined as ReturnType<typeof createBrands> | undefined,
} = {}) {
  const app = express();

  const routing = createRouting(fetcher, { spacingMs: routingSpacingMs });
  const compareRoutes = createCompare(routing);
  const search = createSearch(
    createFuelPrices(fetcher),
    routing,
    (reason) => logger.warn({ reason }, "routing failed, distances estimated"),
    now,
  );
  const findBrands =
    brands ??
    createBrands(fetcher, {
      onFailure: (reason) => logger.warn({ reason }, "brand names unavailable"),
    });
  const searchAddress = createGeocoding(fetcher);
  const searchCars = createVehicles(fetcher);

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
  const cars = external(30);

  app.post("/api/nearby", ...searches, async (req, res) => {
    const parsed = nearbyRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { latitude, longitude, radiusKm, ...options } = parsed.data;
    const [{ stations, outOfStock, closedCount }, names] = await Promise.all([
      search.nearby({ latitude, longitude }, radiusKm, options),
      findBrands(),
    ]);
    res.json({
      stations: stations.map((s) => toResponse(s, names)),
      outOfStock: outOfStock.map((s) => shortageResponse(s, names)),
      closedCount,
    });
  });

  app.post("/api/route", ...searches, async (req, res) => {
    const parsed = routeRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { latitude, longitude, destination, corridorKm, ...options } = parsed.data;
    const [{ route, stations, outOfStock, closedCount }, names] = await Promise.all([
      search.alongRoute({ latitude, longitude }, destination, corridorKm, options),
      findBrands(),
    ]);
    res.json({
      route: routeResponse(route),
      stations: stations.map((s) => toResponse(s, names)),
      outOfStock: outOfStock.map((s) => shortageResponse(s, names)),
      closedCount,
    });
  });

  app.post("/api/plan", ...searches, async (req, res) => {
    const parsed = planRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { latitude, longitude, destination, corridorKm, ...car } = parsed.data;
    const [found, names] = await Promise.all([
      search.plan({ latitude, longitude }, destination, corridorKm, car),
      findBrands(),
    ]);
    const { route, result, reserveLiters, averagePrice, outOfStock, closedCount } = found;
    const base = {
      route: routeResponse(route),
      reserveLiters: round2(reserveLiters),
      // Consumption adjusted to the speed of the trip.
      tripConsumption: round2(found.tripConsumption),
      averagePrice: averagePrice === null ? null : Math.round(averagePrice * 1000) / 1000,
      outOfStock: outOfStock.map((s) => shortageResponse(s, names)),
      closedCount,
    };
    if (!result.feasible) {
      res.json({ ...base, feasible: false, reachableKm: Math.floor(result.reachableKm) });
      return;
    }

    const totalLiters = result.refuels.reduce((sum, r) => sum + r.liters, 0);
    const totalCost = result.refuels.reduce((sum, r) => sum + r.cost, 0);
    res.json({
      ...base,
      feasible: true,
      arrivalLiters: round2(result.arrivalLiters),
      totalLiters: round2(totalLiters),
      totalCost: round2(totalCost),
      // Compared with buying the same liters at the average price of the route.
      savingsVsAverage:
        averagePrice === null ? 0 : round2(averagePrice * totalLiters - totalCost),
      stops: result.refuels.map(({ station, liters, cost, arrivalLiters, departureLiters }) => ({
        ...publish(station, names),
        extraLiters: undefined,
        etaMin: Math.round(station.etaMin),
        alongKm: round2(station.alongKm),
        extraKm: round2(station.extraKm),
        extraMin: Math.round(station.extraMin),
        liters,
        cost: round2(cost),
        arrivalLiters,
        departureLiters,
      })),
    });
  });

  app.post("/api/compare", ...searches, async (req, res) => {
    const parsed = compareRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { latitude, longitude, destination, ...options } = parsed.data;
    const { withMotorways, without, avoidanceFailed, savingsWithout } = await compareRoutes(
      { latitude, longitude },
      destination,
      options,
    );
    res.json({
      withMotorways: costResponse(withMotorways),
      without: costResponse(without),
      avoidanceFailed,
      savingsWithout: round2(savingsWithout),
    });
  });

  app.post("/api/vehicles", ...cars, async (req, res) => {
    const parsed = vehicleRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }
    res.json({ vehicles: await searchCars(parsed.data.query) });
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
