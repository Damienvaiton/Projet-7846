import { useState } from "react";
import { compareRoutes, type Comparison, type Point, type RouteCost } from "../api";
import { formatEuros, formatKm } from "../format";

interface Props {
  origin: Point;
  destination: Point;
  /** Price of the fuel, in EUR per liter. */
  pricePerLiter: number;
  consumption: number;
  hourlyValue: number;
  toll: number;
  onToll: (toll: number) => void;
}

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

const withToll = (cost: RouteCost, toll: number) => {
  const tollCost = (cost.highwayKm * toll) / 100;
  return { ...cost, tollCost, totalCost: cost.fuelCost + tollCost + cost.timeCost };
};

function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  return h ? `${h} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

function verdict(usual: RouteCost, without: RouteCost) {
  const gain = usual.totalCost - without.totalCost;
  const minutes = without.durationMin - usual.durationMin;
  const time = minutes > 0 ? `${hours(minutes)} de plus` : `${hours(-minutes)} de moins`;
  if (Math.abs(gain) < 0.5) return `Coût équivalent sans autoroute, pour ${time}.`;
  return gain > 0
    ? `Sans autoroute, tu gagnes ${formatEuros(gain)} pour ${time}.`
    : `L'autoroute te fait gagner ${formatEuros(-gain)} et ${hours(Math.abs(minutes))}.`;
}

type Row = [label: string, value: (cost: RouteCost) => string];

const rows = (withTime: boolean): Row[] => [
  ["Distance", (c) => formatKm(c.distanceKm)],
  ["Durée", (c) => hours(c.durationMin)],
  ["Autoroute", (c) => formatKm(c.highwayKm)],
  ["Carburant", (c) => `${formatEuros(c.fuelCost)} (${decimal.format(c.liters)} L)`],
  ["Péage", (c) => formatEuros(c.tollCost)],
  ...(withTime ? [["Temps", (c: RouteCost) => formatEuros(c.timeCost)] as Row] : []),
  ["Total", (c) => formatEuros(c.totalCost)],
];

/** The same trip with and without motorways, toll included. */
export function MotorwayComparison({ origin, destination, pricePerLiter, ...rest }: Props) {
  const { consumption, hourlyValue, toll, onToll } = rest;
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function compare() {
    setBusy(true);
    setMessage("");
    try {
      setComparison(
        await compareRoutes(origin, destination, {
          consumption,
          pricePerLiter,
          hourlyValue,
          tollPer100Km: toll,
        }),
      );
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const usual = comparison && withToll(comparison.withMotorways, toll);
  const without = comparison && withToll(comparison.without, toll);

  return (
    <section className="compare" aria-label="Autoroute ou pas">
      <h2>Autoroute ou pas ?</h2>
      <label className="field">
        Péage estimé (€ pour 100 km d'autoroute)
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={30}
          step={0.5}
          value={toll}
          onChange={(e) => onToll(Math.min(30, Math.max(0, Number(e.target.value))))}
        />
      </label>
      <p className="note">
        Environ 9 € pour 100 km pour une voiture, mais très variable : certaines autoroutes sont
        gratuites.
      </p>
      <button type="button" onClick={compare} disabled={busy}>
        {busy ? "Calcul en cours…" : comparison ? "Recalculer" : "Comparer avec et sans autoroute"}
      </button>
      {message && <p className="note">{message}</p>}

      {comparison && usual && without && (
        <>
          <p className="compare-verdict">{verdict(usual, without)}</p>
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Critère</span>
                </th>
                <th scope="col">Avec</th>
                <th scope="col">Sans</th>
              </tr>
            </thead>
            <tbody>
              {rows(hourlyValue > 0).map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value(usual)}</td>
                  <td>{value(without)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {comparison.avoidanceFailed && (
            <p className="highway" role="alert">
              Le calcul « sans autoroute » passe tout de même par{" "}
              {comparison.without.highways.join(", ")} : ce résultat est à prendre avec prudence.
            </p>
          )}
          <p className="note">
            Carburant au prix de la station choisie, consommation ajustée à la vitesse. Le péage est
            une estimation, pas un tarif exact.
          </p>
        </>
      )}
    </section>
  );
}
