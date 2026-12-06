// Calls the real public services once, to check they still answer as expected.
import { createBrands } from "../src/services/brands.js";
import { createFuelPrices } from "../src/services/fuel-prices.js";
import { createGeocoding } from "../src/services/geocoding.js";
import { createRouting } from "../src/services/routing.js";
import { createVehicles } from "../src/services/vehicles.js";

const paris = { latitude: 48.8566, longitude: 2.3522 };
const versailles = { latitude: 48.8014, longitude: 2.1301 };
const lyon = { latitude: 45.764, longitude: 4.8357 };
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
    "Horaires",
    async () => {
      const { stations } = await prices([paris], 10, "gazole");
      const automates = stations.filter((s) => s.hours?.automate).length;
      const weekly = stations.filter((s) => s.hours?.week.some((day) => day !== null)).length;
      if (!weekly) throw new Error(`aucun horaire reconnu sur ${stations.length} stations`);
      return `${weekly} semaines et ${automates} automates 24/24 sur ${stations.length} stations`;
    },
  ],
  [
    "Enseignes (OpenStreetMap)",
    async () => {
      let failure = "pas de réponse";
      const brands = await createBrands(fetch, {
        waitMs: 120_000,
        onFailure: (reason) => {
          failure = reason;
        },
      })();
      if (!brands.size) throw new Error(failure);
      const { stations } = await prices([paris], 10, "gazole");
      const named = stations.filter((s) => brands.has(s.id)).length;
      return `${brands.size} enseignes connues, ${named} sur ${stations.length} stations autour de Paris`;
    },
  ],
  [
    "Prix le long d'un trajet",
    async () => `${(await prices([paris, versailles], 5, "gazole")).stations.length} stations`,
  ],
  [
    "Sans autoroute",
    async () => {
      const options = { withPath: true, listHighways: true };
      const usual = await route(paris, lyon, options);
      const avoiding = await route(paris, lyon, { ...options, avoidHighways: true });
      const summary = [usual, avoiding]
        .map(
          (r) =>
            `${Math.round(r.distanceKm)} km, ${Math.round(r.durationMin)} min, ${Math.round(r.highwayKm)} km d'autoroute (${r.highways.join(", ") || "aucune vue"})`,
        )
        .join(" ; sans : ");
      if (!usual.highways.length) throw new Error(`autoroutes non reconnues : ${summary}`);
      if (usual.distanceKm === avoiding.distanceKm) throw new Error(`contrainte ignorée : ${summary}`);
      return `avec : ${summary}`;
    },
  ],
  [
    "Itinéraire",
    async () => {
      const result = await route(paris, versailles, { withPath: true });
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
