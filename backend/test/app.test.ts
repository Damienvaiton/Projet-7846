import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp as buildApp } from "../src/app.js";
import { createLogger } from "../src/logger.js";
import type { Fetch } from "../src/services/http.js";

const origin = { latitude: 48.8566, longitude: 2.3522 };
const search = { ...origin, fuel: "gazole", consumption: 6, liters: 40, radiusKm: 15 };

const record = (id: number, lat: number, price: number, updatedAt = new Date()) => ({
  id,
  adresse: `${id} rue de test`,
  cp: "75000",
  ville: "Paris",
  geom: { lat, lon: origin.longitude },
  gazole_prix: price,
  gazole_maj: updatedAt.toISOString(),
});

const records = [
  record(1, 48.874, 1.75),
  record(2, 48.946, 1.69),
  record(3, 48.86, 1.1, new Date("2020-01-01")), // outdated price
  record(4, 49.5, 1.0), // outside the radius
];

const destination = { latitude: 49.0366, longitude: 2.3522 };
const destinationParam = "2.3522,49.0366";

/** Temporarily out of diesel, with an old price still published. */
const empty = {
  ...record(5, 48.87, 1.0),
  gazole_rupture_type: "temporaire",
  gazole_rupture_debut: new Date().toISOString(),
};

/** Fake public services. Road distances: 2 km to the near station, 12 km to the far one. */
function fakeFetch({ routing = true, prices = true, stations = records as object[] } = {}) {
  return vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/records")) {
      return prices
        ? Response.json({ total_count: stations.length, results: stations })
        : new Response("down", { status: 503 });
    }
    if (url.pathname.endsWith("/interpreter")) {
      return Response.json({
        elements: [{ tags: { "ref:FR:prix-carburants": "2", brand: "Leclerc" } }],
      });
    }
    if (url.pathname.endsWith("/itineraire")) {
      if (!routing) return new Response("down", { status: 503 });
      const [start, end] = [url.searchParams.get("start")!, url.searchParams.get("end")!];
      // Whole trip: 20 km. Through the near station: 21 km, through the far one: 30 km.
      if (end === destinationParam) {
        if (start.endsWith(",48.8740")) return Response.json({ distance: 19, duration: 22 });
        if (start.endsWith(",48.9460")) return Response.json({ distance: 18, duration: 25 });
        return Response.json({
          distance: 20,
          duration: 24,
          geometry: { coordinates: [[2.3522, 48.8566], [2.3522, 49.0366]] },
        });
      }
      const near = end.endsWith(",48.8740");
      return Response.json({ distance: near ? 2 : 12, duration: near ? 3 : 15 });
    }
    return Response.json({
      features: [{ geometry: { coordinates: [2.35, 48.85] }, properties: { label: "Paris" } }],
    });
  });
}

// Keeps the test output quiet.
const silent = createLogger({ write: () => {} });
const createApp = (options: Parameters<typeof buildApp>[0] = {}) =>
  buildApp({ logger: silent, fetcher: fakeFetch() as Fetch, routingSpacingMs: 0, ...options });

const post = (path: string, body: string | object, app = createApp()) =>
  request(app).post(path).set("Content-Type", "application/json").send(body);

describe("POST /api/nearby", () => {
  it("ranks current stations of the radius by real cost", async () => {
    const response = await post("/api/nearby", search);

    expect(response.status).toBe(200);
    expect(response.body.stations.map((s: { id: string }) => s.id)).toEqual(["2", "1"]);
    expect(response.body.stations[0]).toMatchObject({
      distanceKm: 12,
      distanceSource: "road",
      totalCost: 70.03,
      savings: 0.42,
    });
  });

  it("falls back to estimated distances when routing fails", async () => {
    const app = createApp({ fetcher: fakeFetch({ routing: false }) as Fetch });
    const response = await post("/api/nearby", search, app);

    expect(response.status).toBe(200);
    expect(response.body.stations[0].distanceSource).toBe("estimate");
  });

  it("answers 502 without details when prices are unavailable", async () => {
    const app = createApp({ fetcher: fakeFetch({ prices: false }) as Fetch });
    const response = await post("/api/nearby", search, app);

    expect(response.status).toBe(502);
    expect(response.body).toEqual({ error: "Data service unavailable" });
  });

  it("does not send the exact position to the price service", async () => {
    const fetcher = fakeFetch();
    await post("/api/nearby", search, createApp({ fetcher: fetcher as Fetch }));

    const priceUrl = decodeURIComponent(String(fetcher.mock.calls[0]![0]));
    expect(priceUrl).toContain("POINT(2.35+48.86)");
    expect(priceUrl).not.toContain("48.8566");
  });

  it.each([
    ["an unknown fuel", { ...search, fuel: "gazole) or (1=1" }],
    ["a text latitude", { ...search, latitude: "48" }],
    ["a huge radius", { ...search, radiusKm: 500 }],
    ["an unknown field", { ...search, admin: true }],
  ])("rejects %s", async (_label, body) => {
    const response = await post("/api/nearby", body);

    expect(response.status).toBe(400);
  });
});

