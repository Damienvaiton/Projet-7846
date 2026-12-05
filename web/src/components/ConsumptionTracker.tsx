import { useState, type KeyboardEvent } from "react";
import { addFillUp, isFillUp, type Vehicle } from "../settings";

interface Props {
  vehicle: Vehicle;
  onChange: (patch: Partial<Vehicle>) => void;
}

/** Measures the real consumption from one full tank to the next. */
export function ConsumptionTracker({ vehicle, onChange }: Props) {
  const [km, setKm] = useState("");
  const [liters, setLiters] = useState("");
  const [message, setMessage] = useState("");
  const count = vehicle.fillUps.length;

  function add() {
    const fillUp = { km: Number(km), liters: Number(liters) };
    if (!isFillUp(fillUp)) {
      setMessage("Valeurs improbables : vérifie les kilomètres et les litres.");
      return;
    }
    onChange(addFillUp(vehicle, fillUp));
    setKm("");
    setLiters("");
    setMessage("Consommation mise à jour.");
  }

  // Enter adds the measure instead of starting a station search.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add();
  };

  return (
    <details>
      <summary>
        {count
          ? `Consommation mesurée sur ${count === 1 ? "1 plein" : `${count} pleins`}`
          : "Mesurer ma vraie consommation"}
      </summary>
      <p className="note">
        Pars d'un réservoir plein. Au plein suivant, remplis à ras bord, puis note les kilomètres
        parcourus et les litres mis.
      </p>
      <div className="pair">
        <label>
          Km parcourus
          <input
            type="number"
            inputMode="decimal"
            value={km}
            onChange={(e) => setKm(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </label>
        <label>
          Litres mis
          <input
            type="number"
            inputMode="decimal"
            value={liters}
            onChange={(e) => setLiters(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </label>
      </div>
      <div className="actions">
        <button type="button" onClick={add}>
          Ajouter ce plein
        </button>
        {count > 0 && (
          <button type="button" className="link danger" onClick={() => onChange({ fillUps: [] })}>
            Effacer les mesures
          </button>
        )}
      </div>
      <p className="note" role="status">
        {message}
      </p>
    </details>
  );
}
