export interface Station {
  id: string;
  /** Price of the selected fuel, in EUR per liter. */
  pricePerLiter: number;
  /** One-way road distance, in km. */
  distanceKm: number;
}

export interface Vehicle {
  /** Average consumption, in L/100 km. */
  consumption: number;
}

export interface RankedStation extends Station {
  /** Fuel burned on the round trip, in liters. */
  tripLiters: number;
  /** Refill plus trip fuel, at the station price, in EUR. */
  totalCost: number;
  /** Savings compared with the nearest station, in EUR (negative means a loss). */
  savings: number;
}

/**
 * Ranks stations from the lowest to the highest real cost.
 *
 * real cost = price per liter × (wanted liters + liters burned on the round trip)
 */
export function rankStations(
  stations: readonly Station[],
  vehicle: Vehicle,
  liters: number,
): RankedStation[] {
  const costed = stations.map((station) => {
    const tripLiters = (2 * station.distanceKm * vehicle.consumption) / 100;
    return {
      ...station,
      tripLiters,
      totalCost: station.pricePerLiter * (liters + tripLiters),
    };
  });

  // Reference: the nearest station (the cheapest one when distances are equal).
  const [reference] = [...costed].sort(
    (a, b) => a.distanceKm - b.distanceKm || a.totalCost - b.totalCost,
  );
  if (!reference) return [];

  return costed
    .map((s) => ({ ...s, savings: reference.totalCost - s.totalCost }))
    .sort((a, b) => a.totalCost - b.totalCost || a.distanceKm - b.distanceKm);
}
