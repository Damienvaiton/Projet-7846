import { describe, expect, it } from "vitest";
import { defaultSettings, litersToFill, parseSettings, remainingKm } from "../src/settings";

const car = { id: "a", name: "Clio", fuel: "e10" as const, consumption: 5, tank: 40 };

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
