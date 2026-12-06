import { describe, expect, it } from "vitest";
import { averageKmh, consumptionFactor, fuelLiters } from "../src/consumption.js";

describe("consumptionFactor", () => {
  it("is lowest on a steady country road", () => {
    const factors = [15, 30, 50, 70, 90, 110, 130].map(consumptionFactor);

    expect(Math.min(...factors)).toBe(consumptionFactor(70));
  });

  it("costs about 15 to 20 % more at 130 km/h than at 110 km/h", () => {
    const ratio = consumptionFactor(130) / consumptionFactor(110);

    expect(ratio).toBeGreaterThan(1.14);
    expect(ratio).toBeLessThan(1.2);
  });

  it("interpolates between the known speeds", () => {
    expect(consumptionFactor(60)).toBeCloseTo(0.95);
  });

  it("stays bounded for extreme or unknown speeds", () => {
    expect(consumptionFactor(3)).toBe(1.35);
    expect(consumptionFactor(250)).toBe(1.26);
    expect(consumptionFactor(0)).toBe(1);
    expect(consumptionFactor(Number.NaN)).toBe(1);
  });
});

describe("fuelLiters", () => {
  it("applies the declared consumption at the speed of the trip", () => {
    // 110 km in 60 minutes: 110 km/h.
    expect(averageKmh(110, 60)).toBe(110);
    expect(fuelLiters(110, 60, 6)).toBeCloseTo((110 * 6 * 1.08) / 100);
  });

  it("falls back on the declared consumption without a duration", () => {
    expect(fuelLiters(100, 0, 6)).toBe(6);
  });
});
