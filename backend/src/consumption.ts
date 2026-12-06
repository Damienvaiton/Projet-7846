/**
 * Real consumption compared with the official mixed figure, from the average
 * speed of a trip: stop-and-go costs fuel, so does a fast motorway. Orders of
 * magnitude only (ADEME puts 130 km/h at roughly 15 to 20 % above 110 km/h).
 */
const CURVE: readonly (readonly [kmh: number, factor: number])[] = [
  [15, 1.35],
  [30, 1.15],
  [50, 0.98],
  [70, 0.92],
  [90, 0.97],
  [110, 1.08],
  [130, 1.26],
];

export function consumptionFactor(averageKmh: number): number {
  // Unknown speed: the declared consumption, unchanged.
  if (!Number.isFinite(averageKmh) || averageKmh <= 0) return 1;
  const first = CURVE[0]!;
  const last = CURVE[CURVE.length - 1]!;
  if (averageKmh <= first[0]) return first[1];
  if (averageKmh >= last[0]) return last[1];

  const next = CURVE.findIndex(([speed]) => speed >= averageKmh);
  const [fromSpeed, fromFactor] = CURVE[next - 1]!;
  const [toSpeed, toFactor] = CURVE[next]!;
  return fromFactor + ((toFactor - fromFactor) * (averageKmh - fromSpeed)) / (toSpeed - fromSpeed);
}

/** Average speed of a trip, in km/h; 0 when the duration is unknown. */
export const averageKmh = (km: number, minutes: number) => (minutes > 0 ? (km * 60) / minutes : 0);

/** Fuel burned by a trip, in liters, for a declared consumption in L/100 km. */
export const fuelLiters = (km: number, minutes: number, consumption: number) =>
  (km * consumption * consumptionFactor(averageKmh(km, minutes))) / 100;

/** Factor of a trip only estimated from the straight line (see `estimateMinutes`). */
export const ESTIMATED_FACTOR = consumptionFactor(40);
