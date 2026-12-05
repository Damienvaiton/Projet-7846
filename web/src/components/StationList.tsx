import type { Point, Station } from "../api";
import { formatDate, formatEuros, formatKm, formatPrice } from "../format";
import { referenceStation, thresholdText, type Navigation } from "../results";
import { stationTitle, stationWhere } from "../station";
import { DirectionsLink } from "./DirectionsLink";
import { OpeningLine } from "./OpeningLine";

function savingsText(savings: number) {
  if (savings > 0) return `${formatEuros(savings)} gagnés`;
  if (savings < 0) return `${formatEuros(-savings)} perdus`;
  return "Même coût";
}

const tone = (savings: number) => (savings > 0 ? "gain" : savings < 0 ? "loss" : "");

interface Props {
  stations: Station[];
  mode: "nearby" | "route";
  destination: Point | null;
  navigation: Navigation;
}

export function StationList({ stations, mode, destination, navigation }: Props) {
  const reference = referenceStation(stations);

  return (
    <ol className="stations">
      {stations.map((s) => (
        <li key={s.id}>
          <div>
            <h3>{stationTitle(s)}</h3>
            <p>{stationWhere(s)}</p>
            <OpeningLine opening={s.opening} />
            <p>
              {mode === "route"
                ? `Détour de ${formatKm(s.extraKm)}, à ${formatKm(s.distanceKm)} du départ`
                : `À ${formatKm(s.distanceKm)}`}
              {s.distanceSource === "estimate" && " (estimation)"}
            </p>
            {thresholdText(s) && <p>{thresholdText(s)}</p>}
            {s.priceUpdatedAt && (
              <p>Prix du {formatDate(s.priceUpdatedAt)}</p>
            )}
            <DirectionsLink station={s} destination={destination} navigation={navigation} />
          </div>
          <div className="figures">
            <strong>{formatPrice(s.pricePerLiter)}</strong>
            <span>{formatEuros(s.totalCost)}</span>
            {s.timeCost > 0 && <span>+ {formatEuros(s.timeCost)} de temps</span>}
            <span className={tone(s.savings)}>
              {s.id === reference?.id ? "Référence" : savingsText(s.savings)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
