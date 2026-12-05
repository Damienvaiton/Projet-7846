import { useEffect, useId, useState } from "react";
import { findAddresses, type Place } from "../api";
import { describeError, locate, type Log } from "../geolocation";

/** Above this accuracy radius, in meters, the user is told to check. */
const IMPRECISE_METERS = 200;
/** Pause in typing before suggestions are asked, in ms. */
const TYPING_PAUSE_MS = 350;
/** The geocoding service wants 3 characters or more, starting with a letter or digit. */
const searchable = (text: string) => text.length >= 3 && /^[\p{L}\p{N}]/u.test(text);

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

  useEffect(() => {
    const text = query.trim();
    setSuggestions([]);
    if (!searchable(text)) return;

    // Typing again cancels both the wait and the request in flight.
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { addresses } = await findAddresses(text, controller.signal);
        if (controller.signal.aborted) return;
        setSuggestions(addresses);
        setMessage(addresses.length ? "" : "Aucune adresse trouvée.");
      } catch (error) {
        if (!controller.signal.aborted) setMessage((error as Error).message);
      }
    }, TYPING_PAUSE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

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
          <input
            id={id}
            value={query}
            maxLength={200}
            placeholder="Adresse ou ville"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => {
              setQuery(e.target.value);
              setMessage("");
            }}
            // Enter must not start the station search.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          />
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
