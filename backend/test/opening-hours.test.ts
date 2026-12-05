import { describe, expect, it } from "vitest";
import { openingAt, parseHours } from "../src/services/opening-hours.js";

type Span = [string, string];

const day = (id: number, ...spans: Span[]) => ({
  "@id": String(id),
  "@ferme": "",
  horaire: spans.map(([open, close]) => ({ "@ouverture": open, "@fermeture": close })),
});

const week = (days: object[], automate = "") =>
  parseHours(JSON.stringify({ "@automate-24-24": automate, jour: days }));

// December 2026: the 7th is a Monday, and France is at UTC+1.
const monday = (time: string) => new Date(`2026-12-07T${time}:00+01:00`);

describe("openingAt", () => {
  const usual = week([day(1, ["08.00", "12.00"], ["14.00", "19.00"])]);

  it.each([
    ["10:00", { state: "open", closesAt: "12:00" }],
    ["13:00", null],
    ["18:30", { state: "open", closesAt: "19:00" }],
    ["18:58", null],
    ["19:00", null],
    ["07:59", null],
  ])("follows the lunch break and the evening closing at %s", (time, expected) => {
    expect(openingAt(usual, monday(time))).toEqual(expected);
  });

  it("is always open with a card pump, whatever the shop hours", () => {
    const hours = week([{ "@id": "1", "@ferme": "1" }], "1");

    expect(openingAt(hours, monday("03:00"))).toEqual({ state: "always" });
  });

  it("is closed on a closed day", () => {
    const hours = week([{ "@id": "1", "@ferme": "1" }]);

    expect(openingAt(hours, monday("10:00"))).toBeNull();
  });

  it("carries an evening past midnight", () => {
    const sunday = week([day(7, ["06.00", "01.00"]), { "@id": "1", "@ferme": "1" }]);

    expect(openingAt(sunday, monday("00:30"))).toEqual({ state: "open", closesAt: "01:00" });
    expect(openingAt(sunday, monday("01:00"))).toBeNull();
  });

  it("reads a single period given without a list", () => {
    const hours = week([
      { "@id": "1", "@ferme": "", horaire: { "@ouverture": "07.00", "@fermeture": "24.00" } },
    ]);

    expect(openingAt(hours, monday("23:00"))).toEqual({ state: "open", closesAt: "00:00" });
  });

  it("uses French time in summer too", () => {
    // 5 July 2027 is a Monday; 06:30 UTC is 08:30 in France.
    const hours = week([day(1, ["08.00", "19.00"])]);

    expect(openingAt(hours, new Date("2027-07-05T06:30:00Z"))).toMatchObject({ state: "open" });
  });

  it.each([
    ["nothing", undefined],
    ["broken text", "{oops"],
    ["no period for the day", JSON.stringify({ jour: [{ "@id": "1", "@ferme": "" }] })],
    ["identical times", JSON.stringify({ jour: [day(1, ["01.00", "01.00"])] })],
    ["an impossible time", JSON.stringify({ jour: [day(1, ["08.00", "31.00"])] })],
  ])("says unknown rather than guessing with %s", (_label, raw) => {
    expect(openingAt(parseHours(raw), monday("10:00"))).toEqual({ state: "unknown" });
  });

  it("trusts the other fields about the card pump", () => {
    expect(openingAt(parseHours(null, true), monday("03:00"))).toEqual({ state: "always" });
  });
});
