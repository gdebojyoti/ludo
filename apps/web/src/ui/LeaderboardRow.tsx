import type { LeaderboardEntry } from "@ludo/shared";
import FramedAvatar from "./FramedAvatar";
import { commonMessages, leaderboardMessages, playerSheetMessages, profileMessages } from "./messages";
import XpIcon from "./XpIcon";

interface Props {
  entry: LeaderboardEntry;
  isOwn: boolean;
  onOpen: () => void;
}

// The places with a medal's colour, gold, silver and bronze, as a disc behind the number.
const medals: Record<number, string> = {
  1: "bg-ludo-accent-light",
  2: "bg-ludo-silver",
  3: "bg-ludo-bronze",
};

// An Account on the Leaderboard, opening its Profile: its place, its avatar in its frame, its Player name and Level, and
// its XP this week. The viewer's own stands out, outlined in ivory and named "You" in gold, as on the Result screen. Its
// edge is thicker, so it has less padding, to stay the same size.
export default function LeaderboardRow({ entry, isOwn, onOpen }: Props) {
  const { place, playerName, avatar, profileFrame, level, xp } = entry;
  const shownName = playerName ?? profileMessages.unnamedPlayer;
  const medal = medals[place];
  return (
    <li>
      <button
        type="button"
        className={`flex w-full cursor-pointer touch-manipulation items-center gap-3 rounded-[14px] text-left
          text-ludo-on-page ${
            isOwn
              ? "border-[1.5px] border-ludo-on-page bg-ludo-on-page/13 px-[11.5px] py-[9.5px]"
              : "border border-ludo-row-line bg-ludo-row px-3 py-2.5"
          }`}
        aria-label={playerSheetMessages.open(shownName, isOwn)}
        onClick={onOpen}
      >
        <span
          className={`flex h-7 min-w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${
            medal ? `${medal} px-1 text-ludo-ink` : "text-ludo-on-page-muted"
          }`}
        >
          {place.toLocaleString("en")}
        </span>
        {/* Its whole avatar, in the Profile frame it wears. */}
        <span className="flex size-10 flex-none items-center justify-center">
          <FramedAvatar
            playerName={shownName}
            avatar={avatar}
            profileFrame={profileFrame}
            className="size-9 text-[15px] font-normal!"
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={`text-[15px] leading-tight wrap-anywhere ${
              isOwn ? "font-bold text-ludo-accent-light" : "font-semibold"
            }`}
          >
            {isOwn ? commonMessages.you : shownName}
          </span>
          <span className={`text-xs ${isOwn ? "font-semibold text-ludo-accent-light" : "text-ludo-on-page-muted"}`}>
            {profileMessages.level(level)}
          </span>
        </span>
        <span className="inline-flex flex-none items-center gap-[3px] text-[15px] font-bold">
          {leaderboardMessages.xp(xp)}
          <XpIcon size={15} />
        </span>
      </button>
    </li>
  );
}
