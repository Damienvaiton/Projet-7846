import { useCallback, useEffect, useState } from "react";
import { describeError, locate } from "./geolocation";

const MAX_LOG_LINES = 50;

export function App() {
  const [api, setApi] = useState("vérification…");
  const [location, setLocation] = useState("");
  const [searching, setSearching] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  // Shown on screen because a phone has no easy access to the console.
  const log = useCallback((message: string) => {
    const line = `${new Date().toLocaleTimeString("fr-FR")} ${message}`;
    console.info(line);
    setLogs((lines) => [...lines, line].slice(-MAX_LOG_LINES));
  }, []);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => {
        setApi(r.ok ? "connectée" : "en erreur");
        log(`API : statut HTTP ${r.status}`);
      })
      .catch(() => {
        setApi("injoignable");
        log("API : injoignable");
      });
  }, [log]);

  async function testLocation() {
    if (!window.isSecureContext) {
      setLocation("La position demande le HTTPS (voir le README).");
      log("Contexte non sécurisé : géolocalisation impossible");
      return;
    }
    if (!navigator.geolocation) {
      setLocation("Ce navigateur ne gère pas la géolocalisation.");
      return;
    }

    setSearching(true);
    setLocation("Recherche…");
    // Informative only: not every browser supports this query.
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => log(`Autorisation de position : ${status.state}`))
      .catch(() => {});

    try {
      const { coords } = await locate(navigator.geolocation, log);
      setLocation(`${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`);
    } catch (error) {
      setLocation(describeError(error));
    } finally {
      setSearching(false);
    }
  }

  return (
    <main>
      <h1>Plein rentable</h1>
      <p>API : {api}</p>
      <button onClick={testLocation} disabled={searching}>
        Tester ma position
      </button>
      <p role="status">{location}</p>
      <details>
        <summary>Journal</summary>
        <pre>{logs.join("\n")}</pre>
      </details>
    </main>
  );
}
