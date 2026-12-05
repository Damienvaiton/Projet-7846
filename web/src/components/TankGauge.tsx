import { litersToFill, remainingKm, type Vehicle } from "../settings";

const names = ["", "1/8", "1/4", "3/8", "la moitié", "5/8", "3/4", "7/8"];

interface Props {
  vehicle: Vehicle;
  level: number;
  onChange: (level: number) => void;
}

export function TankGauge({ vehicle, level, onChange }: Props) {
  return (
    <div className="field">
      <label htmlFor="level">Niveau du réservoir</label>
      <div className="gauge" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className={i < level ? (level <= 1 ? "low" : "full") : ""} />
        ))}
      </div>
      <input
        id="level"
        type="range"
        min={1}
        max={7}
        value={level}
        aria-valuetext={names[level]}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <p className="note">
        {litersToFill(vehicle, level)} L à mettre, environ {remainingKm(vehicle, level)} km restants
      </p>
    </div>
  );
}
