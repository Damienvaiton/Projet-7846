import type { FormEvent } from "react";
import type { Place } from "../api";
import type { Log } from "../geolocation";
import { GPS_APPS, type Gps } from "../results";
import type { Settings } from "../settings";
import { PlaceField } from "./PlaceField";
import { TankGauge } from "./TankGauge";
import { VehiclePanel } from "./VehiclePanel";

interface Props {
  settings: Settings;
  onSettings: (settings: Settings) => void;
  origin: Place | null;
  onOrigin: (place: Place | null) => void;
  destination: Place | null;
  onDestination: (place: Place | null) => void;
  busy: boolean;
  onSubmit: () => void;
  log: Log;
}

const modes = { nearby: "Autour de moi", route: "Sur ma route", plan: "Long trajet" } as const;

export function SearchForm(props: Props) {
  const { settings, onSettings, origin, destination } = props;
  // Both trip modes need a destination and a distance to the route.
  const route = settings.mode !== "nearby";
  const plan = settings.mode === "plan";
  const vehicle = settings.vehicles.find((v) => v.id === settings.vehicleId) ?? settings.vehicles[0]!;
  const ready = origin && (!route || destination) && !props.busy;

  function submit(event: FormEvent) {
    event.preventDefault();
    props.onSubmit();
  }

  return (
    <form onSubmit={submit} noValidate>
      <fieldset className="segmented">
        <legend>Type de recherche</legend>
        {Object.entries(modes).map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="mode"
              checked={settings.mode === value}
              onChange={() => onSettings({ ...settings, mode: value as Settings["mode"] })}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      <section className="panel">
        <PlaceField label="Départ" place={origin} onChange={props.onOrigin} withPosition log={props.log} />
        {route && (
          <PlaceField
            label="Arrivée"
            place={destination}
            onChange={props.onDestination}
            log={props.log}
          />
        )}
        <div className="field">
          <label htmlFor="reach">
            {route
              ? `Écart maximal du trajet : ${settings.corridorKm} km`
              : `Rayon de recherche : ${settings.radiusKm} km`}
          </label>
          <input
            id="reach"
            type="range"
            min={1}
            max={route ? 10 : 30}
            value={route ? settings.corridorKm : settings.radiusKm}
            onChange={(e) =>
              onSettings({
                ...settings,
                [route ? "corridorKm" : "radiusKm"]: Number(e.target.value),
              })
            }
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.avoidHighways}
            onChange={(e) => onSettings({ ...settings, avoidHighways: e.target.checked })}
          />
          Sans autoroute
        </label>
        <label className="field">
          Ouvrir les itinéraires avec
          <select
            value={settings.gps}
            onChange={(e) => onSettings({ ...settings, gps: e.target.value as Gps })}
          >
            {Object.entries(GPS_APPS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="panel">
        <VehiclePanel settings={settings} onChange={onSettings} />
        <TankGauge
          vehicle={vehicle}
          level={plan ? settings.level : Math.min(settings.level, 7)}
          forTrip={plan}
          onChange={(level) => onSettings({ ...settings, level })}
        />
        <label className="field">
          Valeur de ton temps (€ par heure)
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={200}
            value={settings.hourlyValue || ""}
            placeholder="0 : le temps ne compte pas"
            onChange={(e) => onSettings({ ...settings, hourlyValue: Number(e.target.value) })}
          />
        </label>
      </section>

      <button type="submit" className="primary" disabled={!ready}>
        {props.busy
          ? "Comparaison en cours…"
          : plan
            ? "Préparer mes pleins"
            : "Trouver la meilleure station"}
      </button>
    </form>
  );
}
