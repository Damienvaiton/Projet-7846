import { z } from "zod";
import type { Point } from "./geo.js";
import { getJson, UpstreamError, type Fetch } from "./http.js";

const SEARCH_URL = "https://data.geopf.fr/geocodage/search";

export interface Address extends Point {
  label: string;
}

const featureCollection = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({ label: z.string() }),
    }),
  ),
});

export function createGeocoding(fetcher: Fetch) {
  return async function searchAddress(query: string): Promise<Address[]> {
    const url = new URL(SEARCH_URL);
    url.search = new URLSearchParams({ q: query, limit: "5" }).toString();

    const parsed = featureCollection.safeParse(await getJson(fetcher, url));
    if (!parsed.success) throw new UpstreamError("geocoding: unexpected format");

    return parsed.data.features.map(({ geometry, properties }) => ({
      label: properties.label,
      longitude: geometry.coordinates[0],
      latitude: geometry.coordinates[1],
    }));
  };
}
