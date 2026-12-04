import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { rankStations } from "./profitability.js";

const compareRequest = z.object({
  consumption: z.number().positive().max(50),
  liters: z.number().positive().max(200),
  stations: z
    .array(
      z.object({
        id: z.string().min(1),
        pricePerLiter: z.number().positive().max(10),
        distanceKm: z.number().nonnegative().max(500),
      }),
    )
    .min(1)
    .max(100),
});

const roundToCents = (value: number) => Math.round(value * 100) / 100;

export const app = express();
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/compare", (req, res) => {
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

// Malformed JSON, oversized body, etc.: JSON answer without internal details.
const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof err?.status === "number" ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Internal error" : "Invalid request" });
};
app.use(handleError);
