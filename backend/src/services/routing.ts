import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { TtlCache } from "./cache.js";
import { estimateMinutes, type Point } from "./geo.js";
import { getJson, UpstreamError, type Fetch } from "./http.js";

const ROUTE_URL = "https://data.geopf.fr/navigation/itineraire";
/** The service allows 5 requests per second per IP: stay at 4. */
const DEFAULT_SPACING_MS = 250;
const MAX_QUEUE = 60;

const answer = z.object({
  distance: z.coerce.number().nonnegative(),
  duration: z.coerce.number().nonnegative().optional().catch(undefined),
  geometry: z
    .object({ coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())) })
    .optional()
    .catch(undefined),
  portions: z.unknown().optional(),
});

/** Bans motorways from the computation (Géoplateforme "constraints" parameter). */
const NO_HIGHWAY = JSON.stringify({
  constraintType: "banned",
  key: "wayType",
  operator: "=",
  value: "autoroute",
});

const roadSteps = z.array(
  z.object({
    steps: z.array(
      z.object({
        distance: z.coerce.number().catch(0),
        attributes: z
          .object({ name: z.record(z.string(), z.unknown()) })
          .optional()
          .catch(undefined),
      }),
    ),
  }),
);

/** Motorways taken (A6, A86…), those used for at least a kilometre named, and the km driven on them. */
function highwaysOf(portions: unknown): { names: string[]; km: number } {
  const parsed = roadSteps.safeParse(portions);
  if (!parsed.success) return { names: [], km: 0 };

  const km = new Map<string, number>();
  for (const step of parsed.data.flatMap((portion) => portion.steps)) {
    const name = step.attributes?.name;
    if (!name) continue;
    const numbers = [name.cpx_numero, name.nom_1_gauche, name.nom_1_droite]
      .flatMap((value) => (typeof value === "string" ? value.split(/[;,/ ]+/) : []))
      .filter((value) => /^A\d{1,3}[a-z]?$/i.test(value))
      .map((value) => value.toUpperCase());
    for (const number of new Set(numbers)) km.set(number, (km.get(number) ?? 0) + step.distance);
  }
  return {
    names: [...km].filter(([, length]) => length >= 1).map(([number]) => number),
    km: [...km.values()].reduce((sum, length) => sum + length, 0),
  };
}

export interface Route {
  distanceKm: number;
  durationMin: number;
  path: Point[];
  /** Motorways taken, only listed when the steps were asked for. */
  highways: string[];
  /** Kilometres driven on motorways, only known with the steps. */
  highwayKm: number;
}

export interface RouteRequest {
  /** Keeps the geometry. */
  withPath?: boolean;
  avoidHighways?: boolean;
  /** Names the motorways taken; by default to check that they were avoided. */
  listHighways?: boolean;
}

export function createRouting(
  fetcher: Fetch,
  {
    spacingMs = DEFAULT_SPACING_MS,
    resource = process.env.ROUTING_RESOURCE ?? "bdtopo-osrm",
  } = {},
) {
  const cache = new TtlCache<Route>(24 * 3600_000, 2_000);
  let nextSlot = 0;
  let waiting = 0;

  /** One-way driving route. `path` is only kept when asked for. */
  return async function route(
    from: Point,
    to: Point,
    { withPath = false, avoidHighways = false, listHighways }: RouteRequest = {},
  ): Promise<Route> {
    // Steps are heavy: only for a drawn route that has to be checked.
    const withSteps = listHighways ?? (withPath && avoidHighways);
    const coordinates = (p: Point) => `${p.longitude.toFixed(4)},${p.latitude.toFixed(4)}`;
    const key = [coordinates(from), coordinates(to), withPath, avoidHighways, withSteps].join(";");
    const cached = cache.get(key);
    if (cached) return cached;

    // Better to fall back to an estimate than to let the queue grow without limit.
    if (waiting >= MAX_QUEUE) throw new UpstreamError("routing: queue full");
    waiting++;
    try {
      const slot = Math.max(Date.now(), nextSlot);
      nextSlot = slot + spacingMs;
      await sleep(slot - Date.now());

      const url = new URL(ROUTE_URL);
      url.search = new URLSearchParams({
        resource,
        start: coordinates(from),
        end: coordinates(to),
        distanceUnit: "kilometer",
        timeUnit: "minute",
        getSteps: String(withSteps),
        ...(avoidHighways && { profile: "car", optimization: "fastest", constraints: NO_HIGHWAY }),
      }).toString();

      // A long route with its geometry takes longer to answer.
      const timeoutMs = withSteps ? 15_000 : withPath ? 10_000 : 6_000;
      const parsed = answer.safeParse(await getJson(fetcher, url, timeoutMs));
      if (!parsed.success) throw new UpstreamError("routing: unexpected format");
      const { distance, duration, geometry, portions } = parsed.data;
      const path = withPath
        ? (geometry?.coordinates ?? []).map(([longitude, latitude]) => ({ latitude, longitude }))
        : [];
      if (withPath && path.length < 2) throw new UpstreamError("routing: no geometry");

      const taken = withSteps ? highwaysOf(portions) : { names: [], km: 0 };
      const result = {
        distanceKm: distance,
        durationMin: duration ?? estimateMinutes(distance),
        path,
        highways: taken.names,
        highwayKm: taken.km,
      };
      cache.set(key, result);
      return result;
    } finally {
      waiting--;
    }
  };
}
