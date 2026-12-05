import type { Opening } from "../api";
import { openingText } from "../format";

export function OpeningLine({ opening }: { opening: Opening }) {
  return <p className={`opening ${opening.state}`}>{openingText(opening)}</p>;
}
