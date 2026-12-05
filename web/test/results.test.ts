import { describe, expect, it } from "vitest";
import type { Station, StationPlace } from "../src/api";
import { openingText } from "../src/format";
import { directionsUrl, referenceStation, thresholdText, tripUrl } from "../src/results";
import { stationName, stationTitle, stationWhere } from "../src/station";

const station = (id: string, extraKm: number, extra: Partial<Station> = {}) =>
  ({ id, extraKm, totalCost: 70, timeCost: 0, worthFromLiters: null, ...extra }) as Station;

describe("results", () => {
  it("takes the station with the least extra driving as reference", () => {
    expect(referenceStation([station("far", 20), station("near", 2)])?.id).toBe("near");
  });

  it("describes the profitability threshold", () => {
    expect(thresholdText(station("a", 1))).toBeNull();
    expect(thresholdText(station("a", 1, { worthFromLiters: 0 }))).toContain("quel que soit");
    expect(thresholdText(station("a", 1, { worthFromLiters: 34 }))).toBe("Rentable à partir de 34 L");
  });
});

const google = { gps: "google", avoidHighways: false } as const;
const waze = { gps: "waze", avoidHighways: false } as const;
const params = (url: string | null) => new URL(url!).searchParams;

describe("directionsUrl", () => {
  const station = { latitude: 1, longitude: 2 };
  const destination = { latitude: 3, longitude: 4 };

  it("goes to the station", () => {
    expect(params(directionsUrl(station, google)).get("destination")).toBe("1,2");
  });

  it("makes the station a stop when there is a destination", () => {
    const query = params(directionsUrl(station, google, destination));

    expect(query.get("destination")).toBe("3,4");
    expect(query.get("waypoints")).toBe("1,2");
  });

  it("sends Waze to the station only", () => {
    const url = new URL(directionsUrl(station, waze, destination));

    expect(url.origin + url.pathname).toBe("https://waze.com/ul");
    expect(Object.fromEntries(url.searchParams)).toEqual({ ll: "1,2", navigate: "yes" });
  });
});

describe("tripUrl", () => {
  const stops = [
    { latitude: 1, longitude: 2 },
    { latitude: 3, longitude: 4 },
  ];
  const destination = { latitude: 5, longitude: 6 };

  it("lists the stops in order before the destination", () => {
    const query = params(tripUrl(stops, destination, google));

    expect(query.get("destination")).toBe("5,6");
    expect(query.get("waypoints")).toBe("1,2|3,4");
  });

  it("gives Waze no whole trip when there are stops", () => {
    expect(tripUrl(stops, destination, waze)).toBeNull();
    expect(params(tripUrl([], destination, waze)).get("ll")).toBe("5,6");
  });
});

describe("without motorways", () => {
  const station = { latitude: 1, longitude: 2 };
  const avoid = (url: string | null) => params(url).get("avoid");
  const noMotorway = { ...google, avoidHighways: true };

  it("asks the directions to avoid them", () => {
    expect(avoid(directionsUrl(station, noMotorway))).toBe("highways");
    expect(avoid(tripUrl([station], station, noMotorway))).toBe("highways");
    expect(avoid(directionsUrl(station, google))).toBeNull();
  });
});

describe("openingText", () => {
  it("tells what to expect on arrival", () => {
    expect(openingText({ state: "always" })).toBe("Automate 24/24");
    expect(openingText({ state: "unknown" })).toBe("Horaires non communiqués");
    expect(openingText({ state: "open", closesAt: "19:30" })).toContain("ferme à 19 h 30");
  });
});

describe("station naming", () => {
  const place = { address: "1 rue A", postalCode: "75000", city: "Paris" } as StationPlace;

  it("puts the brand first when known", () => {
    const named = { ...place, brand: "Leclerc" };

    expect(stationTitle(named)).toBe("Leclerc");
    expect(stationWhere(named)).toBe("1 rue A, 75000 Paris");
    expect(stationName(named)).toBe("Leclerc, 1 rue A, Paris");
  });

  it("falls back on the address", () => {
    const unnamed = { ...place, brand: null };

    expect(stationTitle(unnamed)).toBe("1 rue A");
    expect(stationWhere(unnamed)).toBe("75000 Paris");
    expect(stationName(unnamed)).toBe("1 rue A, Paris");
  });
});
