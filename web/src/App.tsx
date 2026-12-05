import { useCallback, useEffect, useState } from "react";
import { findAlongRoute, findNearby, type Place, type Station, type Trip } from "./api";
import { InstallButton } from "./components/InstallButton";
import { SearchForm } from "./components/SearchForm";
import { StationList } from "./components/StationList";
import { StationMap } from "./components/StationMap";
import { Verdict } from "./components/Verdict";
import { isVehicle, litersToFill, loadSettings, remainingKm, saveSettings } from "./settings";

const MAX_LOG_LINES = 50;

interface Results {
  stations: Station[];
  origin: Place;
  destination: Place | null;
  trip?: Trip;
  mode: "nearby" | "route";
  liters: number;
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
    const { mode, level, hourlyValue } = settings;
    const liters = litersToFill(vehicle, level);
    const refill = {
      fuel: vehicle.fuel,
      consumption: vehicle.consumption,
      liters,
      hourlyValue,
      rangeKm: Math.max(1, remainingKm(vehicle, level)),
    };

    if (hourlyValue < 0 || hourlyValue > 200) {
      setMessage("La valeur de ton temps doit être entre 0 et 200 € par heure.");
      return;
    }

    setBusy(true);
    setMessage("");
    const start = Date.now();
    try {
      let found: Results;
      if (mode === "route") {
        if (!destination) return;
        const { stations, route } = await findAlongRoute(
          origin,
          destination,
          refill,
          settings.corridorKm,
        );
        found = { stations, trip: route, origin, destination, mode, liters };
      } else {
        const { stations } = await findNearby(origin, refill, settings.radiusKm);
        found = { stations, origin, destination: null, mode, liters };
      }
      log(`Recherche : ${found.stations.length} stations en ${Date.now() - start} ms`);
      if (found.stations.length) {
        setResults(found);
        window.scrollTo(0, 0);
      } else {
        setMessage("Aucune station accessible : élargis la zone de recherche.");
      }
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
        <>
          <Verdict
            stations={results.stations}
            mode={results.mode}
            liters={results.liters}
            destination={results.destination}
          />
          <StationMap
            origin={results.origin}
            destination={results.destination}
            path={results.trip?.path}
            stations={results.stations}
          />
          <StationList
            stations={results.stations}
            mode={results.mode}
            destination={results.destination}
          />
        </>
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
