import { FUELS, type Fuel } from "./api";

export interface Vehicle {
  id: string;
  name: string;
  fuel: Fuel;
  /** L/100 km */
  consumption: number;
  /** Tank size, in liters. */
  tank: number;
}

export interface Settings {
  vehicles: Vehicle[];
  vehicleId: string;
  /** Current tank level, in eighths. */
  level: number;
  mode: "nearby" | "route";
  radiusKm: number;
  corridorKm: number;
  /** EUR per hour, 0 to ignore time. */
  hourlyValue: number;
}

const KEY = "settings-v2";

export const defaultVehicle: Vehicle = {
  id: "default",
  name: "Ma voiture",
  fuel: "gazole",
  consumption: 6,
  tank: 50,
};

export const defaultSettings: Settings = {
  vehicles: [defaultVehicle],
  vehicleId: defaultVehicle.id,
  level: 2,
  mode: "nearby",
  radiusKm: 10,
  corridorKm: 3,
  hourlyValue: 0,
};

const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && value >= min && value <= max;

export const isVehicle = (v: Vehicle) =>
  v.fuel in FUELS && within(v.consumption, 1, 50) && within(v.tank, 3, 200);

/** Keeps a stored vehicle, replacing any invalid value by the default one. */
function repair(v: Partial<Vehicle> | null): Vehicle | null {
  if (typeof v?.id !== "string") return null;
  return {
    id: v.id,
    name: typeof v.name === "string" ? v.name.slice(0, 30) : defaultVehicle.name,
    fuel: v.fuel && Object.hasOwn(FUELS, v.fuel) ? v.fuel : defaultVehicle.fuel,
    consumption: within(v.consumption, 1, 50) ? v.consumption : defaultVehicle.consumption,
    tank: within(v.tank, 3, 200) ? v.tank : defaultVehicle.tank,
  };
}

/** Rebuilds valid settings from anything found in storage. */
export function parseSettings(raw: string | null): Settings {
  let saved: Partial<Settings> = {};
  try {
    saved = (JSON.parse(raw ?? "{}") as Partial<Settings>) ?? {};
  } catch {
    // Unreadable: start from the defaults.
  }
  const pick = (key: "level" | "radiusKm" | "corridorKm" | "hourlyValue", min: number, max: number) =>
    within(saved[key], min, max) ? saved[key] : defaultSettings[key];

  const vehicles = Array.isArray(saved.vehicles)
    ? saved.vehicles.map(repair).filter((v) => v !== null)
    : [];
  const list = vehicles.length ? vehicles : [defaultVehicle];
  return {
    vehicles: list,
    vehicleId: list.find((v) => v.id === saved.vehicleId)?.id ?? list[0]!.id,
    level: pick("level", 1, 7),
    mode: saved.mode === "route" ? "route" : "nearby",
    radiusKm: pick("radiusKm", 1, 30),
    corridorKm: pick("corridorKm", 1, 10),
    hourlyValue: pick("hourlyValue", 0, 200),
  };
}

// Vehicle and search preferences only: positions are never stored.
export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable (private browsing): the app works without it.
  }
}

export const litersToFill = (vehicle: Vehicle, level: number) =>
  Math.max(1, Math.round((vehicle.tank * (8 - level)) / 8));

/** Distance the car can still drive, in km. */
export const remainingKm = (vehicle: Vehicle, level: number) =>
  Math.round((((vehicle.tank * level) / 8) * 100) / vehicle.consumption);
