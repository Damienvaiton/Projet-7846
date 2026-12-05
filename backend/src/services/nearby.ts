import { rankStations } from "../profitability.js";
import type { Fuel, PricedStation, createFuelPrices } from "./fuel-prices.js";
import { estimateRoadKm, type Point } from "./geo.js";
import type { createRouting } from "./routing.js";

/** Number of stations for which a road distance is requested. */
const CANDIDATES = 8;

export interface NearbyQuery extends Point {
  fuel: Fuel;
  consumption: number;
  liters: number;
  radiusKm: number;
}

export function createNearby(
  findStations: ReturnType<typeof createFuelPrices>,
  roadDistanceKm: ReturnType<typeof createRouting>,
  onRoutingFailure: (reason: string) => void,
) {
  return async function rankNearby(query: NearbyQuery) {
    const { fuel, consumption, liters, radiusKm, ...origin } = query;
    const stations = await findStations(origin, radiusKm, fuel);
    const estimated = stations.map((s) => ({ ...s, distanceKm: estimateRoadKm(origin, s) }));

    // First pass on estimates: keep the most promising ones and the nearest one,
    // which is the reference for savings.
    const best = rankStations(estimated, { consumption }, liters).slice(0, CANDIDATES);
    const [nearest] = [...estimated].sort((a, b) => a.distanceKm - b.distanceKm);
    const ids = new Set([...best, ...(nearest ? [nearest] : [])].map((s) => s.id));

    let failure: string | undefined;
    const measured = await Promise.all(
      estimated
        .filter((s) => ids.has(s.id))
        .map(async (station) => {
          const base: PricedStation & { distanceKm: number } = station;
          try {
            const distanceKm = await roadDistanceKm(origin, station);
            return { ...base, distanceKm, distanceSource: "road" as const };
          } catch (error) {
            failure = error instanceof Error ? error.message : "unknown";
            return { ...base, distanceSource: "estimate" as const };
          }
        }),
    );
    if (failure) onRoutingFailure(failure);

    return rankStations(measured, { consumption }, liters) as ((typeof measured)[number] & {
      tripLiters: number;
      totalCost: number;
      savings: number;
    })[];
  };
}
