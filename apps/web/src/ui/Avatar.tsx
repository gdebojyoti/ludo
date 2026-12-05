import type { CSSProperties } from "react";
import AvatarArt, { hasAvatarArt } from "./AvatarArt";

interface Props {
  playerName: string;
  /** The Avatar the Player's Account has equipped, by its id in the economy config, drawn in place of the initial. */
  art?: string | null;
  /** The Seat's colours, once the Player has one; the Lobby shows them in ivory. */
  colours?: { colour: string; textColour: string };
  /** A gold ring, marking whose Turn it is, or the viewer in the Lobby. */
  ringed?: boolean;
  /** A dashed edge, marking a Player who is Away, or one who has Left during play. */
  absent?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The colours of every avatar that isn't in a Seat's colour: the Player's own, on Profiles, the Leaderboard, the Start
 * screen and in Games, where each Seat's colour shows beside it instead. Set by each theme in ludo.css.
 */
export const baseColours = { colour: "var(--ludo-avatar)", textColour: "var(--ludo-avatar-text)" };

/** A Player name's first letter, as on an avatar. */
const initial = (playerName: string) => [...playerName.trim()][0]?.toUpperCase() ?? "";

// Decorative: the Player name is always shown beside it.
export default function Avatar({
  playerName,
  art = null,
  colours,
  ringed = false,
  absent = false,
  className = "size-9 text-[15px]",
  style: extraStyle,
}: Props) {
  const style: CSSProperties = {
    ...extraStyle,
    ...(colours ? { backgroundColor: colours.colour, color: colours.textColour } : {}),
  };
  // In the Lobby, an Away Player's avatar is only an outline.
  const look = () => {
    if (colours) return `border-2 border-ludo-on-page ${absent ? "border-dashed" : ""}`;
    return absent
      ? "border-2 border-dashed border-ludo-on-page-muted text-ludo-on-page christmas:bg-ludo-page"
      : "bg-ludo-card text-ludo-ink";
  };
  return (
    <span
      className={`flex flex-none items-center justify-center rounded-full font-ludo-display font-semibold ${look()} ${
        ringed ? "shadow-[0_0_0_3px_var(--color-ludo-accent)]" : ""
      } ${className}`}
      style={style}
      aria-hidden
    >
      {art !== null && hasAvatarArt(art) ? <AvatarArt cosmeticId={art} /> : initial(playerName)}
    </span>
  );
}