describe("nearby options", () => {
  it("drops stations the car cannot reach", async () => {
    const response = await post("/api/nearby", { ...search, rangeKm: 5 });

    expect(response.body.stations.map((s: { id: string }) => s.id)).toEqual(["1"]);
  });

  it("ranks the near station first when time has a value", async () => {
    const response = await post("/api/nearby", { ...search, hourlyValue: 20 });

    expect(response.body.stations[0]).toMatchObject({ id: "1", extraMin: 6, timeCost: 2 });
  });
});

describe("POST /api/route", () => {
  const trip = {
    ...origin,
    destination,
    corridorKm: 3,
    fuel: "gazole",
    consumption: 6,
    liters: 40,
  };

  it("counts only the detour", async () => {
    const response = await post("/api/route", trip);

    expect(response.status).toBe(200);
    expect(response.body.route).toMatchObject({ distanceKm: 20, durationMin: 24 });
    expect(response.body.route.path).toHaveLength(2);
    expect(response.body.stations.map((s: { id: string }) => s.id)).toEqual(["2", "1"]);
    // Far station: 12 km there + 18 km onwards - 20 km direct.
    expect(response.body.stations[0]).toMatchObject({ extraKm: 10, distanceKm: 12 });
    expect(response.body.stations[1]).toMatchObject({ extraKm: 1 });
  });

  it("answers 502 when the route itself cannot be computed", async () => {
    const app = createApp({ fetcher: fakeFetch({ routing: false }) as Fetch });

    expect((await post("/api/route", trip, app)).status).toBe(502);
  });

  it("refuses very long trips", async () => {
    const response = await post("/api/route", {
      ...trip,
      destination: { latitude: 43.3, longitude: 5.37 },
    });

    expect(response.status).toBe(422);
  });

  it("rejects extra fields in the destination", async () => {
    const response = await post("/api/route", { ...trip, destination: { ...destination, x: 1 } });

    expect(response.status).toBe(400);
  });
});

describe("shortages", () => {
  const stations = [
    ...records,
    empty,
    // Fuel no longer sold: neither ranked nor reported.
    { ...record(6, 48.865, 1.0), gazole_rupture_type: "definitive" },
    // "Temporary" for a year: not reported either.
    { ...empty, id: 7, gazole_rupture_debut: "2020-01-01T00:00:00Z" },
    { ...record(8, 48.862, 1.0), carburants_rupture_temporaire: "SP95;Gazole" },
  ];
  const app = () => createApp({ fetcher: fakeFetch({ stations }) as Fetch });

  it("reports them apart and never ranks them", async () => {
    const response = await post("/api/nearby", search, app());

    expect(response.body.stations.map((s: { id: string }) => s.id)).toEqual(["2", "1"]);
    expect(response.body.outOfStock.map((s: { id: string }) => s.id)).toEqual(["8", "5"]);
  });

  it("ignores a shortage of another fuel", async () => {
    const response = await post(
      "/api/nearby",
      { ...search, fuel: "e10" },
      createApp({
        fetcher: fakeFetch({ stations: [{ ...empty, e10_prix: 1.8 }] }) as Fetch,
      }),
    );

    expect(response.body.outOfStock).toEqual([]);
    expect(response.body.stations).toHaveLength(1);
  });
});

