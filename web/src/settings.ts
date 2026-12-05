import { FUELS, type SearchSettings } from "./api";

const KEY = "search-settings";
const defaults: SearchSettings = { fuel: "gazole", consumption: 6, liters: 40, radiusKm: 10 };

// Vehicle settings only: the position is never stored.
export function loadSettings(): SearchSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SearchSettings>;
    const merged = { ...defaults, ...saved };
    return merged.fuel in FUELS ? merged : defaults;
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: SearchSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable (private browsing): the app works without it.
  }
}
