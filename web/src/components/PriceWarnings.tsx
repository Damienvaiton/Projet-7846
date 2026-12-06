import { priceWarnings } from "../format";

export function PriceWarnings({
  station,
}: {
  station: { priceUpdatedAt: string | null; unusuallyLow: boolean };
}) {
  return priceWarnings(station).map((warning) => (
    <p key={warning.text} className={`price-warning ${warning.level}`}>
      {warning.text}
    </p>
  ));
}
