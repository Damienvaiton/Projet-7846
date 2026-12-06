import type { Place, RefuelPlan } from "../api";
import { formatEuros, formatKm, formatLiters, formatPrice } from "../format";
import { tripUrl, type Navigation } from "../results";
import { stationTitle, stationWhere } from "../station";
import { DirectionsLink } from "./DirectionsLink";
import { OpeningLine } from "./OpeningLine";
import { PriceWarnings } from "./PriceWarnings";

interface Props {
  plan: RefuelPlan;
  destination: Place;
  startLiters: number;
  navigation: Navigation;
}

function title(plan: RefuelPlan) {
  if (!plan.feasible) return "Trajet impossible avec les stations trouvées";
  if (!plan.stops.length) return "Aucun plein nécessaire";
  return plan.stops.length === 1 ? "1 arrêt à prévoir" : `${plan.stops.length} arrêts à prévoir`;
}

/** The summary of the trip, styled like the other station price signs. */
export function PlanSummary({ plan, destination, navigation }: Props) {
  const whole = plan.feasible ? tripUrl(plan.stops, destination, navigation) : null;

  return (
    <section className="totem" aria-label="Plan de pleins">
      <h2>{title(plan)}</h2>
      {plan.feasible && plan.stops.length > 0 && (
        <>
          <p className="totem-price">{formatEuros(plan.totalCost)}</p>
          <dl>
            <div>
              <dt>Carburant à acheter</dt>
              <dd>{formatLiters(plan.totalLiters)}</dd>
            </div>
            <div>
              <dt>Trajet</dt>
              <dd>{formatKm(plan.route.distanceKm)}</dd>
            </div>
            {plan.savingsVsAverage > 0 && (
              <div>
                <dt>Gain sur le prix moyen</dt>
                <dd>{formatEuros(plan.savingsVsAverage)}</dd>
              </div>
            )}
          </dl>
        </>
      )}
      {!plan.feasible && (
        <p>
          Tu peux aller jusqu'au km {plan.reachableKm} sur {Math.round(plan.route.distanceKm)} sans
          toucher à la réserve. Élargis l'écart au trajet ou vérifie le réservoir et la
          consommation.
          {plan.closedCount > 0 && " Des stations seront fermées à ton passage."}
        </p>
      )}
      {plan.feasible && !whole && (
        <p>Avec Waze, ouvre les arrêts un par un avec « Y aller ».</p>
      )}
      {whole && (
        <a className="totem-go" href={whole} target="_blank" rel="noreferrer">
          {plan.feasible && plan.stops.length ? "Ouvrir le trajet avec les arrêts" : "Ouvrir le trajet"}
        </a>
      )}
    </section>
  );
}

/** The trip from start to end, one line per stop, in driving order. */
export function PlanSteps({ plan, destination, startLiters, navigation }: Props) {
  if (!plan.feasible) return null;

  return (
    <>
      <ol className="itinerary">
        <li className="end">
          <h3>Départ</h3>
          <p>{formatLiters(startLiters)} dans le réservoir</p>
        </li>
        {plan.stops.map((stop, index) => (
          <li key={stop.id}>
            <span className="step" aria-hidden="true">
              {index + 1}
            </span>
            <p className="where">Au km {Math.round(stop.alongKm)}</p>
            <h3>{stationTitle(stop)}</h3>
            <p>{stationWhere(stop)}</p>
            <OpeningLine opening={stop.opening} />
            <PriceWarnings station={stop} />
            <p className="amount">
              Mettre {formatLiters(stop.liters)}
              <span>{formatEuros(stop.cost)}</span>
            </p>
            <p>
              {formatPrice(stop.pricePerLiter)} €/L, détour de {formatKm(stop.extraKm)}
              {stop.distanceSource === "estimate" && " (estimation)"}
            </p>
            <p>
              Réservoir : {formatLiters(stop.arrivalLiters)} à l'arrivée à la pompe,{" "}
              {formatLiters(stop.departureLiters)} en repartant
            </p>
            <DirectionsLink station={stop} navigation={navigation} />
          </li>
        ))}
        <li className="end">
          <h3>{destination.label}</h3>
          <p>Arrivée avec environ {formatLiters(plan.arrivalLiters)}</p>
        </li>
      </ol>
      <p className="note">
        Consommation retenue : {formatLiters(plan.tripConsumption).replace(" L", "")} L/100 km,
        ajustée à la vitesse du trajet. {formatLiters(plan.reserveLiters)} de réserve ne sont jamais
        comptés. Un arrêt n'est ajouté
        que s'il fait gagner au moins 1 €. Prix actuels : ils peuvent changer pendant le trajet.
        Horaires vérifiés pour un départ maintenant, sans pause.
      </p>
    </>
  );
}
