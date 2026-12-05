import { describe, expect, it } from "vitest";
import type { Station } from "../src/api";
import { directionsUrl, referenceStation, thresholdText, tripUrl } from "../src/results";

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

describe("directionsUrl", () => {
  const station = { latitude: 1, longitude: 2 };

  it("goes to the station", () => {
    expect(new URL(directionsUrl(station)).searchParams.get("destination")).toBe("1,2");
  });

  it("makes the station a stop when there is a destination", () => {
    const params = new URL(directionsUrl(station, { latitude: 3, longitude: 4 })).searchParams;

    expect(params.get("destination")).toBe("3,4");
    expect(params.get("waypoints")).toBe("1,2");
  });
});

describe("tripUrl", () => {
  it("lists the stops in order before the destination", () => {
    const url = new URL(
      tripUrl(
        [
          { latitude: 1, longitude: 2 },
          { latitude: 3, longitude: 4 },
        ],
        { latitude: 5, longitude: 6 },
      ),
    );

    expect(url.searchParams.get("destination")).toBe("5,6");
    expect(url.searchParams.get("waypoints")).toBe("1,2|3,4");
  });
});

describe("without motorways", () => {
  const station = { latitude: 1, longitude: 2 };
  const avoid = (url: string) => new URL(url).searchParams.get("avoid");

  it("asks the directions to avoid them", () => {
    expect(avoid(directionsUrl(station, null, true))).toBe("highways");
    expect(avoid(tripUrl([station], station, true))).toBe("highways");
    expect(avoid(directionsUrl(station))).toBeNull();
  });
});
