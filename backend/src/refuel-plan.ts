/** Chooses where to refuel on a long trip, and how much to buy at each stop. */

export interface PlanStation {
  id: string;
  /** EUR per liter. */
  pricePerLiter: number;
  /** Position along the route, in km from the start. */
  alongKm: number;
  /** Round trip added by leaving the route for this station. */
  extraKm: number;
  extraMin: number;
  /** Fuel burned by that detour, when known better than `extraKm` × consumption. */
  extraLiters?: number | undefined;
}

export interface Trip {
  totalKm: number;
  /** L/100 km */
  consumption: number;
  tankLiters: number;
  startLiters: number;
  /** Never planned to be burned. */
  reserveLiters: number;
  /** What an hour is worth to the driver, in EUR. 0 ignores time. */
  hourlyValue?: number;
}

export interface Refuel<T> {
  station: T;
  /** Liters to buy. */
  liters: number;
  /** EUR */
  cost: number;
  /** In the tank when reaching the pump, then when leaving it. */
  arrivalLiters: number;
  departureLiters: number;
}

export type Plan<T> =
  | { feasible: true; refuels: Refuel<T>[]; arrivalLiters: number }
  | { feasible: false; reachableKm: number };

/** Precision of the fuel levels, in liters. */
const UNIT = 0.5;
const MIN_PURCHASE_LITERS = 5;
/** A stop is only added if it saves at least this much. */
const STOP_PENALTY_EUR = 1;
/** Time spent at the pump, only counted when time has a value. */
const STOP_MINUTES = 5;

/** Safety margin: a tenth of the tank, between 3 L and a third of it. */
export const reserveFor = (tankLiters: number) =>
  Math.min(tankLiters / 3, Math.max(3, tankLiters / 10));

interface Choice {
  /** Level at the pump before and after buying, in units. */
  from: number;
  to: number;
  /** True when it is the first stop of the trip. */
  first: boolean;
}

/**
 * Dynamic programming over (station, fuel level): the cheapest total purchase
 * that reaches the destination without ever using the reserve.
 */
export function planRefuels<T extends PlanStation>(
  stations: readonly T[],
  { totalKm, consumption, tankLiters, startLiters, reserveLiters, hourlyValue = 0 }: Trip,
): Plan<T> {
  const unitsPerKm = consumption / 100 / UNIT;
  // Rounded up: consumption is never underestimated.
  const burned = (km: number) => Math.ceil(km * unitsPerKm - 1e-9);
  /** Units burned to leave the route, and again to come back: half the detour each way. */
  const halfDetour = (s: PlanStation) =>
    s.extraLiters === undefined ? burned(s.extraKm / 2) : Math.ceil(s.extraLiters / 2 / UNIT - 1e-9);

  const capacity = Math.floor(tankLiters / UNIT);
  const start = Math.min(capacity, Math.floor(startLiters / UNIT));
  const reserve = Math.ceil(reserveLiters / UNIT);
  const minBuy = Math.min(
    MIN_PURCHASE_LITERS / UNIT,
    Math.max(1, Math.floor((capacity - reserve) / 2)),
  );
  // Starting low, the first station may be reached on the reserve.
  const firstStopFloor = start >= 2 * reserve ? reserve : 0;

  const untouched = start - burned(totalKm);
  if (untouched >= reserve) {
    return { feasible: true, refuels: [], arrivalLiters: untouched * UNIT };
  }

  const sorted = stations
    .filter((s) => s.alongKm >= 0 && s.alongKm <= totalKm)
    .sort((a, b) => a.alongKm - b.alongKm);
  const empty = () => new Array<number>(capacity + 1).fill(Infinity);

  // cost[level]: cheapest way to be back on the route with `level`, having stopped.
  let cost = empty();
  const steps: { leg: number; half: number; choices: (Choice | undefined)[] }[] = [];
  let position = 0;

  for (const station of sorted) {
    const leg = burned(station.alongKm) - position;
    position += leg;
    // Fuel burned to leave the route, and again to come back.
    const half = halfDetour(station);

    const next = empty();
    for (let level = reserve + leg; level <= capacity; level++) next[level - leg] = cost[level]!;

    const unitPrice = station.pricePerLiter * UNIT;
    const penalty =
      STOP_PENALTY_EUR + (hourlyValue * (station.extraMin + STOP_MINUTES)) / 60;

    // Value of reaching the pump with each level, net of the fuel already there.
    const pump = empty();
    const first = new Array<boolean>(capacity + 1).fill(false);
    for (let level = reserve + half; level <= capacity; level++) {
      pump[level - half] = next[level]! - unitPrice * (level - half);
    }
    const virgin = start - position - half;
    if (virgin >= firstStopFloor && virgin >= 0 && -unitPrice * virgin < pump[virgin]!) {
      pump[virgin] = -unitPrice * virgin;
      first[virgin] = true;
    }

    const choices = new Array<Choice | undefined>(capacity + 1);
    let best = Infinity;
    let from = 0;
    for (let to = minBuy; to <= capacity; to++) {
      if (pump[to - minBuy]! < best) {
        best = pump[to - minBuy]!;
        from = to - minBuy;
      }
      const level = to - half;
      const total = best + unitPrice * to + penalty;
      if (level >= reserve && total < next[level]!) {
        next[level] = total;
        choices[level] = { from, to, first: first[from]! };
      }
    }

    steps.push({ leg, half, choices });
    cost = next;
  }

  const lastLeg = burned(totalKm) - position;
  let end = -1;
  for (let level = reserve + lastLeg; level <= capacity; level++) {
    if (cost[level]! < Infinity && (end < 0 || cost[level]! <= cost[end]!)) end = level;
  }
  if (end < 0) {
    return { feasible: false, reachableKm: reach() };
  }

  // Walks back through the choices.
  const refuels: Refuel<T>[] = [];
  let level = end;
  for (let i = steps.length - 1; i >= 0; i--) {
    const { leg, half, choices } = steps[i]!;
    const choice = choices[level];
    if (!choice) {
      level += leg;
      continue;
    }
    const station = sorted[i]!;
    const liters = (choice.to - choice.from) * UNIT;
    refuels.unshift({
      station,
      liters,
      cost: liters * station.pricePerLiter,
      arrivalLiters: choice.from * UNIT,
      departureLiters: choice.to * UNIT,
    });
    if (choice.first) break;
    level = choice.from + half + leg;
  }
  return { feasible: true, refuels, arrivalLiters: (end - lastLeg) * UNIT };

  /** Farthest point reachable by filling up whenever possible. */
  function reach(): number {
    let farthest = Math.max(0, (start - reserve) / unitsPerKm);
    let level = -Infinity;
    let at = 0;
    for (const station of sorted) {
      const leg = burned(station.alongKm) - at;
      at += leg;
      const half = halfDetour(station);
      const arrived = level - leg >= reserve ? level - leg : -Infinity;
      const virgin = start - at - half;
      const canStop = arrived - half >= reserve || (virgin >= firstStopFloor && virgin >= 0);
      level = Math.max(arrived, canStop && capacity - half >= reserve ? capacity - half : -Infinity);
      if (level >= reserve) {
        farthest = Math.max(farthest, station.alongKm + (level - reserve) / unitsPerKm);
      }
    }
    return Math.min(farthest, totalKm);
  }
}
