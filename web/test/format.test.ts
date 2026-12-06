import { describe, expect, it } from "vitest";
import { priceWarnings } from "../src/format";

const now = Date.parse("2026-12-10T12:00:00Z");
const daysAgo = (days: number) => new Date(now - days * 24 * 3600 * 1000).toISOString();
const check = (days: number | null, unusuallyLow = false) =>
  priceWarnings({ priceUpdatedAt: days === null ? null : daysAgo(days), unusuallyLow }, now);

describe("priceWarnings", () => {
  it("says nothing about a fresh price", () => {
    expect(check(0)).toEqual([]);
    expect(check(2)).toEqual([]);
  });

  it("warns that a price of a few days may have changed", () => {
    expect(check(3)).toEqual([{ level: "warn", text: "Prix relevé il y a 3 jours : il a pu changer." }]);
  });

  it("asks to check an old price", () => {
    expect(check(9)).toEqual([
      { level: "alert", text: "Prix vieux de 9 jours : à vérifier avant d'y aller." },
    ]);
  });

  it("flags a price far below the neighbours, with the age when it is old too", () => {
    const [low, old] = check(8, true);

    expect(low?.text).toContain("très inférieur");
    expect(old?.level).toBe("alert");
  });

  it("does not guess when the date is unknown", () => {
    expect(check(null)).toEqual([]);
  });
});
