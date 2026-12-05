// Calls the real public services once, to check they still answer as expected.
import { createFuelPrices } from "../src/services/fuel-prices.js";
import { createGeocoding } from "../src/services/geocoding.js";
import { createRouting } from "../src/services/routing.js";

const paris = { latitude: 48.8566, longitude: 2.3522 };

const checks: [string, () => Promise<string>][] = [
  ["Prix", async () => `${(await createFuelPrices(fetch)(paris, 10, "gazole")).length} stations`],
  [
    "Itinéraire",
    async () => `${await createRouting(fetch)(paris, { latitude: 48.87, longitude: 2.33 })} km`,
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
