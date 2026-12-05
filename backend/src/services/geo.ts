export interface Point {
  latitude: number;
  longitude: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line (great-circle) distance in km. */
export function haversineKm(from: Point, to: Point): number {
  const a =
    Math.sin(radians(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(radians(to.longitude - from.longitude) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Rough road distance used when no routing result is available. */
export const estimateRoadKm = (from: Point, to: Point) => haversineKm(from, to) * 1.3;

/** Rough driving time, at an average 40 km/h. */
export const estimateMinutes = (km: number) => km * 1.5;

/** Distance from a point to a path, in km (flat approximation, fine for a few km). */
export function distanceToPathKm(point: Point, path: readonly Point[]): number {
  const scale = Math.cos(radians(point.latitude));
  const project = (p: Point) => ({
    x: (p.longitude - point.longitude) * 111.32 * scale,
    y: (p.latitude - point.latitude) * 110.57,
  });

  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = project(path[i]!);
    const b = project(path[i + 1] ?? path[i]!);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return best;
}

/** Points spread along a path, at most `stepKm` apart, both ends included. */
export function samplePath(path: readonly Point[], stepKm: number): Point[] {
  const first = path[0];
  if (!first) return [];
  const samples = [first];
  let travelled = 0;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1]!;
    const to = path[i]!;
    const length = haversineKm(from, to);
    while (travelled + length >= stepKm * samples.length) {
      const ratio = (stepKm * samples.length - travelled) / length;
      samples.push({
        latitude: from.latitude + (to.latitude - from.latitude) * ratio,
        longitude: from.longitude + (to.longitude - from.longitude) * ratio,
      });
    }
    travelled += length;
  }
  samples.push(path[path.length - 1]!);
  return samples;
}
