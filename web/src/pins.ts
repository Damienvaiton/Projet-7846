import type { OutOfStock, Station, Stop } from "./api";
import { formatDate, formatEuros, formatKm, formatLiters } from "./format";

/** What the map shows for one station. */
export interface Pin {
  id: string;
  latitude: number;
  longitude: number;
  /** Written on the marker. */
  label: string;
  title: string;
  details: string[];
  kind: "station" | "best" | "stop" | "empty";
}

const name = (s: { address: string; city: string }) => `${s.address}, ${s.city}`;

/** Stations sorted from the best to the worst. */
export const stationPins = (stations: readonly Station[]): Pin[] =>
  stations.map((s, index) => ({
    id: s.id,
    latitude: s.latitude,
    longitude: s.longitude,
    label: formatEuros(s.totalCost),
    title: `${index === 0 ? "La plus rentable : " : ""}${name(s)}`,
    details: [
      `Coût réel : ${formatEuros(s.totalCost)}`,
      `${formatKm(s.distanceKm)}${s.distanceSource === "estimate" ? " (estimation)" : ""}`,
    ],
    kind: index === 0 ? "best" : "station",
  }));

export const stopPins = (stops: readonly Stop[]): Pin[] =>
  stops.map((s, index) => ({
    id: s.id,
    latitude: s.latitude,
    longitude: s.longitude,
    label: `${index + 1}`,
    title: `Arrêt ${index + 1} : ${name(s)}`,
    details: [`Mettre ${formatLiters(s.liters)} (${formatEuros(s.cost)})`],
    kind: "stop",
  }));

export const emptyPins = (stations: readonly OutOfStock[], fuel: string): Pin[] =>
  stations.map((s) => ({
    id: `empty-${s.id}`,
    latitude: s.latitude,
    longitude: s.longitude,
    label: "Rupture",
    title: `Rupture de ${fuel} : ${name(s)}`,
    details: s.since ? [`Depuis le ${formatDate(s.since)}`] : [],
    kind: "empty",
  }));
