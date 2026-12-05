import type { Station } from "../api";
import { formatEuros, formatKm, formatPricePerLiter } from "../format";

function savingsText(savings: number) {
  if (savings > 0) return `${formatEuros(savings)} économisés par rapport à la plus proche`;
  if (savings < 0) return `${formatEuros(-savings)} de plus que la plus proche`;
  return "Même coût que la plus proche";
}

export function StationList({ stations }: { stations: Station[] }) {
  return (
    <ol>
      {stations.map((s) => (
        <li key={s.id}>
          <strong>
            {s.address}, {s.postalCode} {s.city}
          </strong>
          <div>
            Coût réel : <strong>{formatEuros(s.totalCost)}</strong> ({formatPricePerLiter(s.pricePerLiter)})
          </div>
          <div>
            {formatKm(s.distanceKm)}{s.distanceSource === "estimate" && " (estimation)"}
          </div>
          <div>{savingsText(s.savings)}</div>
          {s.priceUpdatedAt && (
            <div>Prix du {new Date(s.priceUpdatedAt).toLocaleDateString("fr-FR")}</div>
          )}
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`}
            target="_blank"
            rel="noreferrer"
          >
            Y aller
          </a>
        </li>
      ))}
    </ol>
  );
}
