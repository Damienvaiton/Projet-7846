export const FUELS = {
  gazole: "Gazole",
  e10: "SP95-E10",
  sp95: "SP95",
  sp98: "SP98",
  e85: "E85",
  gplc: "GPLc",
} as const;
export type Fuel = keyof typeof FUELS;

export interface Point {
  latitude: number;
  longitude: number;
}

export interface Address extends Point {
  label: string;
}

export interface Station extends Point {
  id: string;
  address: string;
  postalCode: string;
  city: string;
  pricePerLiter: number;
  priceUpdatedAt: string | null;
  distanceKm: number;
  distanceSource: "road" | "estimate";
  totalCost: number;
  savings: number;
}

export interface SearchSettings {
  fuel: Fuel;
  consumption: number;
  liters: number;
  radiusKm: number;
}

const messages: Record<number, string> = {
  400: "Vérifie les valeurs saisies.",
  429: "Trop de demandes, réessaie dans une minute.",
  502: "Le service de données ne répond pas, réessaie plus tard.",
};

async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("Serveur injoignable.");
  });
  if (!response.ok) throw new Error(messages[response.status] ?? "Erreur du serveur.");
  return (await response.json()) as T;
}

export const findNearby = (origin: Point, settings: SearchSettings) =>
  post<{ stations: Station[] }>("/api/nearby", {
    latitude: origin.latitude,
    longitude: origin.longitude,
    ...settings,
  });

export const findAddresses = (query: string) =>
  post<{ addresses: Address[] }>("/api/geocode", { query });
