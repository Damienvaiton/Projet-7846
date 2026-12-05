import { z } from "zod";
import { TtlCache } from "./cache.js";
import type { Fuel } from "./fuel-prices.js";
import { getJson, UpstreamError, type Fetch } from "./http.js";

/** ADEME "Car Labelling": official figures of the cars sold new in France. */
const LINES_URL = "https://data.ademe.fr/data-fair/api/v1/datasets/ademe-car-labelling/lines";
const MAX_MODELS = 20;

export interface CarModel {
  brand: string;
  model: string;
  /** Engine and gearbox, as sold. */
  version: string;
  fuel: Fuel;
  /** Official mixed consumption (WLTP), in L/100 km. */
  consumption: number;
  /** Plug-in hybrids have very optimistic official figures. */
  pluginHybrid: boolean;
}

const answer = z.object({ results: z.array(z.record(z.string(), z.unknown())) });

/** "Libellé modèle" and "libelle_modele" are the same column. */
const column = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Fuel of this app for an ADEME energy label; undefined when not supported. */
export function fuelOf(energy: string): Fuel | undefined {
  const label = column(energy);
  if (/ethanol|e85/.test(label)) return "e85";
  if (label.includes("gpl")) return "gplc";
  // Natural gas, hydrogen: not sold by the price source.
  if (/gnv|gaznat|hydrogene/.test(label)) return undefined;
  if (/gazole|diesel|elecgo|^go/.test(label)) return "gazole";
  if (label.includes("ess")) return "e10";
  return undefined;
}

const number = (value: unknown) => {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

function toModel(record: Record<string, unknown>): CarModel | undefined {
  const fields = new Map(Object.entries(record).map(([key, value]) => [column(key), value]));
  const text = (name: string) => String(fields.get(name) ?? "").trim().slice(0, 120);

  const energy = text("energie");
  const fuel = fuelOf(energy);
  const low = number(fields.get("consovitessemixtemin"));
  const high = number(fields.get("consovitessemixtemax"));
  const brand = text("marque");
  const model = text("libellemodele") || text("modele");
  if (!fuel || !brand || !model || !(low ?? high)) return undefined;

  const consumption = Math.round((((low ?? high)! + (high ?? low)!) / 2) * 10) / 10;
  if (consumption > 50) return undefined;
  return {
    brand,
    model,
    version: text("descriptioncommerciale") || model,
    fuel,
    consumption: Math.max(1, consumption),
    pluginHybrid: /\bHR\b/.test(energy.toUpperCase()),
  };
}

export function createVehicles(fetcher: Fetch) {
  // The dataset changes a few times a year.
  const cache = new TtlCache<CarModel[]>(24 * 3600_000);

  return async function searchCars(query: string): Promise<CarModel[]> {
    // Letters, digits and dots only: no operator of the search syntax gets through.
    const words = query.replace(/[^\p{L}\p{N}.]+/gu, " ").trim().toLowerCase();
    if (!words) return [];
    const cached = cache.get(words);
    if (cached) return cached;

    const url = new URL(LINES_URL);
    url.search = new URLSearchParams({ q: words, q_mode: "complete", size: "100" }).toString();

    const parsed = answer.safeParse(await getJson(fetcher, url));
    if (!parsed.success) throw new UpstreamError("vehicles: unexpected format");
    const { results } = parsed.data;
    const [sample] = results;
    if (sample && !Object.keys(sample).some((key) => column(key) === "marque")) {
      // Column names only, to diagnose a change of the dataset.
      throw new UpstreamError(`vehicles: unexpected columns (${Object.keys(sample).join(", ")})`);
    }

    const models = new Map<string, CarModel>();
    for (const record of results) {
      const car = toModel(record);
      if (car) models.set(`${car.brand}|${car.version}|${car.fuel}|${car.consumption}`, car);
    }
    const found = [...models.values()].slice(0, MAX_MODELS);
    cache.set(words, found);
    return found;
  };
}