describe("POST /api/plan", () => {
  // 20 km at 20 L/100 km burn 4 L; the reserve of a 10 L tank is 3 L.
  const plan = {
    ...origin,
    destination,
    corridorKm: 3,
    fuel: "gazole",
    consumption: 20,
    tank: 10,
    startLiters: 5,
  };

  it("chooses the stops and measures them on real roads", async () => {
    const response = await post("/api/plan", plan);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ feasible: true, reserveLiters: 3 });
    expect(response.body.stops).toHaveLength(1);
    expect(response.body.stops[0]).toMatchObject({ distanceSource: "road" });
    expect(response.body.totalLiters).toBe(response.body.stops[0].liters);
    expect(response.body.arrivalLiters).toBeGreaterThanOrEqual(3);
  });

  it("needs no stop with enough fuel", async () => {
    const response = await post("/api/plan", { ...plan, startLiters: 10 });

    expect(response.body).toMatchObject({ feasible: true, stops: [], totalCost: 0 });
  });

  it("says when no station allows the trip", async () => {
    const app = createApp({ fetcher: fakeFetch({ stations: [empty] }) as Fetch });
    const response = await post("/api/plan", plan, app);

    expect(response.body).toMatchObject({ feasible: false, reachableKm: 10 });
    expect(response.body.outOfStock).toHaveLength(1);
  });

  it.each([
    ["more fuel than the tank holds", { ...plan, startLiters: 20 }],
    ["a missing tank size", { ...plan, tank: undefined }],
    ["an unknown field", { ...plan, liters: 40 }],
  ])("rejects %s", async (_label, body) => {
    expect((await post("/api/plan", body)).status).toBe(400);
  });
});

describe("without motorways", () => {
  /** The cheapest station, but on a motorway area. */
  const motorway = { ...record(9, 48.874, 1.2), pop: "A" };
  const stations = [...records, motorway];

  const ban = JSON.stringify({
    constraintType: "banned",
    key: "wayType",
    operator: "=",
    value: "autoroute",
  });
  const routingCalls = (fetcher: ReturnType<typeof fakeFetch>) =>
    fetcher.mock.calls
      .map(([input]) => new URL(String(input)))
      .filter((url) => url.pathname.endsWith("/itineraire"));
  const trip = { ...origin, destination, fuel: "gazole", consumption: 6, liters: 40, corridorKm: 3 };

  it("bans them from every route and skips their stations", async () => {
    const fetcher = fakeFetch({ stations });
    const app = createApp({ fetcher: fetcher as Fetch });
    const response = await post("/api/route", { ...trip, avoidHighways: true }, app);

    expect(response.status).toBe(200);
    expect(response.body.stations.map((s: { id: string }) => s.id)).not.toContain("9");
    const calls = routingCalls(fetcher);
    expect(calls.length).toBeGreaterThan(1);
    for (const url of calls) expect(url.searchParams.get("constraints")).toBe(ban);
  });

  it("keeps them by default", async () => {
    const fetcher = fakeFetch({ stations });
    const app = createApp({ fetcher: fetcher as Fetch });
    const response = await post("/api/route", trip, app);

    expect(response.body.stations.map((s: { id: string }) => s.id)).toContain("9");
    expect(response.body.route.highways).toEqual([]);
    for (const url of routingCalls(fetcher)) expect(url.searchParams.has("constraints")).toBe(false);
  });

  it("applies to searches around too", async () => {
    const fetcher = fakeFetch({ stations });
    const app = createApp({ fetcher: fetcher as Fetch });
    const response = await post("/api/nearby", { ...search, avoidHighways: true }, app);

    expect(response.body.stations.map((s: { id: string }) => s.id)).toEqual(["2", "1"]);
    for (const url of routingCalls(fetcher)) expect(url.searchParams.get("constraints")).toBe(ban);
  });

  it("names the motorways the service still takes", async () => {
    const step = (distance: number, number: string) => ({
      distance,
      attributes: { name: { cpx_numero: number } },
    });
    const normal = fakeFetch();
    const fetcher = (async (input: URL) => {
      const response = await normal(input);
      if (input.searchParams.get("getSteps") !== "true") return response;
      const steps = [step(3, "A6;E15"), step(0.4, "A86"), step(5, "N7"), step(2, "A6")];
      return Response.json({ ...(await response.json()), portions: [{ steps }] });
    }) as Fetch;
    const response = await post(
      "/api/route",
      { ...trip, avoidHighways: true },
      createApp({ fetcher }),
    );

    // A86 for 400 m is only a junction.
    expect(response.body.route.highways).toEqual(["A6"]);
  });
});

