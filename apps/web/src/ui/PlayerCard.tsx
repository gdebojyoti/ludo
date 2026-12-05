import type { CSSProperties } from "react";
import type { Seat, SnapshotSeat } from "@ludo/shared";
import { boardMessages, commonMessages } from "./messages";
import PlayerAvatar from "./PlayerAvatar";
import { seatView } from "./seatView";

interface Props {
  seat: SnapshotSeat;
  /** The Seat's number. */
  seatNumber: Seat;
  /** How many Seats clockwise from the viewer's this Seat is, which sets its colour. */
  seatsFromViewer: number;
  /** Cards on the right mirror those on the left, with the avatar on the right. */
  mirrored: boolean;
  isTurn: boolean;
  /** What's under the Player name, such as whether it's the viewer and how many of their Tokens are Home. */
  detail: string;
}

export default function PlayerCard({ seat, seatNumber, seatsFromViewer, mirrored, isTurn, detail }: Props) {
  const { playerName, left, away } = seat;
  const direction = mirrored ? "flex-row-reverse text-right" : "";

  // What's under the Player name: whether they Left or are Away, which matters more than the detail it replaces, and is
  // never picked out as the Turn is.
  const belowName = () => {
    const status = left ? boardMessages.left : away ? commonMessages.away : "";
    if (status) return <span className="text-xs text-ludo-on-page-muted">{status}</span>;
    const emphasis = isTurn ? "font-semibold text-ludo-accent-light" : "text-ludo-on-page-muted";
    return detail && <span className={`text-xs ${emphasis}`}>{detail}</span>;
  };

  if (playerName === null) {
    return (
      <div className={`flex h-16 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] border-[1.5px] border-dashed
        border-ludo-on-page/30 px-2.5 py-2 christmas:border-ludo-page-line christmas:bg-ludo-page ${direction}`}
      >
        <span
          className="size-9 flex-none rounded-full border-2 border-dashed border-ludo-on-page/45
            christmas:border-ludo-page-line"
          aria-hidden
        />
        <span className="text-sm text-ludo-on-page-muted">{boardMessages.emptySeat}</span>
      </div>
    );
  }

  // On desktop, where the cards are a list beside the Board, away from the Yards, the Seat's colour is a bar down the
  // card's left edge, inside its border and following its corners, drawn as a shadow so it takes no space, as in the
  // Result screen's Standings, with as much more padding on the left, so the avatar is as far from it as from the edge.
  // On phones, each card sits by its own Yard, which says it.
  return (
    <div
      className={`flex h-16 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] px-2.5 py-2 xl:flex-none xl:pl-3.75
        xl:shadow-[inset_5px_0_0_var(--ludo-seat-bar)] ${direction} ${
          isTurn ? "border-2 border-ludo-accent bg-ludo-turn-card" : "border border-ludo-row-line bg-ludo-row"
        }`}
      style={{ "--ludo-seat-bar": seatView(seatsFromViewer).colour } as CSSProperties}
    >
      <PlayerAvatar
        player={{ seat: seatNumber }}
        cosmetics={seat.cosmetics}
        playerName={playerName}
        absent={away || left}
        signedIn={seat.signedIn}
        aiPlayer={seat.aiPlayer}
        isOwn={seatsFromViewer === 0}
      />
      <span className={`flex min-w-0 flex-col gap-0.5 ${mirrored ? "items-end" : ""}`}>
        <span className="line-clamp-2 text-sm leading-tight font-semibold wrap-anywhere">{playerName}</span>
        {belowName()}
      </span>
    </div>
  );
}
