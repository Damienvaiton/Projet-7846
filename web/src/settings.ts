import { FUELS, type Fuel } from "./api";
import { GPS_APPS, type Gps } from "./results";

/** One full-to-full measure: liters put back and km driven since the last full tank. */
export interface FillUp {
  liters: number;
  km: number;
}

export interface Vehicle {
  id: string;
  name: string;
  fuel: Fuel;
  /** L/100 km */
  consumption: number;
  /** Tank size, in liters. */
  tank: number;
  /** Latest measures of the real consumption, oldest first. */
  fillUps: FillUp[];
}

export interface Settings {
  vehicles: Vehicle[];
  vehicleId: string;
  /** Current tank level, in eighths; 8 (full) only matters for a long trip. */
  level: number;
  mode: "nearby" | "route" | "plan";
  radiusKm: number;
  corridorKm: number;
  /** EUR per hour, 0 to ignore time. */
  hourlyValue: number;
  /** Routes, stations and directions without motorways. */
  avoidHighways: boolean;
  /** Application opened by the directions links. */
  gps: Gps;
  /** Estimated toll, in EUR for 100 km of motorway. */
  tollPer100Km: number;
}

const KEY = "settings-v2";

export const defaultVehicle: Vehicle = {
  id: "default",
  name: "Ma voiture",
  fuel: "gazole",
  consumption: 6,
  tank: 50,
  fillUps: [],
};

const MAX_FILL_UPS = 10;

export const defaultSettings: Settings = {
  vehicles: [defaultVehicle],
  vehicleId: defaultVehicle.id,
  level: 2,
  mode: "nearby",
  radiusKm: 10,
  corridorKm: 3,
  hourlyValue: 0,
  avoidHighways: false,
  gps: "google",
  tollPer100Km: 9,
};

const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && value >= min && value <= max;

const consumptionOf = (liters: number, km: number) => (liters / km) * 100;

export const isFillUp = (f: Partial<FillUp> | null): f is FillUp =>
  within(f?.liters, 1, 200) &&
  within(f?.km, 20, 2_000) &&
  within(consumptionOf(f.liters, f.km), 1, 50);

/** Average over all the measures, in L/100 km, to one decimal. */
export function measuredConsumption(fillUps: readonly FillUp[]): number | null {
  if (!fillUps.length) return null;
  const liters = fillUps.reduce((sum, f) => sum + f.liters, 0);
  const km = fillUps.reduce((sum, f) => sum + f.km, 0);
  return Math.round(consumptionOf(liters, km) * 10) / 10;
}

/** Records a measure: the real consumption then replaces the entered one. */
export function addFillUp(vehicle: Vehicle, fillUp: FillUp): Vehicle {
  const fillUps = [...vehicle.fillUps, fillUp].slice(-MAX_FILL_UPS);
  return { ...vehicle, fillUps, consumption: measuredConsumption(fillUps)! };
}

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
    fillUps: Array.isArray(v.fillUps) ? v.fillUps.filter(isFillUp).slice(-MAX_FILL_UPS) : [],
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
  const pick = (
    key: "level" | "radiusKm" | "corridorKm" | "hourlyValue" | "tollPer100Km",
    min: number,
    max: number,
  ) =>
    within(saved[key], min, max) ? saved[key] : defaultSettings[key];

  const vehicles = Array.isArray(saved.vehicles)
    ? saved.vehicles.map(repair).filter((v) => v !== null)
    : [];
  const list = vehicles.length ? vehicles : [defaultVehicle];
  return {
    vehicles: list,
    vehicleId: list.find((v) => v.id === saved.vehicleId)?.id ?? list[0]!.id,
    level: pick("level", 1, 8),
    mode: saved.mode === "route" || saved.mode === "plan" ? saved.mode : "nearby",
    radiusKm: pick("radiusKm", 1, 30),
    corridorKm: pick("corridorKm", 1, 10),
    hourlyValue: pick("hourlyValue", 0, 200),
    avoidHighways: saved.avoidHighways === true,
    tollPer100Km: pick("tollPer100Km", 0, 30),
    gps: saved.gps && Object.hasOwn(GPS_APPS, saved.gps) ? saved.gps : defaultSettings.gps,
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

export const litersInTank = (vehicle: Vehicle, level: number) => (vehicle.tank * level) / 8;

export const litersToFill = (vehicle: Vehicle, level: number) =>
  Math.max(1, Math.round(vehicle.tank - litersInTank(vehicle, level)));

/** Distance the car can still drive, in km. */
export const remainingKm = (vehicle: Vehicle, level: number) =>
  Math.round((litersInTank(vehicle, level) * 100) / vehicle.consumption);
