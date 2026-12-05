import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { TtlCache } from "./cache.js";
import type { Point } from "./geo.js";
import { getJson, UpstreamError, type Fetch } from "./http.js";

const ROUTE_URL = "https://data.geopf.fr/navigation/itineraire";
/** The service allows 5 requests per second per IP: stay at 4. */
const DEFAULT_SPACING_MS = 250;
const MAX_QUEUE = 40;

const route = z.object({ distance: z.coerce.number().nonnegative() });

export function createRouting(
  fetcher: Fetch,
  {
    spacingMs = DEFAULT_SPACING_MS,
    resource = process.env.ROUTING_RESOURCE ?? "bdtopo-osrm",
  } = {},
) {
  const cache = new TtlCache<number>(24 * 3600_000, 5_000);
  let nextSlot = 0;
  let waiting = 0;

  /** One-way road distance in km. */
  return async function roadDistanceKm(from: Point, to: Point): Promise<number> {
    const coordinates = (p: Point) => `${p.longitude.toFixed(4)},${p.latitude.toFixed(4)}`;
    const key = `${coordinates(from)};${coordinates(to)}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;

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
        getSteps: "false",
      }).toString();

      const parsed = route.safeParse(await getJson(fetcher, url, 4_000));
      if (!parsed.success) throw new UpstreamError("routing: unexpected format");
      cache.set(key, parsed.data.distance);
      return parsed.data.distance;
    } finally {
      waiting--;
    }
  };
}
