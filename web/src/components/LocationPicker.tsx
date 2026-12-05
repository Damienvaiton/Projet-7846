import { useState, type FormEvent } from "react";
import { findAddresses, type Address, type Point } from "../api";
import { describeError, locate, type Log } from "../geolocation";

/** Above this accuracy radius, in meters, the user is told to check. */
const IMPRECISE_METERS = 200;

export interface Origin extends Point {
  label: string;
}

interface Props {
  origin: Origin | null;
  onChange: (origin: Origin | null) => void;
  log: Log;
}

export function LocationPicker({ origin, onChange, log }: Props) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [addresses, setAddresses] = useState<Address[]>([]);

  function choose(next: Origin, note = "") {
    onChange(next);
    setAddresses([]);
    setMessage(note);
  }

  async function useMyPosition() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setMessage("Position indisponible ici (HTTPS requis). Saisis une adresse.");
      return;
    }
    setBusy(true);
    onChange(null);
    setMessage("Recherche de ta position…");
    // Informative only: not every browser supports this query.
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => log(`Autorisation de position : ${status.state}`))
      .catch(() => {});

    try {
      const { coords } = await locate(navigator.geolocation, log);
      const accuracy = Math.round(coords.accuracy);
      choose(
        {
          latitude: coords.latitude,
          longitude: coords.longitude,
          label: `Ma position (à ${accuracy} m près)`,
        },
        accuracy > IMPRECISE_METERS
          ? "Position peu précise : saisis plutôt une adresse pour des distances fiables."
          : "",
      );
    } catch (error) {
      setMessage(`${describeError(error)} Tu peux aussi saisir une adresse.`);
    } finally {
      setBusy(false);
    }
  }

  async function searchAddress(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await findAddresses(query.trim());
      setAddresses(result.addresses);
      if (result.addresses.length === 0) setMessage("Aucune adresse trouvée.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Point de départ</h2>
      <button type="button" onClick={useMyPosition} disabled={busy}>
        Utiliser ma position
      </button>
      <form onSubmit={searchAddress}>
        <label>
          ou une adresse
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            minLength={3}
            maxLength={200}
            required
          />
        </label>
        <button disabled={busy}>Chercher</button>
      </form>
      <ul>
        {addresses.map((a) => (
          <li key={`${a.latitude},${a.longitude},${a.label}`}>
            <button type="button" onClick={() => choose(a)}>
              {a.label}
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{message}</p>
      {origin && (
        <p>
          Départ : <strong>{origin.label}</strong>
        </p>
      )}
    </section>
  );
}
