// Calls the real public services once, to check they still answer as expected.
import { createFuelPrices } from "../src/services/fuel-prices.js";
import { createGeocoding } from "../src/services/geocoding.js";
import { createRouting } from "../src/services/routing.js";

const paris = { latitude: 48.8566, longitude: 2.3522 };
const versailles = { latitude: 48.8014, longitude: 2.1301 };
const prices = createFuelPrices(fetch);
const route = createRouting(fetch);

const checks: [string, () => Promise<string>][] = [
  ["Prix", async () => `${(await prices([paris], 10, "gazole")).length} stations`],
  [
    "Prix le long d'un trajet",
    async () => `${(await prices([paris, versailles], 5, "gazole")).length} stations`,
  ],
  [
    "Itinéraire",
    async () => {
      const result = await route(paris, versailles, true);
      return `${result.distanceKm} km, ${Math.round(result.durationMin)} min, ${result.path.length} points`;
    },
  ],
  ["Adresses", async () => `${(await createGeocoding(fetch)("10 rue de Rivoli Paris")).length} résultats`],
];

for (const [name, check] of checks) {
  try {
    console.log(`OK    ${name} : ${await check()}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`ÉCHEC ${name} : ${error instanceof Error ? error.message : error}`);
  }
}
