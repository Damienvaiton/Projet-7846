import type { StationPlace } from "./api";

/** Brand when known, else the street address. */
export const stationTitle = (s: StationPlace) => s.brand ?? s.address;

/** Town line, preceded by the street when the brand is the title. */
export const stationWhere = (s: StationPlace) =>
  `${s.brand ? `${s.address}, ` : ""}${s.postalCode} ${s.city}`;

/** One-line name, for the map and the shortages. */
export const stationName = (s: StationPlace) =>
  `${s.brand ? `${s.brand}, ` : ""}${s.address}, ${s.city}`;
