import type { Point } from "../api";
import { directionsUrl } from "../results";

interface Props {
  station: Point;
  /** End of the trip: the station then becomes a stop on the way. */
  destination?: Point | null;
  className?: string;
}

export function DirectionsLink({ station, destination, className }: Props) {
  return (
    <a
      className={className}
      href={directionsUrl(station, destination)}
      target="_blank"
      rel="noreferrer"
    >
      Y aller
    </a>
  );
}
