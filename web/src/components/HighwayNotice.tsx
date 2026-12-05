/** Says whether the computed route really stays off motorways. */
export function HighwayNotice({ highways }: { highways: string[] }) {
  if (!highways.length) {
    return <p className="note">Trajet calculé sans autoroute. Vérifie aussi ton GPS.</p>;
  }
  return (
    <p className="highway" role="alert">
      Le calcul d'itinéraire passe tout de même par {highways.join(", ")}.
    </p>
  );
}
