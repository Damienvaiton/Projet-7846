import { rankStations, type Candidate, type Options, type Ranked } from "../profitability.js";
import type { createFuelPrices, Fuel, PricedStation } from "./fuel-prices.js";
import {
  distanceToPathKm,
  estimateMinutes,
  estimateRoadKm,
  haversineKm,
  samplePath,
  type Point,
} from "./geo.js";
import type { createRouting, Route } from "./routing.js";

export interface SearchOptions extends Required<Options> {
  fuel: Fuel;
  /** Distance the car can still drive, in km. */
  rangeKm?: number | undefined;
}

export type Found = PricedStation &
  Candidate & {
    /** Driving distance from the origin, in km. */
    distanceKm: number;
    distanceSource: "road" | "estimate";
  };

const MAX_ROUTE_KM = 400;

export class TripTooLongError extends Error {
  readonly status = 422;
}

export function createSearch(
  findPrices: ReturnType<typeof createFuelPrices>,
  route: ReturnType<typeof createRouting>,
  onRoutingFailure: (reason: string) => void,
) {
  /**
   * Ranks estimates first, measures only the most promising stations (and the
   * reference for savings) on real roads, then ranks again.
   */
  async function rankMeasured(
    estimated: Found[],
    options: SearchOptions,
    count: number,
    measure: (station: Found) => Promise<Found>,
  ): Promise<Ranked<Found>[]> {
    const reachable = (s: Found) => options.rangeKm === undefined || s.distanceKm <= options.rangeKm;
    const usable = estimated.filter(reachable);
    const best = rankStations(usable, options).slice(0, count);
    const [closest] = [...usable].sort((a, b) => a.extraKm - b.extraKm);
    const ids = new Set([...best, ...(closest ? [closest] : [])].map((s) => s.id));

    let failure: string | undefined;
    const measured = await Promise.all(
      usable
        .filter((s) => ids.has(s.id))
        .map(async (station) => {
          try {
            return await measure(station);
          } catch (error) {
            failure = error instanceof Error ? error.message : "unknown";
            return station;
          }
        }),
    );
    if (failure) onRoutingFailure(failure);

    // A real road can turn out longer than what the car has left.
    return rankStations(measured.filter(reachable), options);
  }

  /** Round trip from the origin. */
  async function nearby(origin: Point, radiusKm: number, options: SearchOptions) {
    // 1 km margin for the rounding of the center, then exact filtering here.
    const prices = await findPrices([origin], radiusKm + 1, options.fuel);
    const estimated = prices
      .filter((s) => haversineKm(origin, s) <= radiusKm)
      .map((s): Found => {
        const distanceKm = estimateRoadKm(origin, s);
        return {
          ...s,
          distanceKm,
          extraKm: 2 * distanceKm,
          extraMin: 2 * estimateMinutes(distanceKm),
          distanceSource: "estimate",
        };
      });

    return rankMeasured(estimated, options, 8, async (station) => {
      const { distanceKm, durationMin } = await route(origin, station);
      return {
        ...station,
        distanceKm,
        extraKm: 2 * distanceKm,
        extraMin: 2 * durationMin,
        distanceSource: "road",
      };
    });
  }

  /** Stations along the way: only the detour counts. */
  async function alongRoute(
    origin: Point,
    destination: Point,
    corridorKm: number,
    options: SearchOptions,
  ): Promise<{ route: Route; stations: Ranked<Found>[] }> {
    if (haversineKm(origin, destination) > MAX_ROUTE_KM) {
      throw new TripTooLongError("trip too long");
    }
    const base = await route(origin, destination, true);

    // At most about 30 circles, large enough to cover the whole corridor.
    const step = Math.max(5, base.distanceKm / 30);
    const radius = Math.ceil(Math.hypot(corridorKm, step / 2) + 1);
    const prices = await findPrices(samplePath(base.path, step), radius, options.fuel);

    const estimated = prices.flatMap((s): Found[] => {
      const offset = distanceToPathKm(s, base.path);
      if (offset > corridorKm) return [];
      const extraKm = 2 * offset * 1.3;
      return [
        {
          ...s,
          distanceKm: estimateRoadKm(origin, s),
          extraKm,
          extraMin: estimateMinutes(extraKm),
          distanceSource: "estimate",
        },
      ];
    });

    const stations = await rankMeasured(estimated, options, 6, async (station) => {
      const [there, onwards] = await Promise.all([route(origin, station), route(station, destination)]);
      return {
        ...station,
        distanceKm: there.distanceKm,
        extraKm: Math.max(0, there.distanceKm + onwards.distanceKm - base.distanceKm),
        extraMin: Math.max(0, there.durationMin + onwards.durationMin - base.durationMin),
        distanceSource: "road",
      };
    });
    return { route: base, stations };
  }

  return { nearby, alongRoute };
}
