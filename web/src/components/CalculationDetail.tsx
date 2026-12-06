import type { Station } from "../api";
import { formatEuros, formatKm, formatLiters, formatPrice } from "../format";
import { stationTitle } from "../station";

interface Props {
  station: Station;
  reference: Station;
  /** Liters to put in the tank. */
  liters: number;
}

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** How the real cost of a station is made, line by line. */
export function CalculationDetail({ station: s, reference, liters }: Props) {
  const isReference = s.id === reference.id;
  const overall = (x: Station) => x.totalCost + x.timeCost;
  const per100 = s.extraKm > 0 ? (s.tripLiters * 100) / s.extraKm : null;
  // How much dearer the station may turn out before the gain is gone.
  const marginCents = !isReference && s.savings > 0 ? (s.savings / (liters + s.tripLiters)) * 100 : null;

  return (
    <details className="detail">
      <summary>Pourquoi cette station ?</summary>
      <ul>
        <li>
          <span>
            Plein : {formatLiters(liters)} à {formatPrice(s.pricePerLiter)} €/L
          </span>
          <strong>{formatEuros(s.pricePerLiter * liters)}</strong>
        </li>
        <li>
          <span>
            Détour : {formatKm(s.extraKm)}, {formatLiters(s.tripLiters)} brûlés
            {per100 !== null && ` (${decimal.format(per100)} L/100 km)`}
          </span>
          <strong>{formatEuros(s.pricePerLiter * s.tripLiters)}</strong>
        </li>
        {s.timeCost > 0 && (
          <li>
            <span>Temps : {s.extraMin} min</span>
            <strong>{formatEuros(s.timeCost)}</strong>
          </li>
        )}
        <li className="sum">
          <span>Coût réel</span>
          <strong>{formatEuros(overall(s))}</strong>
        </li>
        {!isReference && (
          <li>
            <span>Référence : {stationTitle(reference)}</span>
            <strong>{formatEuros(overall(reference))}</strong>
          </li>
        )}
      </ul>
      {marginCents !== null && (
        <p>
          Le gain de {formatEuros(s.savings)} disparaît si le prix monte de{" "}
          {decimal.format(marginCents)} centimes par litre.
        </p>
      )}
      <p>
        La consommation est ajustée à la vitesse du trajet : plus élevée en ville et à vitesse
        d'autoroute. C'est une estimation.
      </p>
    </details>
  );
}
