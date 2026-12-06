import type { Opening } from "./api";

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const price = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const formatEuros = (value: number) => euros.format(value);
export const formatPrice = (value: number) => price.format(value);
export const formatKm = (value: number) => `${km.format(value)} km`;
const liters = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
export const formatLiters = (value: number) => `${liters.format(value)} L`;
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

export function openingText(opening: Opening): string {
  if (opening.state === "always") return "Automate 24/24";
  if (opening.state === "unknown") return "Horaires non communiqués";
  return `Ouvert à ton arrivée, ferme à ${opening.closesAt.replace(":", " h ")}`;
}

const DAY_MS = 24 * 3600 * 1000;
/** A price this old may well have changed. */
const DOUBTFUL_AFTER_DAYS = 3;
/** A price this old is rarely still the right one. */
const OLD_AFTER_DAYS = 7;

export interface PriceWarning {
  level: "warn" | "alert";
  text: string;
}

/** Reasons to check a price before driving to the station. */
export function priceWarnings(
  station: { priceUpdatedAt: string | null; unusuallyLow: boolean },
  now = Date.now(),
): PriceWarning[] {
  const warnings: PriceWarning[] = [];
  if (station.unusuallyLow) {
    warnings.push({
      level: "alert",
      text: "Prix très inférieur à celui des stations voisines : peut-être une erreur de saisie.",
    });
  }
  const updated = station.priceUpdatedAt ? Date.parse(station.priceUpdatedAt) : Number.NaN;
  const days = Math.floor((now - updated) / DAY_MS);
  if (days >= OLD_AFTER_DAYS) {
    warnings.push({ level: "alert", text: `Prix vieux de ${days} jours : à vérifier avant d'y aller.` });
  } else if (days >= DOUBTFUL_AFTER_DAYS) {
    warnings.push({ level: "warn", text: `Prix relevé il y a ${days} jours : il a pu changer.` });
  }
  return warnings;
}
