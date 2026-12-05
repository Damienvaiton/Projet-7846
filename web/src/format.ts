const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const price = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const formatEuros = (value: number) => euros.format(value);
export const formatPrice = (value: number) => price.format(value);
export const formatKm = (value: number) => `${km.format(value)} km`;
const liters = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
export const formatLiters = (value: number) => `${liters.format(value)} L`;
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");
