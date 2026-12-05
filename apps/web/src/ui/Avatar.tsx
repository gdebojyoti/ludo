import AvatarArt, { hasAvatarArt } from "./AvatarArt";

interface Props {
  playerName: string;
  /** The Avatar the Player's Account has equipped, by its id in the economy config, drawn in place of the initial. */
  art?: string | null;
  /** A dashed edge, marking a Player who is Away, or one who has Left during play. */
  absent?: boolean;
  className?: string;
}

/** A Player name's first letter, as on an avatar. */
const initial = (playerName: string) => [...playerName.trim()][0]?.toUpperCase() ?? "";

// An avatar, in the one colour every avatar has, set by each theme in ludo.css, whatever the Player's Seat: whose Seat
// is whose shows beside it instead. Decorative: the Player name is always shown beside it.
export default function Avatar({ playerName, art = null, absent = false, className = "size-9 text-[15px]" }: Props) {
  return (
    <span
      className={`flex flex-none items-center justify-center rounded-full border-2 border-ludo-on-page
        bg-(--ludo-avatar) font-ludo-display font-semibold text-(--ludo-avatar-text) ${
          absent ? "border-dashed" : ""
        } ${className}`}
      aria-hidden
    >
      {art !== null && hasAvatarArt(art) ? <AvatarArt cosmeticId={art} /> : initial(playerName)}
    </span>
  );
}
