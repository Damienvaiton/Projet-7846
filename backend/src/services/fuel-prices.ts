import { z } from "zod";
import { TtlCache } from "./cache.js";
import type { Point } from "./geo.js";
import { getJson, UpstreamError, type Fetch } from "./http.js";
import { parseHours, type Hours } from "./opening-hours.js";

export const FUELS = ["gazole", "e10", "sp95", "sp98", "e85", "gplc"] as const;
export type Fuel = (typeof FUELS)[number];

const DATASET_URL =
  "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/" +
  "prix-des-carburants-en-france-flux-instantane-v2/records";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
/** Older prices are too doubtful to be ranked. */
const MAX_PRICE_AGE_MS = 30 * 24 * 3600 * 1000;
/** A longer "temporary" shortage most likely means the fuel is no longer sold. */
const MAX_SHORTAGE_AGE_MS = 90 * 24 * 3600 * 1000;
/** Keeps the query URL short on long trips. */
const CIRCLES_PER_QUERY = 15;

export interface StationPlace extends Point {
  id: string;
  address: string;
  postalCode: string;
  city: string;
  /** Only reachable from a motorway. */
  onHighway: boolean;
  hours: Hours | null;
}

export interface PricedStation extends StationPlace {
  pricePerLiter: number;
  priceUpdatedAt: string | null;
  /** Far below the other stations of the area: possibly a typing error. */
  unusuallyLow: boolean;
}

/** A station temporarily out of the wanted fuel. */
export interface Shortage extends StationPlace {
  since: string | null;
}

export interface Prices {
  stations: PricedStation[];
  shortages: Shortage[];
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

/** Fuel names of a list field, given either as an array or as a separated text. */
const fuelList = (value: unknown) =>
  (Array.isArray(value) ? value : typeof value === "string" ? value.split(/[;,]/) : []).map(
    (name) => String(name).trim().toLowerCase(),
  );

const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const olderThan = (date: string | null, ageMs: number) =>
  date !== null && Date.now() - Date.parse(date) > ageMs;

/** The dataset also says in two other fields whether a station has a card pump. */
const hasAutomate = (record: Record<string, unknown>) =>
  text(record.horaires_automate_24_24)?.toLowerCase() === "oui" ||
  /^automate-24-24/i.test(text(record.horaires_jour) ?? "");

/** Adds the record to the stations selling the fuel, or to those out of it. */
function readRecord(record: Record<string, unknown>, fuel: Fuel, into: Prices): void {
  const fields = stationFields.safeParse(record);
  if (!fields.success) return;
  const { id, adresse, cp, ville, geom } = fields.data;
  const place: StationPlace = {
    id,
    address: adresse,
    postalCode: cp,
    city: ville,
    // "pop" is "A" for a motorway area, "R" for any other road.
    onHighway: text(record.pop)?.toUpperCase() === "A",
    latitude: geom.lat,
    longitude: geom.lon,
    hours: parseHours(record.horaires, hasAutomate(record)),
  };

  const type = text(record[`${fuel}_rupture_type`])?.toLowerCase();
  const temporary =
    type === "temporaire" || fuelList(record.carburants_rupture_temporaire).includes(fuel);
  const definitive =
    type === "definitive" || fuelList(record.carburants_rupture_definitive).includes(fuel);
  // Out of stock: never ranked, even if a price is still published.
  if (temporary || definitive) {
    const since = text(record[`${fuel}_rupture_debut`]);
    if (temporary && !definitive && !olderThan(since, MAX_SHORTAGE_AGE_MS)) {
      into.shortages.push({ ...place, since });
    }
    return;
  }

  const price = z.coerce.number().positive().max(10).safeParse(record[`${fuel}_prix`] ?? undefined);
  const priceUpdatedAt = text(record[`${fuel}_maj`]);
  if (!price.success || olderThan(priceUpdatedAt, MAX_PRICE_AGE_MS)) return;
  into.stations.push({ ...place, pricePerLiter: price.data, priceUpdatedAt, unusuallyLow: false });
}

/** Below this share of the median price, a price looks wrong. */
const LOW_PRICE_RATIO = 0.8;
/** The median of fewer stations says too little. */
const MIN_STATIONS_FOR_MEDIAN = 5;

/** Marks the prices far below the median of the area, without touching the cached ones. */
function flagUnusuallyLow(stations: PricedStation[]): PricedStation[] {
  if (stations.length < MIN_STATIONS_FOR_MEDIAN) return stations;
  const sorted = stations.map((s) => s.pricePerLiter).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  return stations.map((s) => ({ ...s, unusuallyLow: s.pricePerLiter < median * LOW_PRICE_RATIO }));
}

/** Rounded to about 1 km: exact positions are never sent to the price service. */
const round = (p: Point) => ({
  latitude: Math.round(p.latitude * 100) / 100,
  longitude: Math.round(p.longitude * 100) / 100,
});

export function createFuelPrices(fetcher: Fetch) {
  // The source is refreshed every 10 minutes.
  const cache = new TtlCache<Prices>(10 * 60_000);

  async function query(where: string, fuel: Fuel): Promise<Prices> {
    const key = `${fuel} ${where}`;
    const cached = cache.get(key);
    if (cached) return cached;

    const found: Prices = { stations: [], shortages: [] };
    for (let offset = 0; offset < MAX_PAGES * PAGE_SIZE; offset += PAGE_SIZE) {
      const url = new URL(DATASET_URL);
      url.searchParams.set("where", where);
      url.searchParams.set("limit", String(PAGE_SIZE));
      url.searchParams.set("offset", String(offset));

      const parsed = page.safeParse(await getJson(fetcher, url));
      if (!parsed.success) throw new UpstreamError("fuel prices: unexpected format");
      for (const record of parsed.data.results) readRecord(record, fuel, found);
      if (offset + PAGE_SIZE >= parsed.data.total_count) break;
    }
    cache.set(key, found);
    return found;
  }

  /** Current prices and shortages inside any of the circles (centers rounded here). */
  return async function inCircles(
    centers: readonly Point[],
    radiusKm: number,
    fuel: Fuel,
  ): Promise<Prices> {
    // Only numbers enter the query.
    const circles = [
      ...new Set(
        centers
          .map(round)
          .map((c) => `within_distance(geom, geom'POINT(${c.longitude} ${c.latitude})', ${radiusKm}km)`),
      ),
    ];

    // Overlapping circles of different batches return the same stations twice.
    const stations = new Map<string, PricedStation>();
    const shortages = new Map<string, Shortage>();
    for (let i = 0; i < circles.length; i += CIRCLES_PER_QUERY) {
      const where = circles.slice(i, i + CIRCLES_PER_QUERY).join(" or ");
      const found = await query(where, fuel);
      for (const s of found.stations) stations.set(s.id, s);
      for (const s of found.shortages) shortages.set(s.id, s);
    }
    return { stations: flagUnusuallyLow([...stations.values()]), shortages: [...shortages.values()] };
  };
}
