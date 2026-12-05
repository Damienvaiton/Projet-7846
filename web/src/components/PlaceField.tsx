import { useId, useState } from "react";
import { findAddresses, type Place } from "../api";
import { describeError, locate, type Log } from "../geolocation";

/** Above this accuracy radius, in meters, the user is told to check. */
const IMPRECISE_METERS = 200;

interface Props {
  label: string;
  place: Place | null;
  onChange: (place: Place | null) => void;
  /** Offers the device position as a shortcut. */
  withPosition?: boolean;
  log: Log;
}

export function PlaceField({ label, place, onChange, withPosition, log }: Props) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function choose(next: Place, note = "") {
    onChange(next);
    setQuery("");
    setSuggestions([]);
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
        { latitude: coords.latitude, longitude: coords.longitude, label: "Ma position" },
        accuracy > IMPRECISE_METERS
          ? `Position à ${accuracy} m près : saisis une adresse pour des distances fiables.`
          : "",
      );
    } catch (error) {
      setMessage(`${describeError(error)} Tu peux aussi saisir une adresse.`);
    } finally {
      setBusy(false);
    }
  }

  async function search() {
    if (query.trim().length < 3) {
      setMessage("Saisis au moins 3 caractères.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { addresses } = await findAddresses(query.trim());
      setSuggestions(addresses);
      if (!addresses.length) setMessage("Aucune adresse trouvée.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {place ? (
        <div className="chosen">
          <span>{place.label}</span>
          <button type="button" className="link" onClick={() => onChange(null)}>
            Changer
          </button>
        </div>
      ) : (
        <>
          <div className="joined">
            <input
              id={id}
              value={query}
              maxLength={200}
              placeholder="Adresse ou ville"
              autoComplete="off"
              enterKeyHint="search"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void search();
              }}
            />
            <button type="button" onClick={search} disabled={busy}>
              Chercher
            </button>
          </div>
          {withPosition && (
            <button type="button" className="link" onClick={useMyPosition} disabled={busy}>
              Utiliser ma position
            </button>
          )}
        </>
      )}
      {suggestions.length > 0 && !place && (
        <ul className="suggestions">
          {suggestions.map((s) => (
            <li key={`${s.latitude},${s.longitude},${s.label}`}>
              <button type="button" onClick={() => choose(s)}>
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="note" role="status">
        {message}
      </p>
    </div>
  );
}
