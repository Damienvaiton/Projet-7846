import type { Navigation } from "../results";

/** What a Waze link cannot carry. */
export function GpsNotice({ navigation, onTrip }: { navigation: Navigation; onTrip: boolean }) {
  if (navigation.gps !== "waze" || (!onTrip && !navigation.avoidHighways)) return null;
  return (
    <p className="note">
      {onTrip && "Waze te guide jusqu'à la station : relance ensuite ta destination. "}
      {navigation.avoidHighways && "Pense à activer « sans autoroute » dans Waze lui-même."}
    </p>
  );
}
