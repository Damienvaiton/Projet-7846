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
});

export interface Route {
  distanceKm: number;
  durationMin: number;
  path: Point[];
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
  return async function route(from: Point, to: Point, withPath = false): Promise<Route> {
    const coordinates = (p: Point) => `${p.longitude.toFixed(4)},${p.latitude.toFixed(4)}`;
    const key = `${coordinates(from)};${coordinates(to)};${withPath}`;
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
        getSteps: "false",
      }).toString();

      // A long route with its geometry takes longer to answer.
      const timeoutMs = withPath ? 10_000 : 6_000;
      const parsed = answer.safeParse(await getJson(fetcher, url, timeoutMs));
      if (!parsed.success) throw new UpstreamError("routing: unexpected format");
      const { distance, duration, geometry } = parsed.data;
      const path = withPath
        ? (geometry?.coordinates ?? []).map(([longitude, latitude]) => ({ latitude, longitude }))
        : [];
      if (withPath && path.length < 2) throw new UpstreamError("routing: no geometry");

      const result = { distanceKm: distance, durationMin: duration ?? estimateMinutes(distance), path };
      cache.set(key, result);
      return result;
    } finally {
      waiting--;
    }
  };
}
