import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp as buildApp } from "../src/app.js";
import { createLogger } from "../src/logger.js";

// Keeps the test output quiet.
const silent = createLogger({ write: () => {} });
const createApp = (options: { requestsPerMinute?: number } = {}) =>
  buildApp({ logger: silent, ...options });

const validBody = {
  consumption: 6,
  liters: 40,
  stations: [
    { id: "A", pricePerLiter: 1.75, distanceKm: 2 },
    { id: "B", pricePerLiter: 1.69, distanceKm: 12 },
  ],
};

const compare = (body: string | object) =>
  request(createApp()).post("/api/compare").set("Content-Type", "application/json").send(body);

describe("POST /api/compare", () => {
  it("returns ranked stations with amounts rounded to cents", async () => {
    const response = await compare(validBody);

    expect(response.status).toBe(200);
    expect(response.body.stations[0]).toMatchObject({ id: "B", totalCost: 70.03, savings: 0.39 });
  });

  it("rejects invalid parameters", async () => {
    const response = await compare({ consumption: -1, liters: 40, stations: [] });

    expect(response.status).toBe(400);
  });

  it("rejects unknown fields", async () => {
    const response = await compare({ ...validBody, admin: true });

    expect(response.status).toBe(400);
  });

  it("rejects malformed JSON without leaking details", async () => {
    const response = await compare("{oops");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid request" });
  });

  it("rejects a non-JSON content type", async () => {
    const response = await request(createApp())
      .post("/api/compare")
      .set("Content-Type", "text/plain")
      .send("hello");

    expect(response.status).toBe(415);
  });

  it("rejects an oversized body", async () => {
    const response = await compare({ ...validBody, padding: "x".repeat(40_000) });

    expect(response.status).toBe(413);
  });
});

describe("hardening", () => {
  it("sends security headers", async () => {
    const { headers } = await request(createApp()).get("/api/health");

    expect(headers["content-security-policy"]).toContain("default-src 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  it("limits the request rate", async () => {
    const app = createApp({ requestsPerMinute: 2 });
    await request(app).get("/api/health");
    await request(app).get("/api/health");
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(429);
  });

  it("answers unknown routes in JSON", async () => {
    const response = await request(createApp()).get("/nope");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Not found" });
  });
});

describe("request logs", () => {
  it("records method, path and status without personal data", async () => {
    const lines: string[] = [];
    const logger = createLogger({ write: (line: string) => void lines.push(line) });

    await request(buildApp({ logger }))
      .post("/api/compare?lat=48.8566")
      .set("Authorization", "Bearer secret-token")
      .set("X-Forwarded-For", "203.0.113.7")
      .send({ ...validBody, note: "private-note" });

    const output = lines.join("");
    expect(JSON.parse(lines[0]!)).toMatchObject({
      req: { method: "POST", path: "/api/compare" },
      res: { statusCode: 400 },
    });
    expect(output).not.toMatch(/48\.8566|secret-token|203\.0\.113\.7|private-note/);
  });
});
