import type { Seat, SnapshotSeat } from "@ludo/shared";
import { boardMessages, commonMessages } from "./messages";
import PlayerAvatar from "./PlayerAvatar";
import PlayerTitle from "./PlayerTitle";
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
  const { playerName, left, away, title } = seat;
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

  return (
    <div
      className={`flex h-16 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] px-2.5 py-2 xl:flex-none ${direction} ${
        isTurn ? "border-2 border-ludo-accent bg-ludo-turn-card" : "border border-ludo-row-line bg-ludo-row"
      }`}
    >
      <PlayerAvatar
        player={{ seat: seatNumber }}
        playerName={playerName}
        colours={seatView(seatsFromViewer)}
        ringed={isTurn}
        absent={away || left}
        signedIn={seat.signedIn}
        aiPlayer={seat.aiPlayer}
        isOwn={seatsFromViewer === 0}
      />
      {/* A Title takes a line of its own, so the Player name keeps to one, and the card its height. */}
      <span className={`flex min-w-0 flex-col ${title ? "" : "gap-0.5"} ${mirrored ? "items-end" : ""}`}>
        <span
          className={`${title ? "line-clamp-1" : "line-clamp-2"} text-sm leading-tight font-semibold wrap-anywhere`}
        >
          {playerName}
        </span>
        {title && (
          <PlayerTitle title={title} className="line-clamp-1 text-[9px] leading-tight text-ludo-accent-light" />
        )}
        {belowName()}
      </span>
    </div>
  );
}
