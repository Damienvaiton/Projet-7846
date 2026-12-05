/**
 * Brand names of the stations, from OpenStreetMap (ODbL), whose fuel stations
 * carry the identifier of the price dataset. The whole table is downloaded about
 * once a week: nothing about a user is ever sent.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { readJson, type Fetch } from "./http.js";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const QUERY = '[out:json][timeout:90];nwr["amenity"="fuel"]["ref:FR:prix-carburants"];out tags;';
/** The public Overpass servers ask to be told who is calling. */
const USER_AGENT = "plein-rentable/1.0 (+https://github.com/Damienvaiton/Projet-7846)";
const MAX_BYTES = 20_000_000;
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
/** Pause after a failure, to leave the shared service alone. */
const RETRY_MS = 3600 * 1000;
const MAX_NAME_LENGTH = 40;

export type Brands = ReadonlyMap<string, string>;

const answer = z.object({
  remark: z.string().optional(),
  elements: z.array(z.object({ tags: z.record(z.string(), z.string()).catch({}) })),
});

const saved = z.object({
  fetchedAt: z.number(),
  brands: z.record(z.string(), z.string().max(MAX_NAME_LENGTH)),
});

/** First value of a tag, without control characters. */
const clean = (value: string | undefined) =>
  value?.split(";")[0]?.replace(/\p{C}/gu, "").trim().slice(0, MAX_NAME_LENGTH) || null;

function toBrands(body: unknown): Brands {
  const parsed = answer.safeParse(body);
  // A "runtime error" remark comes with a partial answer.
  if (!parsed.success || parsed.data.remark?.includes("runtime error")) {
    throw new Error("unexpected answer");
  }
  const brands = new Map<string, string>();
  for (const { tags } of parsed.data.elements) {
    const name = clean(tags.brand) ?? clean(tags.name);
    if (!name) continue;
    for (const id of (tags["ref:FR:prix-carburants"] ?? "").split(";")) {
      if (/^\d{1,10}$/.test(id.trim())) brands.set(id.trim(), name);
    }
  }
  if (!brands.size) throw new Error("empty answer");
  return brands;
}

export interface BrandOptions {
  /** Keeps the table between restarts. */
  cacheFile?: string;
  /** How long the very first callers wait for the table. */
  waitMs?: number;
  onFailure?: (reason: string) => void;
}

/**
 * Returns the known brands, by station id. Never fails and hardly ever waits:
 * without the table, stations are simply shown without a brand.
 */
export function createBrands(
  fetcher: Fetch,
  { cacheFile, waitMs = 1_500, onFailure = () => {} }: BrandOptions = {},
) {
  let brands: Brands = new Map();
  let fetchedAt = 0;
  let retryAt = 0;
  let pending: Promise<void> | undefined;
  let restored: Promise<void> | undefined;

  async function restore() {
    if (!cacheFile) return;
    try {
      const file = saved.parse(JSON.parse(await readFile(cacheFile, "utf8")));
      brands = new Map(Object.entries(file.brands));
      fetchedAt = file.fetchedAt;
    } catch {
      // Missing or damaged: downloaded again.
    }
  }

  async function save() {
    if (!cacheFile) return;
    const content = JSON.stringify({ fetchedAt, brands: Object.fromEntries(brands) });
    await mkdir(dirname(cacheFile), { recursive: true });
    // Written aside first, so that a stopped server leaves no half file.
    await writeFile(`${cacheFile}.tmp`, content, { mode: 0o600 });
    await rename(`${cacheFile}.tmp`, cacheFile);
  }

  async function refresh() {
    try {
      const response = await fetcher(new URL(OVERPASS_URL), {
        method: "POST",
        body: new URLSearchParams({ data: QUERY }),
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(100_000),
        redirect: "error",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      brands = toBrands(await readJson(response, MAX_BYTES));
      fetchedAt = Date.now();
      await save();
    } catch (error) {
      retryAt = Date.now() + RETRY_MS;
      onFailure(error instanceof Error ? error.message : "unknown");
    }
  }

  return async function current(): Promise<Brands> {
    restored ??= restore();
    await restored;
    if (!pending && Date.now() - fetchedAt > MAX_AGE_MS && Date.now() >= retryAt) {
      pending = refresh().finally(() => {
        pending = undefined;
      });
    }
    if (!brands.size && pending) {
      await Promise.race([pending, delay(waitMs, undefined, { ref: false })]);
    }
    return brands;
  };
}
