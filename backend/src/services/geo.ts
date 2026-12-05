export interface Point {
  latitude: number;
  longitude: number;
}

/** Straight-line (great-circle) distance in km. */
export function haversineKm(from: Point, to: Point): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const a =
    Math.sin(radians(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(radians(to.longitude - from.longitude) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Rough road distance used when no routing result is available. */
export const estimateRoadKm = (from: Point, to: Point) => haversineKm(from, to) * 1.3;
