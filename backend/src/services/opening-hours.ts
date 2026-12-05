/** Opening hours of the fuel dataset, and whether a station is open on arrival. */
import { z } from "zod";

/** In minutes since midnight. `close <= open` means it closes the next day. */
interface Period {
  open: number;
  close: number;
}
/** `null`: not published. */
type Day = Period[] | "closed" | null;

export interface Hours {
  /** Card pump usable day and night. */
  automate: boolean;
  /** Seven days, Monday first. */
  week: Day[];
}

export type Opening =
  | { state: "always" }
  | { state: "open"; closesAt: string }
  | { state: "unknown" };

/** A station closing sooner than this after the arrival counts as closed. */
const MARGIN_MIN = 5;
const DAY_MIN = 24 * 60;
/** The dataset only covers metropolitan France: one time zone. */
const TIME_ZONE = "Europe/Paris";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const published = z.object({
  "@automate-24-24": z.string().catch(""),
  jour: z.array(z.unknown()).catch([]),
});

const publishedDay = z.object({
  "@id": z.coerce.number().int().min(1).max(7),
  "@ferme": z.string().catch(""),
  horaire: z.unknown().optional(),
});

/** "07.30" → 450. */
const time = z
  .string()
  .regex(/^(?:(?:[01]?\d|2[0-3])[.:h][0-5]\d|24[.:h]00)$/)
  .transform((text) => {
    const [hours, minutes] = text.split(/[.:h]/).map(Number);
    return hours! * 60 + minutes!;
  });

const publishedPeriod = z.object({ "@ouverture": time, "@fermeture": time });

function readPeriods(value: unknown): Period[] | null {
  if (value === undefined || value === null) return null;
  const periods: Period[] = [];
  for (const item of Array.isArray(value) ? value : [value]) {
    const parsed = publishedPeriod.safeParse(item);
    // Same opening and closing time: nothing reliable can be said of the day.
    if (!parsed.success || parsed.data["@ouverture"] === parsed.data["@fermeture"]) return null;
    periods.push({ open: parsed.data["@ouverture"], close: parsed.data["@fermeture"] });
  }
  return periods.length ? periods : null;
}

function parseJson(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Reads the `horaires` field; `automate` carries what other fields say about it. */
export function parseHours(raw: unknown, automate = false): Hours | null {
  const week: Day[] = new Array<Day>(7).fill(null);
  const parsed = published.safeParse(parseJson(raw));
  if (!parsed.success) return automate ? { automate, week } : null;

  for (const item of parsed.data.jour) {
    const day = publishedDay.safeParse(item);
    if (!day.success) continue;
    week[day.data["@id"] - 1] =
      day.data["@ferme"] === "1" ? "closed" : readPeriods(day.data.horaire);
  }
  return { automate: automate || parsed.data["@automate-24-24"] === "1", week };
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Day of the week (0 is Monday) and minutes since midnight, in France. */
function localTime(date: Date) {
  const parts = Object.fromEntries(clock.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    day: WEEKDAYS.indexOf(parts.weekday!),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

const hhmm = (minutes: number) =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");

const periodsOf = (day: Day | undefined) => (Array.isArray(day) ? day : []);

/** State of the station when arriving at `date`; `null` when it is closed. */
export function openingAt(hours: Hours | null, date: Date): Opening | null {
  if (hours?.automate) return { state: "always" };
  if (!hours) return { state: "unknown" };

  const { day, minutes } = localTime(date);
  const today = hours.week[day];
  // Closing times of the periods covering the arrival, counted from today's midnight.
  const ends = [
    ...periodsOf(today).flatMap(({ open, close }) => {
      const end = close > open ? close : close + DAY_MIN;
      return minutes >= open && minutes < end ? [end] : [];
    }),
    // Opened yesterday evening and closing after midnight.
    ...periodsOf(hours.week[(day + 6) % 7]).flatMap(({ open, close }) =>
      close < open && minutes < close ? [close] : [],
    ),
  ];

  if (ends.length) {
    const end = Math.max(...ends);
    return end - minutes >= MARGIN_MIN ? { state: "open", closesAt: hhmm(end) } : null;
  }
  return today === null ? { state: "unknown" } : null;
}
