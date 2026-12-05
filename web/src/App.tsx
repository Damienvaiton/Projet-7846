import { useCallback, useEffect, useMemo, useState } from "react";
import {
  findAlongRoute,
  findNearby,
  findPlan,
  FUELS,
  type OutOfStock,
  type Place,
  type RefuelPlan,
  type Station,
  type Trip,
} from "./api";
import { HighwayNotice } from "./components/HighwayNotice";
import { InstallButton } from "./components/InstallButton";
import { OutOfStockNotice } from "./components/OutOfStockNotice";
import { PlanSteps, PlanSummary } from "./components/PlanResults";
import { SearchForm } from "./components/SearchForm";
import { StationList } from "./components/StationList";
import { StationMap } from "./components/StationMap";
import { Verdict } from "./components/Verdict";
import { emptyPins, stationPins, stopPins } from "./pins";
import {
  isVehicle,
  litersInTank,
  litersToFill,
  loadSettings,
  remainingKm,
  saveSettings,
} from "./settings";

const MAX_LOG_LINES = 50;

type Results = {
  origin: Place;
  outOfStock: OutOfStock[];
  /** Label of the searched fuel. */
  fuel: string;
  avoidHighways: boolean;
} & (
  | { mode: "nearby"; stations: Station[]; destination: null; liters: number }
  | { mode: "route"; stations: Station[]; destination: Place; liters: number; trip: Trip }
  | { mode: "plan"; plan: RefuelPlan; destination: Place; startLiters: number }
);

function ResultsView({ results }: { results: Results }) {
  const { origin, destination, outOfStock, fuel, avoidHighways } = results;
  // Stable between renders, so that the map is not reframed each time.
  const pins = useMemo(() => {
    const main =
      results.mode !== "plan"
        ? stationPins(results.stations)
        : results.plan.feasible
          ? stopPins(results.plan.stops)
          : [];
    return [...main, ...emptyPins(results.outOfStock, results.fuel)];
  }, [results]);
  const trip =
    results.mode === "plan" ? results.plan.route : results.mode === "route" ? results.trip : null;
  const notice = (
    <>
      {avoidHighways && trip && <HighwayNotice highways={trip.highways} />}
      <OutOfStockNotice stations={outOfStock} fuel={fuel} alongRoute={results.mode !== "nearby"} />
    </>
  );
  const map = (
    <StationMap origin={origin} destination={destination} path={trip?.path} pins={pins} />
  );

  if (results.mode === "plan") {
    const props = {
      plan: results.plan,
      destination: results.destination,
      startLiters: results.startLiters,
      avoidHighways,
    };
    return (
      <>
        <PlanSummary {...props} />
        {notice}
        {map}
        <PlanSteps {...props} />
      </>
    );
  }

  const { stations, mode, liters } = results;
  return (
    <>
      {stations.length > 0 && (
        <Verdict
          stations={stations}
          mode={mode}
          liters={liters}
          destination={destination}
          avoidHighways={avoidHighways}
        />
      )}
      {notice}
      {map}
      <StationList
        stations={stations}
        mode={mode}
        destination={destination}
        avoidHighways={avoidHighways}
      />
    </>
  );
}

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => saveSettings(settings), [settings]);

  // Shown on screen because a phone has no easy access to the console.
  const log = useCallback((text: string) => {
    const line = `${new Date().toLocaleTimeString("fr-FR")} ${text}`;
    console.info(line);
    setLogs((lines) => [...lines, line].slice(-MAX_LOG_LINES));
  }, []);

  async function search() {
    const vehicle = settings.vehicles.find((v) => v.id === settings.vehicleId);
    if (!vehicle || !origin) return;
    if (!isVehicle(vehicle)) {
      setMessage("Complète ton véhicule : consommation (1 à 50) et réservoir (3 à 200 L).");
      return;
    }
    const { mode, hourlyValue, radiusKm, corridorKm, avoidHighways } = settings;
    if (hourlyValue < 0 || hourlyValue > 200) {
      setMessage("La valeur de ton temps doit être entre 0 et 200 € par heure.");
      return;
    }
    if (mode !== "nearby" && !destination) return;

    const level = mode === "plan" ? settings.level : Math.min(settings.level, 7);
    const liters = litersToFill(vehicle, level);
    const refill = {
      fuel: vehicle.fuel,
      consumption: vehicle.consumption,
      liters,
      hourlyValue,
      rangeKm: Math.max(1, remainingKm(vehicle, level)),
      avoidHighways,
    };
    const common = { origin, fuel: FUELS[vehicle.fuel], avoidHighways };

    setBusy(true);
    setMessage("");
    const start = Date.now();
    try {
      let found: Results;
      if (mode === "plan") {
        const startLiters = litersInTank(vehicle, level);
        const { fuel, consumption, tank } = vehicle;
        const plan = await findPlan(
          origin,
          destination!,
          { fuel, consumption, tank, startLiters, hourlyValue, avoidHighways },
          corridorKm,
        );
        const { outOfStock } = plan;
        found = { ...common, mode, plan, outOfStock, destination: destination!, startLiters };
        log(`Plan de pleins en ${Date.now() - start} ms`);
      } else {
        if (mode === "route") {
          const { stations, outOfStock, route } = await findAlongRoute(
            origin,
            destination!,
            refill,
            corridorKm,
          );
          const to = destination!;
          found = { ...common, mode, stations, outOfStock, trip: route, destination: to, liters };
        } else {
          const { stations, outOfStock } = await findNearby(origin, refill, radiusKm);
          found = { ...common, mode, stations, outOfStock, destination: null, liters };
        }
        log(`Recherche : ${found.stations.length} stations en ${Date.now() - start} ms`);
        // Shortages alone are still worth showing.
        if (!found.stations.length && !found.outOfStock.length) {
          setMessage("Aucune station accessible : élargis la zone de recherche.");
          return;
        }
      }
      setResults(found);
      window.scrollTo(0, 0);
    } catch (error) {
      setMessage((error as Error).message);
      log(`Recherche échouée : ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <header>
        <h1>Plein rentable</h1>
        {results ? (
          <button type="button" className="link" onClick={() => setResults(null)}>
            Modifier la recherche
          </button>
        ) : (
          <InstallButton />
        )}
      </header>

      {results ? (
        <ResultsView results={results} />
      ) : (
        <SearchForm
          settings={settings}
          onSettings={setSettings}
          origin={origin}
          onOrigin={setOrigin}
          destination={destination}
          onDestination={setDestination}
          busy={busy}
          onSubmit={search}
          log={log}
        />
      )}

      <p className="note" role="status">
        {message}
      </p>
      <details className="journal">
        <summary>Journal</summary>
        <pre>{logs.join("\n")}</pre>
      </details>
    </main>
  );
}
