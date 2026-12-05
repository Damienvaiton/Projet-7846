import type { Point, Station } from "./api";

function mapsUrl(avoidHighways: boolean): URL {
  const url = new URL("https://www.google.com/maps/dir/?api=1");
  if (avoidHighways) url.searchParams.set("avoid", "highways");
  return url;
}

export function directionsUrl(
  station: Point,
  destination?: Point | null,
  avoidHighways = false,
): string {
  const at = (p: Point) => `${p.latitude},${p.longitude}`;
  const url = mapsUrl(avoidHighways);
  url.searchParams.set("destination", at(destination ?? station));
  if (destination) url.searchParams.set("waypoints", at(station));
  return url.href;
}

/**
 * The whole trip with its stops. Google Maps accepts 9 of them, fewer in some
 * phone browsers.
 */
export function tripUrl(
  stops: readonly Point[],
  destination: Point,
  avoidHighways = false,
): string {
  const url = mapsUrl(avoidHighways);
  url.searchParams.set("destination", `${destination.latitude},${destination.longitude}`);
  if (stops.length) {
    const waypoints = stops.slice(0, 9).map((s) => `${s.latitude},${s.longitude}`);
    url.searchParams.set("waypoints", waypoints.join("|"));
  }
  return url.href;
}

/** The station needing the least extra driving: savings are measured against it. */
export function referenceStation(stations: readonly Station[]): Station | undefined {
  return [...stations].sort(
    (a, b) => a.extraKm - b.extraKm || a.totalCost + a.timeCost - (b.totalCost + b.timeCost),
  )[0];
}

export function thresholdText(station: Station): string | null {
  if (station.worthFromLiters === null) return null;
  if (station.worthFromLiters === 0) return "Rentable quel que soit le plein";
  return `Rentable à partir de ${station.worthFromLiters} L`;
}
