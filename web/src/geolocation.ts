type Geolocator = Pick<Geolocation, "getCurrentPosition">;

/** Receives diagnostic messages. They must never contain coordinates. */
export type Log = (message: string) => void;

// Same values as GeolocationPositionError.
const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;
const TIMEOUT = 3;

const attempts: { name: string; options: PositionOptions }[] = [
  // Precise first: distances to stations matter, and an approximate fix can be km off.
  { name: "précis", options: { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 } },
  // Fallback: Wi-Fi or mobile network, a recent position is accepted.
  { name: "approximatif", options: { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 } },
];

const errorCode = (error: unknown) => (error as Partial<GeolocationPositionError>)?.code;

export function describeError(error: unknown): string {
  switch (errorCode(error)) {
    case PERMISSION_DENIED:
      return "Accès à la position refusé. Autorise-le dans les réglages du navigateur.";
    case POSITION_UNAVAILABLE:
      return "Position introuvable. Vérifie que la localisation est activée sur l'appareil.";
    case TIMEOUT:
      return "La position met trop de temps. Active la localisation et rapproche-toi d'une fenêtre.";
    default:
      return "Erreur de localisation.";
  }
}

export async function locate(geolocator: Geolocator, log: Log): Promise<GeolocationPosition> {
  let lastError: unknown;

  for (const { name, options } of attempts) {
    const start = Date.now();
    log(`Essai ${name} (délai ${(options.timeout ?? 0) / 1000} s)`);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        geolocator.getCurrentPosition(resolve, reject, options),
      );
      log(
        `Essai ${name} réussi en ${Date.now() - start} ms, ` +
          `précision ${Math.round(position.coords.accuracy)} m`,
      );
      return position;
    } catch (error) {
      lastError = error;
      log(`Essai ${name} échoué en ${Date.now() - start} ms, code ${errorCode(error) ?? "inconnu"}`);
      // A refusal is final: asking again would fail the same way.
      if (errorCode(error) === PERMISSION_DENIED) break;
    }
  }

  throw lastError;
}
