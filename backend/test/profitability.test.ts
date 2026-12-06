import { describe, expect, it } from "vitest";
import { rankStations } from "../src/profitability.js";

const options = { consumption: 6, liters: 40 };
// 2 km and 12 km away, round trip.
const near = { id: "A", pricePerLiter: 1.75, extraKm: 4, extraMin: 6 };
const far = { id: "B", pricePerLiter: 1.69, extraKm: 24, extraMin: 30 };

describe("rankStations", () => {
  it("includes the extra driving in the real cost", () => {
    const [first, second] = rankStations([near, far], options);

    expect(first?.id).toBe("B");
    expect(first?.tripLiters).toBeCloseTo(1.44);
    expect(first?.totalCost).toBeCloseTo(70.03, 2);
    expect(first?.savings).toBeCloseTo(0.39, 2);
    expect(second?.savings).toBe(0);
  });

  it("uses the measured fuel of a detour instead of the declared consumption", () => {
    const [first] = rankStations([{ ...near, extraLiters: 0.5 }], options);

    expect(first?.tripLiters).toBe(0.5);
    expect(first?.totalCost).toBeCloseTo(1.75 * 40.5);
  });

  it("gives the refill size from which a station is worth it", () => {
    const [best] = rankStations([near, far], options);
    expect(best?.worthFromLiters).toBeCloseTo(33.56, 2);

    const atThreshold = rankStations([near, far], { ...options, liters: best!.worthFromLiters! });
    expect(atThreshold.find((s) => s.id === "B")?.savings).toBeCloseTo(0);
  });

  it("prefers the near station for a small refill", () => {
    const ranked = rankStations([far, near], { ...options, liters: 10 });

    expect(ranked.map((s) => s.id)).toEqual(["A", "B"]);
    expect(ranked[1]?.savings).toBeLessThan(0);
  });

  it("counts the value of time when asked", () => {
    // 24 more minutes at 15 EUR/h cost 6 EUR, far more than the 0.39 EUR saved.
    const ranked = rankStations([near, far], { ...options, hourlyValue: 15 });

    expect(ranked[0]?.id).toBe("A");
    expect(ranked[1]?.timeCost).toBeCloseTo(7.5);
    expect(ranked[1]?.savings).toBeCloseTo(0.39 - 6, 2);
  });

  it("never recommends a threshold for a pricier station", () => {
    const pricey = { id: "C", pricePerLiter: 1.9, extraKm: 10, extraMin: 10 };
    const ranked = rankStations([near, pricey], options);

    expect(ranked.find((s) => s.id === "C")?.worthFromLiters).toBeNull();
    expect(ranked.find((s) => s.id === "A")?.worthFromLiters).toBeNull();
  });

  it("returns 0 when a cheaper station adds no driving", () => {
    const ranked = rankStations([near, { ...near, id: "D", pricePerLiter: 1.6 }], options);

    expect(ranked[0]).toMatchObject({ id: "D", savings: 0 });
    expect(ranked[1]?.savings).toBeLessThan(0);
  });

  it("returns an empty list without stations", () => {
    expect(rankStations([], options)).toEqual([]);
  });

  it("does not mutate its input", () => {
    const stations = [near, far];
    rankStations(stations, options);

    expect(stations).toEqual([near, far]);
  });
});
