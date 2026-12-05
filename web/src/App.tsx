import { useCallback, useState, type FormEvent } from "react";
import { findNearby, FUELS, type Fuel, type Station } from "./api";
import { InstallButton } from "./components/InstallButton";
import { LocationPicker, type Origin } from "./components/LocationPicker";
import { StationList } from "./components/StationList";
import { StationMap } from "./components/StationMap";
import { loadSettings, saveSettings } from "./settings";

const MAX_LOG_LINES = 50;

const numberFields = [
  { name: "consumption", label: "Consommation (L/100 km)", min: 1, max: 50, step: 0.1 },
  { name: "liters", label: "Litres à mettre", min: 1, max: 200, step: 1 },
  { name: "radiusKm", label: "Rayon de recherche (km)", min: 1, max: 30, step: 1 },
] as const;

export function App() {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [settings, setSettings] = useState(loadSettings);
  const [stations, setStations] = useState<Station[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  // Shown on screen because a phone has no easy access to the console.
  const log = useCallback((text: string) => {
    const line = `${new Date().toLocaleTimeString("fr-FR")} ${text}`;
    console.info(line);
    setLogs((lines) => [...lines, line].slice(-MAX_LOG_LINES));
  }, []);

  function changeOrigin(next: Origin | null) {
    setOrigin(next);
    setStations([]);
    setMessage("");
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!origin) return;
    saveSettings(settings);
    setBusy(true);
    setStations([]);
    setMessage("Comparaison en cours…");
    const start = Date.now();
    try {
      const result = await findNearby(origin, settings);
      setStations(result.stations);
      setMessage(result.stations.length ? "" : "Aucune station trouvée : élargis le rayon.");
      log(`Recherche : ${result.stations.length} stations en ${Date.now() - start} ms`);
    } catch (error) {
      setMessage((error as Error).message);
      log(`Recherche échouée : ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Plein rentable</h1>
      <InstallButton />
      <LocationPicker origin={origin} onChange={changeOrigin} log={log} />

      <form onSubmit={search}>
        <h2>Ton plein</h2>
        <label>
          Carburant
          <select
            value={settings.fuel}
            onChange={(e) => setSettings({ ...settings, fuel: e.target.value as Fuel })}
          >
            {Object.entries(FUELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {numberFields.map(({ name, label, ...limits }) => (
          <label key={name}>
            {label}
            <input
              type="number"
              inputMode="decimal"
              required
              {...limits}
              value={settings[name] || ""}
              onChange={(e) => setSettings({ ...settings, [name]: Number(e.target.value) })}
            />
          </label>
        ))}
        <button disabled={!origin || busy}>Comparer les stations</button>
      </form>

      <p role="status">{message}</p>
      {origin && <StationMap origin={origin} stations={stations} />}
      <StationList stations={stations} />

      <details>
        <summary>Journal</summary>
        <pre>{logs.join("\n")}</pre>
      </details>
    </main>
  );
}
