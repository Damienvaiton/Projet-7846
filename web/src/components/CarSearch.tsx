import { useEffect, useId, useState } from "react";
import { findCars, FUELS, type CarModel } from "../api";

/** Pause in typing before models are asked, in ms. */
const TYPING_PAUSE_MS = 400;

interface Props {
  onChoose: (car: CarModel) => void;
}

/** Looks a car up in the ADEME catalogue to suggest its fuel and consumption. */
export function CarSearch({ onChoose }: Props) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [cars, setCars] = useState<CarModel[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const text = query.trim();
    setCars([]);
    if (text.length < 2 || !/^[\p{L}\p{N}]/u.test(text)) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { vehicles } = await findCars(text, controller.signal);
        if (controller.signal.aborted) return;
        setCars(vehicles);
        setMessage(
          vehicles.length ? "" : "Aucun modèle trouvé : saisis la consommation à la main.",
        );
      } catch (error) {
        if (!controller.signal.aborted) setMessage((error as Error).message);
      }
    }, TYPING_PAUSE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function choose(car: CarModel) {
    onChoose(car);
    setQuery("");
    setCars([]);
    setMessage(
      car.pluginHybrid
        ? "Hybride rechargeable : le chiffre officiel est très optimiste, mesure ta vraie consommation."
        : "Consommation officielle : la vraie est souvent plus haute. Indique aussi ton réservoir.",
    );
  }

  return (
    <div className="field">
      <label htmlFor={id}>Trouver ma voiture</label>
      <input
        id={id}
        value={query}
        maxLength={80}
        placeholder="Marque et modèle, ex. Renault Clio"
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => {
          setQuery(e.target.value);
          setMessage("");
        }}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      {cars.length > 0 && (
        <ul className="suggestions">
          {cars.map((car) => (
            <li key={`${car.brand}|${car.version}|${car.fuel}|${car.consumption}`}>
              <button type="button" onClick={() => choose(car)}>
                {car.brand} {car.model}
                <small>
                  {car.version}, {FUELS[car.fuel]}, {car.consumption.toLocaleString("fr-FR")} L/100
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="note" role="status">
        {message}
      </p>
      <p className="note">Source ADEME : voitures vendues neuves, les anciennes peuvent manquer.</p>
    </div>
  );
}
