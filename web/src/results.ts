import type { Point, Station } from "./api";

export const GPS_APPS = { google: "Google Maps", waze: "Waze" } as const;
export type Gps = keyof typeof GPS_APPS;

/** How directions are opened. */
export interface Navigation {
  gps: Gps;
  avoidHighways: boolean;
}

const at = (p: Point) => `${p.latitude},${p.longitude}`;

function mapsUrl({ avoidHighways }: Navigation): URL {
  const url = new URL("https://www.google.com/maps/dir/?api=1");
  if (avoidHighways) url.searchParams.set("avoid", "highways");
  return url;
}

/** Waze links take one place only: no stop on the way, no motorway preference. */
function wazeUrl(place: Point): string {
  const url = new URL("https://waze.com/ul");
  url.searchParams.set("ll", at(place));
  url.searchParams.set("navigate", "yes");
  return url.href;
}

export function directionsUrl(
  station: Point,
  navigation: Navigation,
  destination?: Point | null,
): string {
  if (navigation.gps === "waze") return wazeUrl(station);
  const url = mapsUrl(navigation);
  url.searchParams.set("destination", at(destination ?? station));
  if (destination) url.searchParams.set("waypoints", at(station));
  return url.href;
}

/**
 * The whole trip with its stops. Google Maps accepts 9 of them, fewer in some
 * phone browsers. With Waze, only a trip without stops fits in a link.
 */
export function tripUrl(
  stops: readonly Point[],
  destination: Point,
  navigation: Navigation,
): string | null {
  if (navigation.gps === "waze") return stops.length ? null : wazeUrl(destination);
  const url = mapsUrl(navigation);
  url.searchParams.set("destination", at(destination));
  if (stops.length) url.searchParams.set("waypoints", stops.slice(0, 9).map(at).join("|"));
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
