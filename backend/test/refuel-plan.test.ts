import { describe, expect, it } from "vitest";
import { planRefuels, reserveFor, type PlanStation, type Trip } from "../src/refuel-plan.js";

const station = (id: string, alongKm: number, pricePerLiter: number, extraKm = 0): PlanStation => ({
  id,
  alongKm,
  pricePerLiter,
  extraKm,
  extraMin: extraKm,
});

// 10 L/100 km: 100 km burn 10 L. 50 L tank, 5 L kept.
const trip: Trip = {
  totalKm: 800,
  consumption: 10,
  tankLiters: 50,
  startLiters: 25,
  reserveLiters: 5,
};

describe("planRefuels", () => {
  it("does not stop when the fuel in the tank is enough", () => {
    const result = planRefuels([station("a", 50, 1)], { ...trip, totalKm: 150 });

    expect(result).toEqual({ feasible: true, refuels: [], arrivalLiters: 10 });
  });

  it("buys just enough at the expensive station and fills up at the cheap one", () => {
    const result = planRefuels(
      [station("dear", 150, 2), station("cheap", 300, 1.5), station("late", 700, 1.9)],
      trip,
    );

    expect(result.feasible).toBe(true);
    if (!result.feasible) return;
    const bought = result.refuels.map((r) => [r.station.id, r.liters]);
    // 150 km leave 10 L: 10 more reach the cheap one with the reserve.
    expect(bought).toEqual([
      ["dear", 10],
      ["cheap", 45],
      ["late", 5],
    ]);
    expect(result.arrivalLiters).toBe(5);
    expect(result.refuels[1]).toMatchObject({ arrivalLiters: 5, departureLiters: 50 });
  });

  it("never plans into the reserve", () => {
    const result = planRefuels([station("a", 150, 1.5), station("b", 550, 1.5)], trip);

    expect(result.feasible).toBe(true);
    if (!result.feasible) return;
    for (const refuel of result.refuels) expect(refuel.arrivalLiters).toBeGreaterThanOrEqual(5);
    expect(result.arrivalLiters).toBeGreaterThanOrEqual(5);
  });

  it("ignores a cheaper station that is not worth its detour", () => {
    const result = planRefuels(
      [station("road", 150, 1.7), station("far", 160, 1.68, 20)],
      { ...trip, totalKm: 400 },
    );

    expect(result.feasible && result.refuels.map((r) => r.station.id)).toEqual(["road"]);
  });

  it("takes the value of time into account", () => {
    const stations = [station("road", 150, 1.9), station("far", 160, 1.5, 12)];
    const short = { ...trip, totalKm: 400 };
    const ids = (hourlyValue: number) => {
      const result = planRefuels(stations, { ...short, hourlyValue });
      return result.feasible && result.refuels.map((r) => r.station.id);
    };

    expect(ids(0)).toEqual(["far"]);
    expect(ids(100)).toEqual(["road"]);
  });

  it("reaches the first station on the reserve when starting low", () => {
    const result = planRefuels([station("a", 20, 1.7)], {
      ...trip,
      totalKm: 300,
      startLiters: 4,
    });

    expect(result.feasible && result.refuels[0]).toMatchObject({ arrivalLiters: 2 });
  });

  it("says how far the car can go when a gap is too long", () => {
    const result = planRefuels([station("a", 150, 1.7)], trip);

    // Full tank at km 150, minus the 5 L reserve: 450 km more.
    expect(result).toEqual({ feasible: false, reachableKm: 600 });
  });

  /** Tries every way of stopping, in whole liters, to check the optimum. */
  function cheapest(stations: PlanStation[], t: Trip): number {
    const perKm = t.consumption / 100;
    const visit = (i: number, level: number, at: number, stopped: boolean): number => {
      const next = stations[i];
      if (!next) return level - (t.totalKm - at) * perKm >= t.reserveLiters ? 0 : Infinity;
      const here = level - (next.alongKm - at) * perKm;
      if (here < 0 || (stopped && here < t.reserveLiters)) return Infinity;
      let best = visit(i + 1, here, next.alongKm, stopped);
      if (here >= t.reserveLiters) {
        for (let liters = 5; here + liters <= t.tankLiters; liters++) {
          const cost = liters * next.pricePerLiter + 1;
          best = Math.min(best, cost + visit(i + 1, here + liters, next.alongKm, true));
        }
      }
      return best;
    };
    return visit(0, t.startLiters, 0, false);
  }

  it.each([1, 2, 3, 4, 5, 6])("finds the same cost as an exhaustive search (case %i)", (seed) => {
    // Small deterministic generator.
    let state = seed * 7919;
    const random = (n: number) => {
      state = (state * 48271) % 2147483647;
      return state % n;
    };
    const stations = [1, 2, 3, 4].map((i) =>
      station(String(i), i * 100, 1.5 + random(60) / 100),
    );
    const small = { ...trip, totalKm: 500, tankLiters: 30, startLiters: 20 };

    const result = planRefuels(stations, small);
    const expected = cheapest(stations, small);

    const actual = result.feasible
      ? result.refuels.reduce((sum, r) => sum + r.cost + 1, 0)
      : Infinity;
    expect(actual).toBeCloseTo(expected, 6);
  });
});

describe("reserveFor", () => {
  it("keeps a tenth of the tank, within sensible bounds", () => {
    expect(reserveFor(60)).toBe(6);
    expect(reserveFor(20)).toBe(3);
    expect(reserveFor(6)).toBe(2);
  });
});

describe("measured detours", () => {
  it("burns the measured liters to leave the route, not the declared consumption", () => {
    // 10 km of detour would burn 1 L at 10 L/100 km, here 6 L are measured.
    const run = (extraLiters?: number) =>
      planRefuels([{ ...station("a", 200, 1, 10), extraLiters }], {
        ...trip,
        totalKm: 400,
        startLiters: 30,
      });
    const plain = run();
    const costly = run(6);

    expect(plain.feasible).toBe(true);
    expect(costly.feasible).toBe(true);
    if (!plain.feasible || !costly.feasible) return;
    expect(costly.refuels[0]!.liters).toBeGreaterThan(plain.refuels[0]!.liters);
  });
});
