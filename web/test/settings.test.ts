import { describe, expect, it } from "vitest";
import {
  addFillUp,
  defaultSettings,
  isFillUp,
  litersToFill,
  measuredConsumption,
  parseSettings,
  remainingKm,
  type Vehicle,
} from "../src/settings";

const car: Vehicle = {
  id: "a",
  name: "Clio",
  fuel: "e10",
  consumption: 5,
  tank: 40,
  fillUps: [],
};

describe("tank", () => {
  it("computes the liters to fill from the gauge", () => {
    expect(litersToFill(car, 2)).toBe(30);
  });

  it("computes the remaining range", () => {
    expect(remainingKm(car, 2)).toBe(200);
  });
});

describe("parseSettings", () => {
  it("uses the defaults for empty or broken storage", () => {
    expect(parseSettings(null)).toEqual(defaultSettings);
    expect(parseSettings("{oops")).toEqual(defaultSettings);
    expect(parseSettings("null")).toEqual(defaultSettings);
  });

  it("repairs invalid values instead of losing vehicles", () => {
    const parsed = parseSettings(
      JSON.stringify({ vehicles: [car, { id: "b", tank: -1 }, null], vehicleId: "b", level: 99 }),
    );

    expect(parsed.vehicles).toHaveLength(2);
    expect(parsed.vehicles[1]).toMatchObject({ id: "b", tank: 50 });
    expect(parsed.vehicleId).toBe("b");
    expect(parsed.level).toBe(defaultSettings.level);
  });
});

describe("real consumption", () => {
  it("replaces the entered value by the measured average", () => {
    const once = addFillUp(car, { liters: 30, km: 500 });
    const twice = addFillUp(once, { liters: 36, km: 500 });

    expect(once.consumption).toBe(6);
    expect(twice.consumption).toBe(6.6);
    expect(measuredConsumption([])).toBeNull();
  });

  it("keeps the ten latest measures", () => {
    let next = car;
    for (let i = 0; i < 12; i++) next = addFillUp(next, { liters: 30, km: 500 });

    expect(next.fillUps).toHaveLength(10);
  });

  it("refuses improbable measures, also from storage", () => {
    expect(isFillUp({ liters: 40, km: 30 })).toBe(false);
    const parsed = parseSettings(
      JSON.stringify({ vehicles: [{ ...car, fillUps: [{ liters: -1, km: 10 }, null] }] }),
    );

    expect(parsed.vehicles[0]!.fillUps).toEqual([]);
  });

  it("keeps a full tank for a long trip", () => {
    expect(parseSettings(JSON.stringify({ level: 8, mode: "plan" }))).toMatchObject({
      level: 8,
      mode: "plan",
    });
  });
});

describe("motorway preference", () => {
  it("is remembered, and off unless chosen", () => {
    expect(parseSettings(JSON.stringify({ avoidHighways: true })).avoidHighways).toBe(true);
    expect(parseSettings(JSON.stringify({ avoidHighways: "yes" })).avoidHighways).toBe(false);
    expect(parseSettings(null).avoidHighways).toBe(false);
  });
});

describe("directions application", () => {
  it("is remembered, Google Maps by default", () => {
    expect(parseSettings(JSON.stringify({ gps: "waze" })).gps).toBe("waze");
    expect(parseSettings(JSON.stringify({ gps: "toString" })).gps).toBe("google");
    expect(parseSettings(null).gps).toBe("google");
  });
});

describe("toll estimate", () => {
  it("is remembered within its limits", () => {
    expect(parseSettings(JSON.stringify({ tollPer100Km: 12.5 })).tollPer100Km).toBe(12.5);
    expect(parseSettings(JSON.stringify({ tollPer100Km: 500 })).tollPer100Km).toBe(9);
    expect(parseSettings(null).tollPer100Km).toBe(9);
  });
});
