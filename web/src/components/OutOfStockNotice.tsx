import type { OutOfStock } from "../api";
import { formatDate, formatKm } from "../format";
import { stationName } from "../station";

interface Props {
  stations: OutOfStock[];
  /** Label of the wanted fuel. */
  fuel: string;
  /** Distances are measured along the route instead of from the origin. */
  alongRoute: boolean;
}

export function OutOfStockNotice({ stations, fuel, alongRoute }: Props) {
  if (!stations.length) return null;
  const count = stations.length;

  return (
    <section className="shortage" aria-label="Ruptures de carburant">
      <h2>
        {count === 1 ? "1 station en rupture" : `${count} stations en rupture`} de {fuel}
      </h2>
      <p>{count === 1 ? "Elle est écartée" : "Elles sont écartées"} du résultat.</p>
      <details>
        <summary>{count === 1 ? "Voir laquelle" : "Voir lesquelles"}</summary>
        <ul>
          {stations.map((s) => (
            <li key={s.id}>
              <strong>{stationName(s)}</strong>
              <span>
                {alongRoute
                  ? `Au km ${Math.round(s.distanceKm)} du trajet`
                  : `À environ ${formatKm(s.distanceKm)}`}
                {s.since && `, en rupture depuis le ${formatDate(s.since)}`}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
