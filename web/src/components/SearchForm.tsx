import type { FormEvent } from "react";
import type { Place } from "../api";
import type { Log } from "../geolocation";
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

const modes = { nearby: "Autour de moi", route: "Sur mon trajet" } as const;

export function SearchForm(props: Props) {
  const { settings, onSettings, origin, destination } = props;
  const route = settings.mode === "route";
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
      </section>

      <section className="panel">
        <VehiclePanel settings={settings} onChange={onSettings} />
        <TankGauge
          vehicle={vehicle}
          level={settings.level}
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

      <button className="primary" disabled={!ready}>
        {props.busy ? "Comparaison en cours…" : "Trouver la meilleure station"}
      </button>
    </form>
  );
}
