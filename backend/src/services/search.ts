import { consumptionFactor, ESTIMATED_FACTOR, fuelLiters, averageKmh } from "../consumption.js";
import { rankStations, type Candidate, type Options, type Ranked } from "../profitability.js";
import { planRefuels, reserveFor, type PlanStation } from "../refuel-plan.js";
import type { createFuelPrices, Fuel, PricedStation, Shortage } from "./fuel-prices.js";
import {
  estimateMinutes,
  estimateRoadKm,
  haversineKm,
  pathLengthKm,
  projectOnPath,
  samplePath,
  thinPath,
  type Point,
} from "./geo.js";
import { openingAt, type Hours, type Opening } from "./opening-hours.js";
import type { createRouting, Route } from "./routing.js";

export interface SearchOptions extends Required<Options> {
  fuel: Fuel;
  /** Distance the car can still drive, in km. */
  rangeKm?: number | undefined;
  avoidHighways?: boolean | undefined;
}

export type Found = PricedStation &
  Candidate & {
    /** Driving distance from the origin, in km. */
    distanceKm: number;
    distanceSource: "road" | "estimate";
    /** Minutes to drive before reaching it. */
    etaMin: number;
    /** On arrival. */
    opening: Opening;
  };

const MAX_ROUTE_KM = 400;
const MAX_PLAN_KM = 1_000;
const MAX_SHORTAGES = 20;
/** How many times a plan is redone after measuring its stops on real roads. */
const PLAN_MEASURES = 3;

export interface PlanOptions {
  fuel: Fuel;
  /** L/100 km */
  consumption: number;
  tank: number;
  startLiters: number;
  hourlyValue: number;
  avoidHighways?: boolean | undefined;
}

/** A station out of stock, with how far it is from the origin, in km. */
export type OutOfStock = Shortage & { distanceKm: number };

const closestFirst = (shortages: OutOfStock[]) =>
  shortages.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, MAX_SHORTAGES);

/** Without motorways, their service areas cannot be reached. */
const reachableBy = <T extends { onHighway: boolean }>(items: T[], avoidHighways: boolean) =>
  avoidHighways ? items.filter((s) => !s.onHighway) : items;

/** The station with its opening state on arrival, or nothing if it is then closed. */
function openOnArrival<T extends { hours: Hours | null }>(
  station: T,
  departure: Date,
  etaMin: number,
): (T & { etaMin: number; opening: Opening })[] {
  const opening = openingAt(station.hours, new Date(departure.getTime() + etaMin * 60_000));
  return opening ? [{ ...station, etaMin, opening }] : [];
}

export class TripTooLongError extends Error {
  readonly status = 422;
}

