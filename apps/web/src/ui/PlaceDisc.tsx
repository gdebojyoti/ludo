interface Props {
  /** The place, from 1; null for none, which keeps the disc's space empty. */
  place: number | null;
  /** Read out in place of the number, such as "1st"; the number itself when left out. */
  label?: string;
}

// The places with a medal's colour, gold, silver and bronze, as a disc behind the number.
const medals: Record<number, string> = {
  1: "bg-ludo-accent-light",
  2: "bg-ludo-silver",
  3: "bg-ludo-bronze",
};

// A place, as the Leaderboard and the Result screen's Standings number their rows: on a disc of its medal's colour for
// 1st to 3rd, and plain after.
export default function PlaceDisc({ place, label }: Props) {
  const medal = place === null ? undefined : medals[place];
  const number = place?.toLocaleString("en");
  return (
    <span
      className={`flex h-7 min-w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${
        medal ? `${medal} px-1 text-ludo-ink` : "text-ludo-on-page-muted"
      }`}
    >
      {label === undefined && number}
      {label !== undefined && (
        <>
          <span aria-hidden>{number}</span>
          <span className="sr-only">{label}</span>
        </>
      )}
    </span>
  );
}
