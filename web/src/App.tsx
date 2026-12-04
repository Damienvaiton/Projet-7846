import { useEffect, useState } from "react";

export function App() {
  const [api, setApi] = useState("vérification…");
  const [location, setLocation] = useState("");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => setApi(r.ok ? "connectée" : "en erreur"))
      .catch(() => setApi("injoignable"));
  }, []);

  function locate() {
    if (!window.isSecureContext) {
      setLocation("La position demande le HTTPS (voir le README).");
      return;
    }
    setLocation("Recherche…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setLocation(`${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`),
      (error) => setLocation(`Position indisponible : ${error.message}`),
      { timeout: 10_000 },
    );
  }

  return (
    <main>
      <h1>Plein rentable</h1>
      <p>API : {api}</p>
      <button onClick={locate}>Tester ma position</button>
      <p>{location}</p>
    </main>
  );
}
