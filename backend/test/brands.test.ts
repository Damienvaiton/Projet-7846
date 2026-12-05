import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrands } from "../src/services/brands.js";
import { readJson, type Fetch } from "../src/services/http.js";

const station = (ref: string, tags: Record<string, string>) => ({
  type: "node",
  tags: { "ref:FR:prix-carburants": ref, ...tags },
});

const elements = [
  station("1", { brand: "Leclerc", name: "Station du centre" }),
  station("2;3", { name: "Garage\u0000 Martin" }),
  station("4", {}),
  station("abc", { brand: "Total" }),
];

const answering = (body: object, status = 200) =>
  vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    Response.json(body, { status }),
  );

const folders: string[] = [];
const cacheFile = async () => {
  const folder = await mkdtemp(join(tmpdir(), "brands-"));
  folders.push(folder);
  return join(folder, "cache", "brands.json");
};

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(folders.splice(0).map((f) => rm(f, { recursive: true })));
});

describe("brands", () => {
  it("maps station ids to the brand, else the name", async () => {
    const brands = await createBrands(answering({ elements }) as Fetch)();

    expect(Object.fromEntries(brands)).toEqual({
      "1": "Leclerc",
      "2": "Garage Martin",
      "3": "Garage Martin",
    });
  });

  it("identifies itself and sends nothing but the fixed query", async () => {
    const fetcher = answering({ elements });
    await createBrands(fetcher as Fetch)();

    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe("https://overpass-api.de/api/interpreter");
    expect(new Headers(init!.headers).get("user-agent")).toContain("github.com");
    expect(String(init!.body)).toMatch(/^data=/);
  });

  it("downloads the table once", async () => {
    const fetcher = answering({ elements });
    const current = createBrands(fetcher as Fetch);
    await Promise.all([current(), current()]);
    await current();

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an error status", {}, 429],
    ["a partial answer", { elements, remark: "runtime error: Query timed out" }, 200],
    ["an empty answer", { elements: [] }, 200],
    ["another format", { nope: true }, 200],
  ])("stays empty and waits before retrying after %s", async (_label, body, status) => {
    const fetcher = answering(body, status);
    const onFailure = vi.fn();
    const current = createBrands(fetcher as Fetch, { onFailure });

    expect((await current()).size).toBe(0);
    await current();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not hold a search back when the service is slow", async () => {
    const never = vi.fn(() => new Promise<Response>(() => {}));
    const brands = await createBrands(never as Fetch, { waitMs: 5 })();

    expect(brands.size).toBe(0);
  });

  it("keeps the table between restarts", async () => {
    const file = await cacheFile();
    await createBrands(answering({ elements }) as Fetch, { cacheFile: file })();
    expect(await readFile(file, "utf8")).toContain("Leclerc");

    const fetcher = answering({ elements });
    const brands = await createBrands(fetcher as Fetch, { cacheFile: file })();

    expect(brands.get("1")).toBe("Leclerc");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("downloads again when the saved file is damaged or old", async () => {
    const file = await cacheFile();
    await createBrands(answering({ elements }) as Fetch, { cacheFile: file })();
    await writeFile(file, JSON.stringify({ fetchedAt: 0, brands: { "1": "Ancienne" } }));
    const fetcher = answering({ elements });
    const current = createBrands(fetcher as Fetch, { cacheFile: file });

    // The old table is served while the new one comes.
    await current();
    await vi.waitFor(async () => expect((await current()).get("1")).toBe("Leclerc"));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("readJson", () => {
  it("gives up on an oversized answer", async () => {
    await expect(readJson(Response.json({ big: "x".repeat(100) }), 50)).rejects.toThrow(
      "too large",
    );
  });
});
