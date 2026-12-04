import { describe, expect, it } from "vitest";
import { rankStations } from "../src/profitability.js";

const vehicle = { consumption: 6 };
const near = { id: "A", pricePerLiter: 1.75, distanceKm: 2 };
const far = { id: "B", pricePerLiter: 1.69, distanceKm: 12 };

describe("rankStations", () => {
  it("includes the round trip in the real cost", () => {
    const [first, second] = rankStations([near, far], vehicle, 40);

    expect(first?.id).toBe("B");
    expect(first?.tripLiters).toBeCloseTo(1.44);
    expect(first?.totalCost).toBeCloseTo(70.03, 2);
    expect(first?.savings).toBeCloseTo(0.39, 2);
    expect(second?.totalCost).toBeCloseTo(70.42, 2);
    expect(second?.savings).toBe(0);
  });

  it("prefers the near station for a small refill", () => {
    const ranked = rankStations([far, near], vehicle, 10);

    expect(ranked.map((s) => s.id)).toEqual(["A", "B"]);
    expect(ranked[1]?.savings).toBeLessThan(0);
  });

  it("uses the cheapest station as reference when distances are equal", () => {
    const pricey = { id: "C", pricePerLiter: 1.9, distanceKm: 2 };
    const ranked = rankStations([pricey, near], vehicle, 40);

    expect(ranked[0]).toMatchObject({ id: "A", savings: 0 });
    expect(ranked[1]?.savings).toBeLessThan(0);
  });

  it("returns an empty list without stations", () => {
    expect(rankStations([], vehicle, 40)).toEqual([]);
  });

  it("does not mutate its input", () => {
    const stations = [near, far];
    rankStations(stations, vehicle, 40);

    expect(stations).toEqual([near, far]);
  });
});
