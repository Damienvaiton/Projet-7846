import { FUELS, type Fuel } from "../api";
import { defaultVehicle, measuredConsumption, type Settings, type Vehicle } from "../settings";
import { CarSearch } from "./CarSearch";
import { ConsumptionTracker } from "./ConsumptionTracker";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
}

const MAX_VEHICLES = 6;

export function VehiclePanel({ settings, onChange }: Props) {
  const { vehicles, vehicleId } = settings;
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0]!;

  const update = (patch: Partial<Vehicle>) =>
    onChange({
      ...settings,
      vehicles: vehicles.map((v) => (v.id === vehicle.id ? { ...v, ...patch } : v)),
    });

  function add() {
    const id = crypto.randomUUID();
    const next = { ...defaultVehicle, id, name: `Véhicule ${vehicles.length + 1}` };
    onChange({ ...settings, vehicles: [...vehicles, next], vehicleId: id });
  }

  function remove() {
    const rest = vehicles.filter((v) => v.id !== vehicle.id);
    onChange({ ...settings, vehicles: rest, vehicleId: rest[0]!.id });
  }

  return (
    <div className="field">
      <label htmlFor="vehicle">Véhicule</label>
      <select
        id="vehicle"
        value={vehicle.id}
        onChange={(e) => onChange({ ...settings, vehicleId: e.target.value })}
      >
        {vehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name} ({FUELS[v.fuel]})
          </option>
        ))}
      </select>

      <details>
        <summary>Modifier mes véhicules</summary>
        <CarSearch
          key={vehicle.id}
          onChoose={(car) =>
            // Another car: the old measures no longer apply.
            update({
              name: `${car.brand} ${car.model}`.slice(0, 30),
              fuel: car.fuel,
              consumption: car.consumption,
              fillUps: [],
            })
          }
        />
        <label>
          Nom
          <input value={vehicle.name} maxLength={30} onChange={(e) => update({ name: e.target.value })} />
        </label>
        <label>
          Carburant
          <select value={vehicle.fuel} onChange={(e) => update({ fuel: e.target.value as Fuel })}>
            {Object.entries(FUELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="pair">
          <label>
            Conso (L/100 km)
            <input
              type="number"
              inputMode="decimal"
              min={1}
              max={50}
              step={0.1}
              required
              value={vehicle.consumption || ""}
              onChange={(e) => update({ consumption: Number(e.target.value) })}
            />
          </label>
          <label>
            Réservoir (L)
            <input
              type="number"
              inputMode="numeric"
              min={3}
              max={200}
              required
              value={vehicle.tank || ""}
              onChange={(e) => update({ tank: Number(e.target.value) })}
            />
          </label>
        </div>
        {measuredConsumption(vehicle.fillUps) === vehicle.consumption && (
          <p className="note">Consommation réelle, mesurée sur tes pleins.</p>
        )}
        <ConsumptionTracker key={`fill-${vehicle.id}`} vehicle={vehicle} onChange={update} />
        <div className="actions">
          {vehicles.length < MAX_VEHICLES && (
            <button type="button" className="link" onClick={add}>
              Ajouter un véhicule
            </button>
          )}
          {vehicles.length > 1 && (
            <button type="button" className="link danger" onClick={remove}>
              Supprimer « {vehicle.name} »
            </button>
          )}
        </div>
      </details>
    </div>
  );
}
