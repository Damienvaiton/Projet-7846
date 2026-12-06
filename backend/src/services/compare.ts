/** The same trip with and without motorways: fuel, toll, time. */
import { fuelLiters } from "../consumption.js";
import { haversineKm, type Point } from "./geo.js";
import type { createRouting, Route } from "./routing.js";
import { TripTooLongError } from "./search.js";

const MAX_KM = 1_000;

export interface CompareOptions {
  /** L/100 km */
  consumption: number;
  /** EUR per liter. */
  pricePerLiter: number;
  /** What an hour is worth to the driver, in EUR. */
  hourlyValue: number;
  /** Estimated toll, in EUR for 100 km of motorway. */
  tollPer100Km: number;
}

export interface RouteCost {
  distanceKm: number;
  durationMin: number;
  highwayKm: number;
  /** Motorways taken for at least a kilometre. */
  highways: string[];
  liters: number;
  fuelCost: number;
  tollCost: number;
  timeCost: number;
  totalCost: number;
}

export function createCompare(route: ReturnType<typeof createRouting>) {
  const cost = (r: Route, o: CompareOptions): RouteCost => {
    const liters = fuelLiters(r.distanceKm, r.durationMin, o.consumption);
    const fuelCost = liters * o.pricePerLiter;
    const tollCost = (r.highwayKm * o.tollPer100Km) / 100;
    const timeCost = (r.durationMin * o.hourlyValue) / 60;
    return {
      distanceKm: r.distanceKm,
      durationMin: r.durationMin,
      highwayKm: r.highwayKm,
      highways: r.highways,
      liters,
      fuelCost,
      tollCost,
      timeCost,
      totalCost: fuelCost + tollCost + timeCost,
    };
  };

  return async function compare(origin: Point, destination: Point, options: CompareOptions) {
    if (haversineKm(origin, destination) > MAX_KM) throw new TripTooLongError("trip too long");
    const [usual, avoiding] = await Promise.all([
      route(origin, destination, { listHighways: true }),
      route(origin, destination, { listHighways: true, avoidHighways: true }),
    ]);
    const withMotorways = cost(usual, options);
    const without = cost(avoiding, options);
    return {
      withMotorways,
      without,
      // The service kept a motorway although it was banned.
      avoidanceFailed: avoiding.highways.length > 0,
      savingsWithout: withMotorways.totalCost - without.totalCost,
    };
  };
}