describe("consumption and price checks", () => {
  const cheap = (id: number, price: number) => record(id, 48.87 + id / 1000, price);

  it("flags a price far below the area, and only that one", async () => {
    const stations = [cheap(10, 1.1), ...[11, 12, 13, 14, 15].map((id) => cheap(id, 1.75))];
    const response = await post("/api/nearby", search, createApp({ fetcher: fakeFetch({ stations }) as Fetch }));
    const flagged = response.body.stations.filter((s: { unusuallyLow: boolean }) => s.unusuallyLow);

    expect(flagged.map((s: { id: string }) => s.id)).toEqual(["10"]);
  });

  it("does not guess with too few stations", async () => {
    const response = await post("/api/nearby", search);

    expect(response.body.stations.every((s: { unusuallyLow: boolean }) => !s.unusuallyLow)).toBe(true);
  });

  it("gives the consumption of a trip at its own speed", async () => {
    const trip = { ...origin, destination, corridorKm: 3, fuel: "gazole", consumption: 6 };
    const response = await post("/api/plan", { ...trip, tank: 40, startLiters: 40 });

    // 20 km in 24 minutes: 50 km/h.
    expect(response.body.tripConsumption).toBeCloseTo(6 * 0.98, 1);
    expect(response.body).toHaveProperty("averagePrice");
  });
});

describe("POST /api/compare", () => {
  const body = {
    ...origin,
    destination,
    consumption: 6,
    pricePerLiter: 1.8,
    hourlyValue: 10,
    tollPer100Km: 10,
  };
  /** Motorway: 100 km in 60 minutes. Without: 120 km in 100 minutes. */
  const itinerary = (leak = false): Fetch =>
    (async (input: string | URL | Request) => {
      const banned = new URL(String(input)).searchParams.has("constraints");
      const steps = (distance: number, name: string) => ({
        portions: [{ steps: [{ distance, attributes: { name: { cpx_numero: name } } }] }],
      });
      if (banned) return Response.json({ distance: 120, duration: 100, ...steps(leak ? 5 : 0, "A1") });
      return Response.json({ distance: 100, duration: 60, ...steps(90, "A6") });
    }) as Fetch;

  it("prices fuel, toll and time of both routes", async () => {
    const response = await post("/api/compare", body, createApp({ fetcher: itinerary() }));

    expect(response.status).toBe(200);
    const { withMotorways, without } = response.body;
    expect(withMotorways).toMatchObject({ highwayKm: 90, highways: ["A6"], tollCost: 9, timeCost: 10 });
    // 100 km at 100 km/h: 6 L/100 × 1.03.
    expect(withMotorways.liters).toBeCloseTo(6.18, 1);
    expect(without).toMatchObject({ highwayKm: 0, tollCost: 0, timeCost: 16.67 });
    expect(response.body.avoidanceFailed).toBe(false);
    expect(response.body.savingsWithout).toBeCloseTo(
      withMotorways.totalCost - without.totalCost,
      1,
    );
  });

  it("says when the service still takes a motorway it was asked to avoid", async () => {
    const response = await post("/api/compare", body, createApp({ fetcher: itinerary(true) }));

    expect(response.body.avoidanceFailed).toBe(true);
  });

  it.each([
    ["a missing price", { ...body, pricePerLiter: undefined }],
    ["a huge toll", { ...body, tollPer100Km: 500 }],
    ["an unknown field", { ...body, admin: true }],
  ])("rejects %s", async (_label, invalid) => {
    expect((await post("/api/compare", invalid)).status).toBe(400);
  });

  it("refuses very long trips", async () => {
    const far = { ...body, destination: { latitude: 41, longitude: 29 } };

    expect((await post("/api/compare", far)).status).toBe(422);
  });
});

