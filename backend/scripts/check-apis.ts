// Calls the real public services once, to check they still answer as expected.
import { createFuelPrices } from "../src/services/fuel-prices.js";
import { createGeocoding } from "../src/services/geocoding.js";
import { createRouting } from "../src/services/routing.js";
import { createVehicles } from "../src/services/vehicles.js";

const paris = { latitude: 48.8566, longitude: 2.3522 };
const versailles = { latitude: 48.8014, longitude: 2.1301 };
const prices = createFuelPrices(fetch);
const route = createRouting(fetch);

const checks: [string, () => Promise<string>][] = [
  [
    "Prix",
    async () => {
      const { stations, shortages } = await prices([paris], 10, "gazole");
      if (!stations.length) throw new Error("aucune station");
      return `${stations.length} stations, ${shortages.length} en rupture de gazole`;
    },
  ],
  [
    "Champs de rupture",
    async () => {
      const response = await fetch(
        "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/" +
          "prix-des-carburants-en-france-flux-instantane-v2/records?limit=1",
      );
      const body = (await response.json()) as { results?: Record<string, unknown>[] };
      const fields = Object.keys(body.results?.[0] ?? {});
      const expected = ["gazole_rupture_type", "gazole_rupture_debut", "carburants_rupture_temporaire"];
      const missing = expected.filter((name) => !fields.includes(name));
      if (missing.length) throw new Error(`absents : ${missing.join(", ")} ; reçus : ${fields.join(", ")}`);
      return "présents";
    },
  ],
  [
    "Prix le long d'un trajet",
    async () => `${(await prices([paris, versailles], 5, "gazole")).stations.length} stations`,
  ],
  [
    "Itinéraire",
    async () => {
      const result = await route(paris, versailles, true);
      return `${result.distanceKm} km, ${Math.round(result.durationMin)} min, ${result.path.length} points`;
    },
  ],
  ["Adresses", async () => `${(await createGeocoding(fetch)("10 rue de Rivoli Paris")).length} résultats`],
  [
    "Voitures (ADEME)",
    async () => {
      const [car, ...others] = await createVehicles(fetch)("renault clio");
      if (!car) throw new Error("aucun modèle reconnu");
      return `${others.length + 1} modèles, ex. ${car.version} : ${car.fuel}, ${car.consumption} L/100`;
    },
  ],
];

for (const [name, check] of checks) {
  try {
    console.log(`OK    ${name} : ${await check()}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`ÉCHEC ${name} : ${error instanceof Error ? error.message : error}`);
  }
}
