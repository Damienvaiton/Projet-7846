import { describe, expect, it, vi } from "vitest";
import { describeError, locate } from "../src/geolocation";

const position = {
  coords: { latitude: 48.8566, longitude: 2.3522, accuracy: 25.4 },
} as GeolocationPosition;

/** Fake geolocator answering each call with the next outcome. */
function fakeGeolocator(...outcomes: (GeolocationPosition | { code: number })[]) {
  const getCurrentPosition = vi.fn(
    (success: PositionCallback, failure?: PositionErrorCallback | null) => {
      const outcome = outcomes.shift()!;
      if ("code" in outcome) failure?.(outcome as GeolocationPositionError);
      else success(outcome);
    },
  );
  return { getCurrentPosition };
}

describe("locate", () => {
  it("returns the first position found", async () => {
    const geolocator = fakeGeolocator(position);

    await expect(locate(geolocator, () => {})).resolves.toBe(position);
    expect(geolocator.getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("asks for high accuracy first, then accepts less", async () => {
    const geolocator = fakeGeolocator({ code: 3 }, position);

    await expect(locate(geolocator, () => {})).resolves.toBe(position);
    const options = geolocator.getCurrentPosition.mock.calls.map((call) => (call as unknown[])[2]);
    expect(options).toMatchObject([{ enableHighAccuracy: true }, { enableHighAccuracy: false }]);
  });

  it("does not retry when permission is denied", async () => {
    const geolocator = fakeGeolocator({ code: 1 });

    await expect(locate(geolocator, () => {})).rejects.toEqual({ code: 1 });
    expect(geolocator.getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("fails with the last error when every attempt fails", async () => {
    const geolocator = fakeGeolocator({ code: 3 }, { code: 2 });

    await expect(locate(geolocator, () => {})).rejects.toEqual({ code: 2 });
  });

  it("never logs coordinates", async () => {
    const lines: string[] = [];
    await locate(fakeGeolocator(position), (line) => lines.push(line));

    expect(lines.join("\n")).toContain("précision 25 m");
    expect(lines.join("\n")).not.toMatch(/48\.85|2\.35/);
  });
});

describe("describeError", () => {
  it("gives a specific message for a timeout", () => {
    expect(describeError({ code: 3 })).toContain("trop de temps");
  });

  it("has a fallback for unknown errors", () => {
    expect(describeError(new Error("boom"))).toBe("Erreur de localisation.");
  });
});