describe("brands and opening hours", () => {
  // A Monday evening in France.
  const evening = () => new Date("2026-12-07T21:00:00+01:00");
  const hours = (close: string, automate = "") =>
    JSON.stringify({
      "@automate-24-24": automate,
      jour: [{ "@id": "1", "@ferme": "", horaire: { "@ouverture": "07.00", "@fermeture": close } }],
    });
  const open = (stations: object[]) =>
    createApp({ fetcher: fakeFetch({ stations }) as Fetch, now: evening });
  const [near, far] = records as [object, object];

  it("names the stations and keeps internal data out", async () => {
    const response = await post("/api/nearby", search);
    const [first, second] = response.body.stations;

    expect(first).toMatchObject({ id: "2", brand: "Leclerc", opening: { state: "unknown" } });
    expect(second.brand).toBeNull();
    expect(first).not.toHaveProperty("hours");
    expect(first).not.toHaveProperty("etaMin");
  });

  it("never proposes a station closed on arrival", async () => {
    const app = open([
      { ...near, horaires: hours("23.00") },
      { ...far, horaires: hours("20.00") },
    ]);
    const response = await post("/api/nearby", search, app);

    expect(response.body.closedCount).toBe(1);
    expect(response.body.stations).toEqual([
      expect.objectContaining({ id: "1", opening: { state: "open", closesAt: "23:00" } }),
    ]);
  });

  it("checks again with the real driving time", async () => {
    const fake = fakeFetch({ stations: [{ ...far, horaires: hours("21.40") }] });
    // Estimated 19 minutes away, but an hour on the road: closed by then.
    const slow: Fetch = (input, init) =>
      String(input).includes("/itineraire")
        ? Promise.resolve(Response.json({ distance: 12, duration: 60 }))
        : fake(input, init);
    const response = await post("/api/nearby", search, createApp({ fetcher: slow, now: evening }));

    expect(response.body.stations).toEqual([]);
    expect(response.body.closedCount).toBe(1);
  });

  it("keeps card pumps open at night", async () => {
    const app = open([{ ...far, horaires: hours("20.00", "1") }]);
    const response = await post("/api/nearby", search, app);

    expect(response.body.stations[0].opening).toEqual({ state: "always" });
  });

  it("leaves closed stations out of routes and plans", async () => {
    const app = open([{ ...near, horaires: hours("20.00") }, far]);
    const trip = { ...origin, destination, corridorKm: 3, fuel: "gazole", consumption: 6 };
    const along = await post("/api/route", { ...trip, liters: 40 }, app);
    const plan = await post("/api/plan", { ...trip, tank: 40, startLiters: 3 }, app);

    expect(along.body.stations.map((s: { id: string }) => s.id)).toEqual(["2"]);
    expect(along.body.closedCount).toBe(1);
    expect(plan.body.closedCount).toBe(1);
  });
});

describe("POST /api/vehicles", () => {
  const cars = vi.fn(async () => Response.json({ results: [] })) as unknown as Fetch;

  it("searches the car catalogue", async () => {
    const response = await post("/api/vehicles", { query: "clio" }, createApp({ fetcher: cars }));

    expect(response.body).toEqual({ vehicles: [] });
  });

  it("rejects an invalid query", async () => {
    expect((await post("/api/vehicles", { query: "*" })).status).toBe(400);
  });
});

describe("POST /api/geocode", () => {
  it("returns matching addresses", async () => {
    const response = await post("/api/geocode", { query: "Paris" });

    expect(response.body.addresses).toEqual([{ label: "Paris", latitude: 48.85, longitude: 2.35 }]);
  });

  it("does not let suggestions use up the search quota", async () => {
    const app = createApp();
    for (let i = 0; i < 25; i++) await post("/api/geocode", { query: "Paris" }, app);

    expect((await post("/api/nearby", search, app)).status).toBe(200);
  });

  it("rejects a query starting with punctuation", async () => {
    const response = await post("/api/geocode", { query: "((( test" });

    expect(response.status).toBe(400);
  });

  it("rejects a too short query", async () => {
    const response = await post("/api/geocode", { query: "a" });

    expect(response.status).toBe(400);
  });
});

describe("hardening", () => {
  it("rejects malformed JSON without leaking details", async () => {
    const response = await post("/api/nearby", "{oops");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid request" });
  });

  it("rejects a non-JSON content type", async () => {
    const response = await request(createApp())
      .post("/api/nearby")
      .set("Content-Type", "text/plain")
      .send("hello");

    expect(response.status).toBe(415);
  });

  it("rejects an oversized body", async () => {
    const response = await post("/api/geocode", { query: "x".repeat(5_000) });

    expect(response.status).toBe(413);
  });

  it("sends security headers", async () => {
    const { headers } = await request(createApp()).get("/api/health");

    expect(headers["content-security-policy"]).toContain("default-src 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  it("limits the request rate", async () => {
    const app = createApp({ requestsPerMinute: 2 });
    await request(app).get("/api/health");
    await request(app).get("/api/health");
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(429);
  });

  it("answers unknown routes in JSON", async () => {
    const response = await request(createApp()).get("/nope");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Not found" });
  });
});

describe("request logs", () => {
  it("records method, path and status without personal data", async () => {
    const lines: string[] = [];
    const logger = createLogger({ write: (line: string) => void lines.push(line) });
    const app = createApp({ logger, fetcher: fakeFetch({ routing: false }) as Fetch });

    await request(app)
      .post("/api/nearby?lat=48.8566")
      .set("Authorization", "Bearer secret-token")
      .set("X-Forwarded-For", "203.0.113.7")
      .send(search);

    const output = lines.join("");
    expect(output).toContain('"path":"/api/nearby"');
    expect(output).toContain("routing failed");
    expect(output).not.toMatch(/48\.8566|2\.3522|secret-token|203\.0\.113\.7/);
  });
});
