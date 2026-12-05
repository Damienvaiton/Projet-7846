import type { Station } from "../api";

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const price = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3 });
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

function savingsText(savings: number) {
  if (savings > 0) return `${euros.format(savings)} économisés par rapport à la plus proche`;
  if (savings < 0) return `${euros.format(-savings)} de plus que la plus proche`;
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
            Coût réel : <strong>{euros.format(s.totalCost)}</strong> ({price.format(s.pricePerLiter)} €/L)
          </div>
          <div>
            {km.format(s.distanceKm)} km{s.distanceSource === "estimate" && " (estimation)"}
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
