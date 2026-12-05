import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { createLogger, requestLogger } from "./logger.js";
import { rankStations } from "./profitability.js";

// Strict objects: unknown fields are rejected, not silently ignored.
const compareRequest = z.strictObject({
  consumption: z.number().positive().max(50),
  liters: z.number().positive().max(200),
  stations: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(64),
        pricePerLiter: z.number().positive().max(10),
        distanceKm: z.number().nonnegative().max(500),
      }),
    )
    .min(1)
    .max(100),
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
  if (status >= 500) req.log.error({ err }, "unhandled error");
  res.status(status).json({ error: status >= 500 ? "Internal error" : "Invalid request" });
};

export function createApp({ requestsPerMinute = 60, logger = createLogger() } = {}) {
  const app = express();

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
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: requestsPerMinute,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests" },
    }),
  );

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/compare", requireJson, express.json({ limit: "32kb" }), (req, res) => {
    const parsed = compareRequest.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: z.prettifyError(parsed.error) });
      return;
    }

    const { stations, consumption, liters } = parsed.data;
    const ranked = rankStations(stations, { consumption }, liters);

    res.json({
      stations: ranked.map((s) => ({
        ...s,
        tripLiters: roundToCents(s.tripLiters),
        totalCost: roundToCents(s.totalCost),
        savings: roundToCents(s.savings),
      })),
    });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(handleError);

  return app;
}
