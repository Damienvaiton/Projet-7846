import type { Point } from "../api";
import { directionsUrl, type Navigation } from "../results";

interface Props {
  station: Point;
  /** End of the trip: the station then becomes a stop on the way. */
  destination?: Point | null;
  navigation: Navigation;
  className?: string;
}

export function DirectionsLink({ station, destination, navigation, className }: Props) {
  return (
    <a
      className={className}
      href={directionsUrl(station, navigation, destination)}
      target="_blank"
      rel="noreferrer"
    >
      Y aller
    </a>
  );
}