export function createSearch(
  findPrices: ReturnType<typeof createFuelPrices>,
  route: ReturnType<typeof createRouting>,
  onRoutingFailure: (reason: string) => void,
  now: () => Date = () => new Date(),
) {
  /**
   * Ranks estimates first, measures only the most promising stations (and the
   * reference for savings) on real roads, then ranks again.
   */
  async function rankMeasured(
    estimated: Found[],
    options: SearchOptions,
    count: number,
    departure: Date,
    measure: (station: Found) => Promise<Found>,
  ): Promise<{ stations: Ranked<Found>[]; closedLate: number }> {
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

    // A real road can turn out longer than what the car has left, or arrive too late.
    const open = measured.flatMap((s) => openOnArrival(s, departure, s.etaMin));
    return {
      stations: rankStations(open.filter(reachable), options),
      closedLate: measured.length - open.length,
    };
  }

  /** Round trip from the origin. */
  async function nearby(
    origin: Point,
    radiusKm: number,
    options: SearchOptions,
  ): Promise<{ stations: Ranked<Found>[]; outOfStock: OutOfStock[]; closedCount: number }> {
    const departure = now();
    const avoidHighways = options.avoidHighways ?? false;
    // 1 km margin for the rounding of the center, then exact filtering here.
    const prices = await findPrices([origin], radiusKm + 1, options.fuel);
    const outOfStock = closestFirst(
      reachableBy(prices.shortages, avoidHighways)
        .filter((s) => haversineKm(origin, s) <= radiusKm)
        .map((s) => ({ ...s, distanceKm: estimateRoadKm(origin, s) })),
    );
    const nearbyStations = reachableBy(prices.stations, avoidHighways).filter(
      (s) => haversineKm(origin, s) <= radiusKm,
    );
    const estimated = nearbyStations.flatMap((s): Found[] => {
      const distanceKm = estimateRoadKm(origin, s);
      const station = {
        ...s,
        distanceKm,
        extraKm: 2 * distanceKm,
        extraMin: 2 * estimateMinutes(distanceKm),
        extraLiters: (2 * distanceKm * options.consumption * ESTIMATED_FACTOR) / 100,
        distanceSource: "estimate" as const,
      };
      return openOnArrival(station, departure, estimateMinutes(distanceKm));
    });

    const { stations, closedLate } = await rankMeasured(
      estimated,
      options,
      8,
      departure,
      async (station) => {
        const { distanceKm, durationMin } = await route(origin, station, { avoidHighways });
        return {
          ...station,
          distanceKm,
          extraKm: 2 * distanceKm,
          extraMin: 2 * durationMin,
          extraLiters: 2 * fuelLiters(distanceKm, durationMin, options.consumption),
          distanceSource: "road",
          etaMin: durationMin,
        };
      },
    );
    return { stations, outOfStock, closedCount: nearbyStations.length - estimated.length + closedLate };
  }

  /** Real detour through a station, compared with the direct route. */
  async function detour(
    origin: Point,
    station: Point,
    destination: Point,
    base: Route,
    avoidHighways: boolean,
    consumption: number,
  ) {
    const liters = (r: Route) => fuelLiters(r.distanceKm, r.durationMin, consumption);
    const [there, onwards] = await Promise.all([
      route(origin, station, { avoidHighways }),
      route(station, destination, { avoidHighways }),
    ]);
    return {
      distanceKm: there.distanceKm,
      etaMin: there.durationMin,
      extraKm: Math.max(0, there.distanceKm + onwards.distanceKm - base.distanceKm),
      extraMin: Math.max(0, there.durationMin + onwards.durationMin - base.durationMin),
      extraLiters: Math.max(0, liters(there) + liters(onwards) - liters(base)),
      distanceSource: "road" as const,
    };
  }

  /**
   * Route, then the stations and shortages within `corridorKm` of it, each with
   * its position along the route.
   */
  async function corridor(
    origin: Point,
    destination: Point,
    corridorKm: number,
    { fuel, avoidHighways }: { fuel: Fuel; avoidHighways: boolean },
    { maxKm, minStepKm, maxCircles }: { maxKm: number; minStepKm: number; maxCircles: number },
  ) {
    if (haversineKm(origin, destination) > maxKm) throw new TripTooLongError("trip too long");
    const base = await route(origin, destination, { withPath: true, avoidHighways });

    // Circles large enough to cover the whole corridor.
    const step = Math.max(minStepKm, base.distanceKm / maxCircles);
    const radius = Math.ceil(Math.hypot(corridorKm, step / 2) + 1);
    const prices = await findPrices(samplePath(base.path, step), radius, fuel);

    // Enough detail to locate stations, light enough to compare hundreds of them.
    const path = thinPath(base.path, 0.2);
    // Positions along the drawn path, stretched to the road distance.
    const stretch = base.distanceKm / (pathLengthKm(path) || 1);
    const within = <T extends Point>(items: T[]) =>
      items.flatMap((item) => {
        const { offsetKm, alongKm } = projectOnPath(item, path);
        if (offsetKm > corridorKm) return [];
        const extraKm = 2 * offsetKm * 1.3;
        return [{ item, alongKm: alongKm * stretch, extraKm }];
      });

    return {
      base,
      stations: within(reachableBy(prices.stations, avoidHighways)),
      outOfStock: within(reachableBy(prices.shortages, avoidHighways)).map(({ item, alongKm }) => ({
        ...item,
        distanceKm: alongKm,
      })),
    };
  }

  /** Driving time to a station beside the route, leaving it for half the detour. */
  const minutesTo = (base: Route, alongKm: number, extraKm: number) =>
    (base.durationMin * alongKm) / (base.distanceKm || 1) + estimateMinutes(extraKm) / 2;

  /** Stations along the way: only the detour counts. */
  async function alongRoute(
    origin: Point,
    destination: Point,
    corridorKm: number,
    options: SearchOptions,
  ): Promise<{
    route: Route;
    stations: Ranked<Found>[];
    outOfStock: OutOfStock[];
    closedCount: number;
  }> {
    const departure = now();
    const { fuel, avoidHighways = false } = options;
    const found = await corridor(
      origin,
      destination,
      corridorKm,
      { fuel, avoidHighways },
      { maxKm: MAX_ROUTE_KM, minStepKm: 5, maxCircles: 30 },
    );
    const estimated = found.stations.flatMap(({ item, alongKm, extraKm }): Found[] => {
      const station = {
        ...item,
        distanceKm: estimateRoadKm(origin, item),
        extraKm,
        extraMin: estimateMinutes(extraKm),
        extraLiters: (extraKm * options.consumption * ESTIMATED_FACTOR) / 100,
        distanceSource: "estimate" as const,
      };
      return openOnArrival(station, departure, minutesTo(found.base, alongKm, extraKm));
    });

    const { stations, closedLate } = await rankMeasured(
      estimated,
      options,
      6,
      departure,
      async (station) => ({
        ...station,
        ...(await detour(origin, station, destination, found.base, avoidHighways, options.consumption)),
      }),
    );
    return {
      route: found.base,
      stations,
      outOfStock: closestFirst(found.outOfStock),
      closedCount: found.stations.length - estimated.length + closedLate,
    };
  }

  /** Where to stop on a long trip, and how much to buy at each stop. */
  async function plan(
    origin: Point,
    destination: Point,
    corridorKm: number,
    { fuel, avoidHighways = false, ...car }: PlanOptions,
  ) {
    const departure = now();
    const found = await corridor(
      origin,
      destination,
      corridorKm,
      { fuel, avoidHighways },
      { maxKm: MAX_PLAN_KM, minStepKm: 20, maxCircles: 60 },
    );
    // Leaving now: a station closed when the car gets there is never planned.
    let candidates = found.stations.flatMap(({ item, alongKm, extraKm }) => {
      const station: PricedStation & PlanStation & Pick<Found, "distanceSource"> = {
        ...item,
        alongKm,
        extraKm,
        extraMin: estimateMinutes(extraKm),
        extraLiters: (extraKm * car.consumption * ESTIMATED_FACTOR) / 100,
        distanceSource: "estimate",
      };
      return openOnArrival(station, departure, minutesTo(found.base, alongKm, extraKm));
    });
    const closedCount = found.stations.length - candidates.length;
    // The whole trip at its average speed; detours are measured on their own.
    const tripConsumption =
      car.consumption * consumptionFactor(averageKmh(found.base.distanceKm, found.base.durationMin));
    const reserveLiters = reserveFor(car.tank);
    const tried = new Set<string>();

    // Plans with estimated detours, measures the chosen stops, then plans again:
    // a station across a motorway can be much farther than it looks.
    for (let round = 0; ; round++) {
      const result = planRefuels(candidates, {
        totalKm: found.base.distanceKm,
        consumption: tripConsumption,
        tankLiters: car.tank,
        startLiters: car.startLiters,
        reserveLiters,
        hourlyValue: car.hourlyValue,
      });
      const pending = result.feasible
        ? result.refuels.map((r) => r.station).filter((s) => !tried.has(s.id))
        : [];

      if (!pending.length || round === PLAN_MEASURES) {
        const prices = candidates.map((s) => s.pricePerLiter);
        return {
          route: found.base,
          result,
          reserveLiters,
          tripConsumption,
          closedCount,
          averagePrice: prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null,
          outOfStock: found.outOfStock.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 50),
        };
      }

      const measured = new Map<string, Awaited<ReturnType<typeof detour>>>();
      await Promise.all(
        pending.map(async (station) => {
          tried.add(station.id);
          try {
            const real = await detour(
              origin,
              station,
              destination,
              found.base,
              avoidHighways,
              car.consumption,
            );
            measured.set(station.id, real);
          } catch (error) {
            onRoutingFailure(error instanceof Error ? error.message : "unknown");
          }
        }),
      );
      candidates = candidates.map((s) => {
        const real = measured.get(s.id);
        if (!real) return s;
        const { extraKm, extraMin, extraLiters, distanceSource } = real;
        return { ...s, extraKm, extraMin, extraLiters, distanceSource };
      });
    }
  }

  return { nearby, alongRoute, plan };
}
