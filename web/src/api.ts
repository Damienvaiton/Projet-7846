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

export interface Place extends Point {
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
  extraKm: number;
  extraMin: number;
  totalCost: number;
  timeCost: number;
  savings: number;
  worthFromLiters: number | null;
}

export interface Trip {
  distanceKm: number;
  durationMin: number;
  path: [number, number][];
}

export interface Refill {
  fuel: Fuel;
  consumption: number;
  liters: number;
  hourlyValue: number;
  rangeKm: number;
}

const messages: Record<number, string> = {
  400: "Vérifie les valeurs saisies.",
  422: "Trajet trop long : 400 km à vol d'oiseau au maximum.",
  429: "Trop de demandes, réessaie dans une minute.",
  502: "Le service de données ne répond pas, réessaie plus tard.",
};

async function post<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ?? null,
  }).catch(() => {
    throw new Error("Serveur injoignable.");
  });
  if (!response.ok) throw new Error(messages[response.status] ?? "Erreur du serveur.");
  return (await response.json()) as T;
}

const coordinates = ({ latitude, longitude }: Point) => ({ latitude, longitude });

export const findNearby = (origin: Point, refill: Refill, radiusKm: number) =>
  post<{ stations: Station[] }>("/api/nearby", { ...coordinates(origin), ...refill, radiusKm });

export const findAlongRoute = (
  origin: Point,
  destination: Point,
  refill: Refill,
  corridorKm: number,
) =>
  post<{ stations: Station[]; route: Trip }>("/api/route", {
    ...coordinates(origin),
    destination: coordinates(destination),
    ...refill,
    corridorKm,
  });

export const findAddresses = (query: string, signal?: AbortSignal) =>
  post<{ addresses: Place[] }>("/api/geocode", { query }, signal);
