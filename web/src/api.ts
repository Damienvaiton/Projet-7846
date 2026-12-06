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

/** State of a station when the driver gets there. */
export type Opening =
  | { state: "always" }
  | { state: "open"; closesAt: string }
  | { state: "unknown" };

export interface StationPlace extends Point {
  id: string;
  /** From OpenStreetMap, when known. */
  brand: string | null;
  address: string;
  postalCode: string;
  city: string;
}

/** A station temporarily out of the wanted fuel. */
export interface OutOfStock extends StationPlace {
  since: string | null;
  /** From the origin; along the route for a trip. */
  distanceKm: number;
}

export interface Station extends StationPlace {
  opening: Opening;
  /** Far below the other stations of the area. */
  unusuallyLow: boolean;
  /** Liters burned by the detour. */
  tripLiters: number;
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
  /** Motorways still taken although they were to be avoided. */
  highways: string[];
}

export interface Stop extends StationPlace {
  opening: Opening;
  unusuallyLow: boolean;
  pricePerLiter: number;
  priceUpdatedAt: string | null;
  distanceSource: "road" | "estimate";
  alongKm: number;
  extraKm: number;
  extraMin: number;
  /** Liters to buy. */
  liters: number;
  cost: number;
  arrivalLiters: number;
  departureLiters: number;
}

export type RefuelPlan = {
  route: Trip;
  reserveLiters: number;
  /** L/100 km, adjusted to the speed of the trip. */
  tripConsumption: number;
  /** Mean price of the stations found, in EUR per liter. */
  averagePrice: number | null;
  outOfStock: OutOfStock[];
  /** Stations left out because they are closed when passing. */
  closedCount: number;
} & (
  | {
      feasible: true;
      stops: Stop[];
      arrivalLiters: number;
      totalLiters: number;
      totalCost: number;
      savingsVsAverage: number;
    }
  | { feasible: false; reachableKm: number }
);

export interface PlanRequest {
  fuel: Fuel;
  consumption: number;
  tank: number;
  startLiters: number;
  hourlyValue: number;
  avoidHighways: boolean;
}

export interface CarModel {
  brand: string;
  model: string;
  version: string;
  fuel: Fuel;
  consumption: number;
  pluginHybrid: boolean;
}

export interface Refill {
  fuel: Fuel;
  consumption: number;
  liters: number;
  hourlyValue: number;
  rangeKm: number;
  avoidHighways: boolean;
}

const messages: Record<number, string> = {
  400: "Vérifie les valeurs saisies.",
  422: "Trajet trop long.",
  429: "Trop de demandes, réessaie dans une minute.",
  502: "Le service de données ne répond pas, réessaie plus tard.",
};

async function post<T>(
  path: string,
  body: object,
  { signal, tooLong }: { signal?: AbortSignal | undefined; tooLong?: string } = {},
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ?? null,
  }).catch(() => {
    throw new Error("Serveur injoignable.");
  });
  if (!response.ok) {
    const message = response.status === 422 ? tooLong : undefined;
    throw new Error(message ?? messages[response.status] ?? "Erreur du serveur.");
  }
  return (await response.json()) as T;
}

const coordinates = ({ latitude, longitude }: Point) => ({ latitude, longitude });

export const findNearby = (origin: Point, refill: Refill, radiusKm: number) =>
  post<{ stations: Station[]; outOfStock: OutOfStock[]; closedCount: number }>("/api/nearby", {
    ...coordinates(origin),
    ...refill,
    radiusKm,
  });

export const findAlongRoute = (
  origin: Point,
  destination: Point,
  refill: Refill,
  corridorKm: number,
) =>
  post<{ stations: Station[]; outOfStock: OutOfStock[]; closedCount: number; route: Trip }>(
    "/api/route",
    { ...coordinates(origin), destination: coordinates(destination), ...refill, corridorKm },
    { tooLong: "Trajet de plus de 400 km à vol d'oiseau : utilise « Long trajet »." },
  );

export const findPlan = (
  origin: Point,
  destination: Point,
  request: PlanRequest,
  corridorKm: number,
) =>
  post<RefuelPlan>(
    "/api/plan",
    { ...coordinates(origin), destination: coordinates(destination), ...request, corridorKm },
    { tooLong: "Trajet trop long : 1 000 km à vol d'oiseau au maximum." },
  );

/** One way of driving the same trip. */
export interface RouteCost {
  distanceKm: number;
  durationMin: number;
  highwayKm: number;
  highways: string[];
  liters: number;
  fuelCost: number;
  tollCost: number;
  timeCost: number;
  totalCost: number;
}

export interface Comparison {
  withMotorways: RouteCost;
  without: RouteCost;
  /** The service still took a motorway it was asked to avoid. */
  avoidanceFailed: boolean;
}

export interface CompareRequest {
  consumption: number;
  pricePerLiter: number;
  hourlyValue: number;
  tollPer100Km: number;
}

export const compareRoutes = (origin: Point, destination: Point, request: CompareRequest) =>
  post<Comparison>(
    "/api/compare",
    { ...coordinates(origin), destination: coordinates(destination), ...request },
    { tooLong: "Trajet trop long : 1 000 km à vol d'oiseau au maximum." },
  );

export const findAddresses = (query: string, signal?: AbortSignal) =>
  post<{ addresses: Place[] }>("/api/geocode", { query }, { signal });

export const findCars = (query: string, signal?: AbortSignal) =>
  post<{ vehicles: CarModel[] }>("/api/vehicles", { query }, { signal });
