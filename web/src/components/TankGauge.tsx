import { formatLiters } from "../format";
import { litersInTank, litersToFill, remainingKm, type Vehicle } from "../settings";

const names = ["", "1/8", "1/4", "3/8", "la moitié", "5/8", "3/4", "7/8", "plein"];

interface Props {
  vehicle: Vehicle;
  level: number;
  onChange: (level: number) => void;
  /** Long trip: the question is what is in the tank, which may be full. */
  forTrip: boolean;
}

export function TankGauge({ vehicle, level, onChange, forTrip }: Props) {
  const amount = forTrip
    ? `${formatLiters(litersInTank(vehicle, level))} au départ`
    : `${litersToFill(vehicle, level)} L à mettre`;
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
        max={forTrip ? 8 : 7}
        value={level}
        aria-valuetext={names[level]}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <p className="note">
        {amount}, environ {remainingKm(vehicle, level)} km d'autonomie
      </p>
    </div>
  );
}
