import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/app.js";

describe("POST /api/compare", () => {
  it("returns ranked stations with amounts rounded to cents", async () => {
    const response = await request(app)
      .post("/api/compare")
      .send({
        consumption: 6,
        liters: 40,
        stations: [
          { id: "A", pricePerLiter: 1.75, distanceKm: 2 },
          { id: "B", pricePerLiter: 1.69, distanceKm: 12 },
        ],
      });

    expect(response.status).toBe(200);
    expect(response.body.stations[0]).toMatchObject({ id: "B", totalCost: 70.03, savings: 0.39 });
  });

  it("rejects invalid parameters", async () => {
    const response = await request(app)
      .post("/api/compare")
      .send({ consumption: -1, liters: 40, stations: [] });

    expect(response.status).toBe(400);
  });

  it("rejects malformed JSON", async () => {
    const response = await request(app)
      .post("/api/compare")
      .set("Content-Type", "application/json")
      .send("{oops");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid request" });
  });
});
