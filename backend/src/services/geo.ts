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

/**
 * Nearest place of a path from a point (flat approximation, fine for a few km):
 * how far off the path it is, and how far along the path that place is.
 */
export function projectOnPath(point: Point, path: readonly Point[]) {
  const scale = Math.cos(radians(point.latitude));
  const project = (p: Point) => ({
    x: (p.longitude - point.longitude) * 111.32 * scale,
    y: (p.latitude - point.latitude) * 110.57,
  });

  let offsetKm = Infinity;
  let alongKm = 0;
  let travelled = 0;
  for (let i = 0; i < path.length; i++) {
    const a = project(path[i]!);
    const b = project(path[i + 1] ?? path[i]!);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length)) : 0;
    const distance = Math.hypot(a.x + t * dx, a.y + t * dy);
    if (distance < offsetKm) {
      offsetKm = distance;
      alongKm = travelled + t * Math.sqrt(length);
    }
    travelled += Math.sqrt(length);
  }
  return { offsetKm, alongKm };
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

/** Drops points closer than `minKm` to the previous kept one. Both ends stay. */
export function thinPath(path: readonly Point[], minKm: number): Point[] {
  const kept: Point[] = [];
  for (const [i, point] of path.entries()) {
    const last = kept[kept.length - 1];
    if (!last || i === path.length - 1 || haversineKm(last, point) >= minKm) kept.push(point);
  }
  return kept;
}

export const pathLengthKm = (path: readonly Point[]) =>
  path.reduce((sum, point, i) => (i ? sum + haversineKm(path[i - 1]!, point) : 0), 0);
