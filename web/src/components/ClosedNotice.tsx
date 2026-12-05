/** Says why some stations are missing. */
export function ClosedNotice({ count }: { count: number }) {
  if (!count) return null;
  return (
    <p className="note">
      {count === 1
        ? "1 station fermée à ton arrivée est écartée"
        : `${count} stations fermées à ton arrivée sont écartées`}{" "}
      (départ maintenant). Les jours fériés ne sont pas pris en compte.
    </p>
  );
}
