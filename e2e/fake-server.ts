// The real API with fake public services: browser tests never leave the machine.
import { createApp } from "../backend/src/app.js";
import { createLogger } from "../backend/src/logger.js";
import { haversineKm } from "../backend/src/services/geo.js";
import type { Fetch } from "../backend/src/services/http.js";

const paris = { latitude: 48.8566, longitude: 2.3522 };
const lyon = { latitude: 45.764, longitude: 4.8357 };
const now = new Date().toISOString();

/** Stations spread from Paris to Lyon; the first one is next to Paris. */
const records = Array.from({ length: 20 }, (_, i) => {
  const ratio = i / 20 + 0.005;
  return {
    id: i + 1,
    adresse: `${i + 1} route nationale`,
    cp: "58000",
    ville: `Ville ${i + 1}`,
    geom: {
      lat: paris.latitude + (lyon.latitude - paris.latitude) * ratio,
      lon: paris.longitude + (lyon.longitude - paris.longitude) * ratio + 0.01,
    },
    // One card pump out of two; the others publish nothing, whatever the time.
    horaires: JSON.stringify({ "@automate-24-24": i % 2 ? "" : "1" }),
    gazole_prix: 1.6 + ((i * 7) % 11) / 40,
    gazole_maj: now,
  };
});

const everyDayClosed = Array.from({ length: 7 }, (_, i) => ({ "@id": `${i + 1}`, "@ferme": "1" }));

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

/** Close to Paris, but its price is five days old. */
const stale = {
  id: 97,
  adresse: "1 rue ancienne",
  cp: "75000",
  ville: "Paris",
  geom: { lat: paris.latitude + 0.01, lon: paris.longitude },
  horaires: JSON.stringify({ "@automate-24-24": "1" }),
  gazole_prix: 1.62,
  gazole_maj: daysAgo(5),
};

/** Next to Paris and closed all week. */
const closed = {
  id: 98,
  adresse: "1 rue close",
  cp: "75000",
  ville: "Paris",
  geom: { lat: paris.latitude + 0.02, lon: paris.longitude },
  horaires: JSON.stringify({ jour: everyDayClosed }),
  gazole_prix: 1.1,
  gazole_maj: now,
};

/** Brands of the first stations. */
const brands = records.slice(0, 12).map((s, i) => ({
  tags: { "ref:FR:prix-carburants": `${s.id}`, brand: i % 2 ? "Leclerc" : "TotalEnergies" },
}));

/** Next to Paris and temporarily out of diesel. */
const empty = {
  id: 99,
  adresse: "1 rue vide",
  cp: "75000",
  ville: "Paris",
  geom: { lat: paris.latitude - 0.02, lon: paris.longitude },
  gazole_rupture_type: "temporaire",
  gazole_rupture_debut: now,
};

const point = (text: string) => {
  const [longitude, latitude] = text.split(",").map(Number);
  return { latitude: latitude ?? 0, longitude: longitude ?? 0 };
};

function itinerary(url: URL) {
  const from = point(url.searchParams.get("start") ?? "");
  const to = point(url.searchParams.get("end") ?? "");
  // Banning motorways makes the trip longer and slower.
  const banned = url.searchParams.has("constraints");
  const distance = haversineKm(from, to) * (banned ? 1.3 : 1.18);
  const steps = [{ distance: banned ? 0 : distance * 0.8, attributes: { name: { cpx_numero: "A6" } } }];
  const portions = url.searchParams.get("getSteps") === "true" ? [{ steps }] : undefined;
  const coordinates = Array.from({ length: 500 }, (_, i) => [
    from.longitude + ((to.longitude - from.longitude) * i) / 499,
    from.latitude + ((to.latitude - from.latitude) * i) / 499,
  ]);
  return { distance, duration: distance * (banned ? 1 : 0.6), geometry: { coordinates }, portions };
}

function address(url: URL) {
  const isLyon = url.searchParams.get("q")?.toLowerCase().includes("lyon");
  const { latitude, longitude } = isLyon ? lyon : paris;
  const label = isLyon ? "Lyon" : "Paris";
  return { features: [{ geometry: { coordinates: [longitude, latitude] }, properties: { label } }] };
}

const car = {
  Marque: "RENAULT",
  Libelle_modele: "CLIO",
  Description_Commerciale: "1.5 Blue dCi 100",
  Energie: "GAZOLE",
  Conso_vitesse_mixte_Min: 4.2,
  Conso_vitesse_mixte_Max: 4.6,
};

const fakeFetch: Fetch = async (input) => {
  const url = new URL(String(input));
  if (url.pathname.endsWith("/records")) {
    const results = [...records, empty, closed, stale];
    return Response.json({ total_count: results.length, results });
  }
  if (url.pathname.endsWith("/interpreter")) return Response.json({ elements: brands });
  if (url.pathname.endsWith("/lines")) return Response.json({ results: [car] });
  if (url.pathname.endsWith("/itineraire")) return Response.json(itinerary(url));
  return Response.json(address(url));
};

createApp({
  fetcher: fakeFetch,
  routingSpacingMs: 0,
  logger: createLogger({ write: () => {} }),
}).listen(3000, "127.0.0.1");
