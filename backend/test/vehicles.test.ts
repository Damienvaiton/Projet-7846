import { describe, expect, it, vi } from "vitest";
import type { Fetch } from "../src/services/http.js";
import { createVehicles, fuelOf } from "../src/services/vehicles.js";

const line = (energy: string, low: string, high: string, version = "1.5 dCi") => ({
  Marque: "RENAULT",
  "Libellé_modèle": "CLIO",
  Description_Commerciale: version,
  Energie: energy,
  Conso_vitesse_mixte_Min: low,
  Conso_vitesse_mixte_Max: high,
});

const answering = (results: object[]) =>
  vi.fn(async (_url: URL) => Response.json({ results })) as unknown as Fetch & {
    mock: { calls: [URL][] };
  };

describe("fuelOf", () => {
  it.each([
    ["ESSENCE", "e10"],
    ["GAZOLE", "gazole"],
    ["ELEC+GAZOLE HNR", "gazole"],
    ["ELEC+ESSENC HR", "e10"],
    ["ESS+G.P.L.", "gplc"],
    ["SUPERETHANOL", "e85"],
    ["ELECTRIC", undefined],
    ["GAZ NAT.VEH", undefined],
    ["HYDROGENE", undefined],
  ])("reads %s", (label, fuel) => {
    expect(fuelOf(label)).toBe(fuel);
  });
});

describe("createVehicles", () => {
  it("averages the official figures and flags plug-in hybrids", async () => {
    const search = createVehicles(
      answering([line("GAZOLE", "4,2", "4.6"), line("ELEC+ESSENC HR", "1.2", "1.4", "E-Tech")]),
    );

    expect(await search("clio")).toEqual([
      {
        brand: "RENAULT",
        model: "CLIO",
        version: "1.5 dCi",
        fuel: "gazole",
        consumption: 4.4,
        pluginHybrid: false,
      },
      expect.objectContaining({ fuel: "e10", consumption: 1.3, pluginHybrid: true }),
    ]);
  });

  it("drops duplicates and cars without a usable figure", async () => {
    const search = createVehicles(
      answering([line("GAZOLE", "4", "4"), line("GAZOLE", "4", "4"), line("ELECTRIC", "", "")]),
    );

    expect(await search("clio")).toHaveLength(1);
  });

  it("does not let search operators through", async () => {
    const fetcher = answering([]);
    await createVehicles(fetcher)('clio" OR *:* -(x)|~1.5');

    expect(fetcher.mock.calls[0]![0].searchParams.get("q")).toBe("clio or x 1.5");
  });

  it("names the columns received when the format changed", async () => {
    const search = createVehicles(answering([{ brand: "x" }]));

    await expect(search("clio")).rejects.toThrow("unexpected columns (brand)");
  });
});
