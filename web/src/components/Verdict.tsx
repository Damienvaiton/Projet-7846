import type { Point, Station } from "../api";
import { formatEuros, formatKm, formatPrice } from "../format";
import { referenceStation, thresholdText, type Navigation } from "../results";
import { stationTitle, stationWhere } from "../station";
import { CalculationDetail } from "./CalculationDetail";
import { DirectionsLink } from "./DirectionsLink";
import { OpeningLine } from "./OpeningLine";
import { PriceWarnings } from "./PriceWarnings";

interface Props {
  stations: Station[];
  mode: "nearby" | "route";
  liters: number;
  destination: Point | null;
  navigation: Navigation;
}

/** The answer, styled after a station price sign. */
export function Verdict({ stations, mode, liters, destination, navigation }: Props) {
  const best = stations[0]!;
  const reference = referenceStation(stations)!;
  const stay = best.id === reference.id;
  const threshold = thresholdText(best);

  let title = `Fais le détour : ${formatEuros(best.savings)} gagnés`;
  if (stay) title = mode === "route" ? "Reste sur ton chemin" : "Va au plus près";
  if (stations.length === 1) title = "Une seule station accessible";

  return (
    <section className="totem" aria-label="Station conseillée">
      <h2>{title}</h2>
      <p className="totem-price">
        {formatPrice(best.pricePerLiter)}
        <small> €/L</small>
      </p>
      <p className="totem-address">
        <strong>{stationTitle(best)}</strong>
        <br />
        {stationWhere(best)}
      </p>
      <OpeningLine opening={best.opening} />
      <PriceWarnings station={best} />
      <dl>
        <div>
          <dt>Coût pour {liters} L</dt>
          <dd>{formatEuros(best.totalCost)}</dd>
        </div>
        <div>
          <dt>{mode === "route" ? "Détour" : "Aller-retour"}</dt>
          <dd>
            {formatKm(best.extraKm)}, {best.extraMin} min
          </dd>
        </div>
        {best.timeCost > 0 && (
          <div>
            <dt>Valeur de ce temps</dt>
            <dd>{formatEuros(best.timeCost)}</dd>
          </div>
        )}
      </dl>
      {!stay && threshold && <p>{threshold}</p>}
      {best.distanceSource === "estimate" && <p>Distance estimée, itinéraire indisponible.</p>}
      <CalculationDetail station={best} reference={reference} liters={liters} />
      <DirectionsLink
        station={best}
        destination={destination}
        navigation={navigation}
        className="totem-go"
      />
    </section>
  );
}
