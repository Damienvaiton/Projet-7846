import { expect, test as base, type Page } from "@playwright/test";

const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

// Every test fails on a console error, including a Content-Security-Policy violation.
const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://data.geopf.fr/**", (route) =>
      route.fulfill({ contentType: "image/png", body: pixel }),
    );
    await use(page);
    expect(errors).toEqual([]);
  },
});

async function chooseAddress(page: Page, field: string, city: string) {
  await page.getByLabel(field).fill(city);
  await page.getByRole("button", { name: city, exact: true }).click();
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("finds the most profitable station around and reports shortages", async ({ page }) => {
  await page.goto("/");
  await chooseAddress(page, "Départ", "Paris");
  await page.getByRole("button", { name: "Trouver la meilleure station" }).click();

  await expect(page.getByRole("region", { name: "Station conseillée" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 station en rupture de Gazole" })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("plans the stops of a long trip", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Long trajet").click();
  await chooseAddress(page, "Départ", "Paris");
  await chooseAddress(page, "Arrivée", "Lyon");
  await page.getByRole("button", { name: "Préparer mes pleins" }).click();

  await expect(page.getByRole("heading", { name: /arrêts? à prévoir/ })).toBeVisible();
  await expect(page.getByText(/^Mettre /).first()).toBeVisible();
  await expect(page.getByText(/^Arrivée avec environ /)).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("remembers to stay off motorways, up to the directions", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Long trajet").click();
  await page.getByLabel("Sans autoroute").check();
  await page.reload();
  await expect(page.getByLabel("Sans autoroute")).toBeChecked();

  await chooseAddress(page, "Départ", "Paris");
  await chooseAddress(page, "Arrivée", "Lyon");
  await page.getByRole("button", { name: "Préparer mes pleins" }).click();

  await expect(page.getByText("Trajet calculé sans autoroute.")).toBeVisible();
  const trip = page.getByRole("link", { name: /Ouvrir le trajet/ });
  await expect(trip).toHaveAttribute("href", /avoid=highways/);
});

test("fills the vehicle from the catalogue, then from a real measure", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Modifier mes véhicules").click();
  await page.getByLabel("Trouver ma voiture").fill("renault clio");
  await page.getByRole("button", { name: /1.5 Blue dCi/ }).click();
  await expect(page.getByLabel("Conso (L/100 km)")).toHaveValue("4.4");

  await page.getByText("Mesurer ma vraie consommation").click();
  await page.getByLabel("Km parcourus").fill("500");
  await page.getByLabel("Litres mis").fill("30");
  await page.getByRole("button", { name: "Ajouter ce plein" }).click();
  await expect(page.getByLabel("Conso (L/100 km)")).toHaveValue("6");

  // Kept after a reload.
  await page.reload();
  await expect(page.getByLabel("Véhicule")).toContainText("RENAULT CLIO");
});

test("names the stations, skips closed ones and opens the chosen GPS", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Ouvrir les itinéraires avec").selectOption("waze");
  await page.reload();
  await expect(page.getByLabel("Ouvrir les itinéraires avec")).toHaveValue("waze");

  await chooseAddress(page, "Départ", "Paris");
  await page.getByRole("button", { name: "Trouver la meilleure station" }).click();

  const verdict = page.getByRole("region", { name: "Station conseillée" });
  await expect(verdict).toContainText(/Leclerc|TotalEnergies/);
  await expect(verdict).toContainText(/Automate 24\/24|Horaires non communiqués/);
  await expect(verdict.getByRole("link", { name: "Y aller" })).toHaveAttribute(
    "href",
    /^https:\/\/waze\.com\/ul\?ll=/,
  );
  await expect(page.getByText("1 station fermée à ton arrivée est écartée")).toBeVisible();
  await expect(page.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
  await expect(page.getByText("1 rue close")).toHaveCount(0);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("explains the choice and flags an old price", async ({ page }) => {
  await page.goto("/");
  await chooseAddress(page, "Départ", "Paris");
  await page.getByRole("button", { name: "Trouver la meilleure station" }).click();

  await expect(page.getByText(/Prix relevé il y a 5 jours/)).toBeVisible();
  await page.getByText("Pourquoi cette station ?").first().click();
  await expect(page.getByText("Coût réel").first()).toBeVisible();
  await expect(page.getByText(/ajustée à la vitesse/).first()).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("compares the trip with and without motorways", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Sur ma route").click();
  await chooseAddress(page, "Départ", "Paris");
  await chooseAddress(page, "Arrivée", "Lyon");
  await page.getByRole("button", { name: "Trouver la meilleure station" }).click();
  await page.getByRole("button", { name: "Comparer avec et sans autoroute" }).click();

  const table = page.getByRole("table");
  await expect(table.getByRole("row", { name: /^Péage/ })).toBeVisible();
  await expect(page.getByText(/Sans autoroute, tu gagnes|L'autoroute te fait gagner|équivalent/)).toBeVisible();

  // The toll is the estimate of the user: the table follows without a new request.
  const total = await table.getByRole("row", { name: /^Total/ }).textContent();
  await page.getByLabel(/Péage estimé/).fill("0");
  await expect(table.getByRole("row", { name: /^Total/ })).not.toHaveText(total ?? "");
  expect(await noSidewaysScroll(page)).toBe(true);
});
