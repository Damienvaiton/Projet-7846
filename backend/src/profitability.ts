export interface Candidate {
  id: string;
  /** Price of the selected fuel, in EUR per liter. */
  pricePerLiter: number;
  /** Driving added by going to this station, in km. */
  extraKm: number;
  /** Time added by going to this station, in minutes. */
  extraMin: number;
  /** Fuel burned by that driving, when known better than `extraKm` × consumption. */
  extraLiters?: number | undefined;
}

export interface Options {
  /** Average consumption, in L/100 km. */
  consumption: number;
  /** Liters to put in the tank. */
  liters: number;
  /** What an hour is worth to the driver, in EUR. 0 ignores time. */
  hourlyValue?: number;
}

export type Ranked<T extends Candidate> = T & {
  /** Fuel burned by the extra driving, in liters. */
  tripLiters: number;
  /** Refill plus extra fuel, at the station price, in EUR. */
  totalCost: number;
  /** Value of the extra time, in EUR. */
  timeCost: number;
  /** Savings compared with the reference station, in EUR (negative means a loss). */
  savings: number;
  /**
   * Refill size from which this station beats the reference, in liters.
   * 0: always worth it. null: never, or this is the reference.
   */
  worthFromLiters: number | null;
};

/**
 * Ranks stations from the lowest to the highest real cost.
 *
 * real cost = price × (wanted liters + extra liters burned) + value of extra time
 *
 * The reference is the station needing the least extra driving.
 */
export function rankStations<T extends Candidate>(
  stations: readonly T[],
  { consumption, liters, hourlyValue = 0 }: Options,
): Ranked<T>[] {
  const costed = stations.map((station) => {
    const tripLiters = station.extraLiters ?? (station.extraKm * consumption) / 100;
    return {
      ...station,
      tripLiters,
      totalCost: station.pricePerLiter * (liters + tripLiters),
      timeCost: (station.extraMin * hourlyValue) / 60,
    };
  });
  const overall = (s: { totalCost: number; timeCost: number }) => s.totalCost + s.timeCost;

  // Least extra driving; the cheapest one when equal.
  const [reference] = [...costed].sort((a, b) => a.extraKm - b.extraKm || overall(a) - overall(b));
  if (!reference) return [];

  const worthFrom = (s: (typeof costed)[number]) => {
    // savings(L) = perLiter × L + fixed
    const perLiter = reference.pricePerLiter - s.pricePerLiter;
    if (s === reference || perLiter <= 0) return null;
    const fixed =
      reference.pricePerLiter * reference.tripLiters -
      s.pricePerLiter * s.tripLiters +
      reference.timeCost -
      s.timeCost;
    return Math.max(0, -fixed / perLiter);
  };

  return costed
    .map((s) => ({ ...s, savings: overall(reference) - overall(s), worthFromLiters: worthFrom(s) }))
    .sort((a, b) => overall(a) - overall(b) || a.extraKm - b.extraKm);
}
