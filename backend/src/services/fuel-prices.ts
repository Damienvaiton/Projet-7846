import { z } from "zod";
import { TtlCache } from "./cache.js";
import { haversineKm, type Point } from "./geo.js";
import { getJson, UpstreamError, type Fetch } from "./http.js";

export const FUELS = ["gazole", "e10", "sp95", "sp98", "e85", "gplc"] as const;
export type Fuel = (typeof FUELS)[number];

const DATASET_URL =
  "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/" +
  "prix-des-carburants-en-france-flux-instantane-v2/records";
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
/** Older prices are too doubtful to be ranked. */
const MAX_PRICE_AGE_MS = 30 * 24 * 3600 * 1000;

export interface PricedStation extends Point {
  id: string;
  address: string;
  postalCode: string;
  city: string;
  pricePerLiter: number;
  priceUpdatedAt: string | null;
}

const page = z.object({
  total_count: z.number(),
  results: z.array(z.record(z.string(), z.unknown())),
});

const stationFields = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  adresse: z.string().catch(""),
  cp: z.string().catch(""),
  ville: z.string().catch(""),
  geom: z.object({ lat: z.number(), lon: z.number() }),
});

function toStation(record: Record<string, unknown>, fuel: Fuel): PricedStation | undefined {
  const fields = stationFields.safeParse(record);
  const price = z.coerce.number().positive().max(10).safeParse(record[`${fuel}_prix`] ?? undefined);
  if (!fields.success || !price.success) return undefined;

  const updatedAt = record[`${fuel}_maj`];
  const priceUpdatedAt = typeof updatedAt === "string" ? updatedAt : null;
  if (priceUpdatedAt && Date.now() - Date.parse(priceUpdatedAt) > MAX_PRICE_AGE_MS) {
    return undefined;
  }

  const { id, adresse, cp, ville, geom } = fields.data;
  return {
    id,
    address: adresse,
    postalCode: cp,
    city: ville,
    latitude: geom.lat,
    longitude: geom.lon,
    pricePerLiter: price.data,
    priceUpdatedAt,
  };
}

export function createFuelPrices(fetcher: Fetch) {
  // The source is refreshed every 10 minutes.
  const cache = new TtlCache<PricedStation[]>(10 * 60_000);

  async function download(center: Point, radiusKm: number, fuel: Fuel) {
    const stations: PricedStation[] = [];
    for (let offset = 0; offset < MAX_PAGES * PAGE_SIZE; offset += PAGE_SIZE) {
      const url = new URL(DATASET_URL);
      // Only validated numbers and a fixed fuel name enter the query.
      url.searchParams.set(
        "where",
        `within_distance(geom, geom'POINT(${center.longitude} ${center.latitude})', ${radiusKm}km)` +
          ` and ${fuel}_prix is not null`,
      );
      url.searchParams.set("limit", String(PAGE_SIZE));
      url.searchParams.set("offset", String(offset));

      const parsed = page.safeParse(await getJson(fetcher, url));
      if (!parsed.success) throw new UpstreamError("fuel prices: unexpected format");
      for (const record of parsed.data.results) {
        const station = toStation(record, fuel);
        if (station) stations.push(station);
      }
      if (offset + PAGE_SIZE >= parsed.data.total_count) break;
    }
    return stations;
  }

  return async function findStations(origin: Point, radiusKm: number, fuel: Fuel) {
    // The exact position is not sent out: query around a point rounded to about
    // 1 km, with a margin, then filter here.
    const center = {
      latitude: Math.round(origin.latitude * 100) / 100,
      longitude: Math.round(origin.longitude * 100) / 100,
    };
    const key = `${center.latitude},${center.longitude},${radiusKm},${fuel}`;
    let stations = cache.get(key);
    if (!stations) {
      stations = await download(center, radiusKm + 1, fuel);
      cache.set(key, stations);
    }
    return stations.filter((s) => haversineKm(origin, s) <= radiusKm);
  };
}
