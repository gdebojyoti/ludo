import {
  seatsClockwise,
  type EarningsSnapshot,
  type GameMode,
  type PayoutSnapshot,
  type Seat,
  type SnapshotBoard,
  type SnapshotSeat,
} from "@ludo/shared";
import { howWonAt, playerNameAt, seatViewOf, winnerAt } from "./boardView";
import BottomBar from "./BottomBar";
import Button from "./Button";
import Coin from "./Coin";
import EarningsCard from "./EarningsCard";
import GuestOffer from "./GuestOffer";
import Header from "./Header";
import { boardMessages, commonMessages, resultMessages } from "./messages";
import PlayerAvatar from "./PlayerAvatar";
import XpIcon from "./XpIcon";

interface Props {
  mode: GameMode;
  /** The Board of a won Game. */
  board: SnapshotBoard;
  /** What the viewer's Account earned from the Game; null for a Guest. */
  earnings: EarningsSnapshot | null;
  /** What the viewer's Standing pays, and why it's less than against people, if it is. */
  payout: PayoutSnapshot | null;
  onBackToStart: () => void;
}

// The Standings with a medal's colour, gold, silver and bronze, as a disc behind the number, as on the Leaderboard.
const medals: Record<number, string> = {
  1: "bg-ludo-accent-light",
  2: "bg-ludo-silver",
  3: "bg-ludo-bronze",
};

export default function ResultScreen({ mode, board, earnings, payout, onBackToStart }: Props) {
  const winner = winnerAt(board);
  const viewer = board.seat;
  const colours = (seat: Seat) => seatViewOf(board, seat);
  const winnerName = playerNameAt(board, winner);
  const viewerStanding = board.seats[viewer]?.standing ?? null;
  // Every Player, by Standing, so the winner is first and those who Left come last, and those who share one in Seat
  // order from the viewer's.
  const standings = board.seats
    .map((seat, index) => ({ ...seat, index }))
    .filter(({ playerName }) => playerName !== null)
    .sort((a, b) => {
      const byStanding = (a.standing ?? 0) - (b.standing ?? 0);
      return byStanding || seatsClockwise(viewer, a.index) - seatsClockwise(viewer, b.index);
    });
  // Under the name: whether it's the viewer, then that they Left, are an AI Player or a Guest. An Account says nothing.
  const about = (seat: SnapshotSeat, index: Seat) => {
    const kind = () => {
      if (seat.left) return boardMessages.left;
      if (seat.aiPlayer) return commonMessages.aiPlayer;
      return seat.signedIn ? "" : resultMessages.guest;
    };
    return [index === viewer ? commonMessages.you : "", kind()].filter(Boolean).join(" · ");
  };

  const named = (seat: Seat) => ({ playerName: playerNameAt(board, seat), isOwn: seat === viewer });

  const howWon = () => {
    const { how, captured } = howWonAt(mode, board);
    if (how === "othersLeft") return resultMessages.othersLeft;
    if (how === "allHome") return resultMessages.allHome;
    return resultMessages.capture(named(winner), captured.map(({ seat }) => named(seat)));
  };

  // What the viewer earned, as an Account, or the offer of it, as a Guest, when an Account in their place would have
  // earned something.
  const yourEarnings = () => {
    if (viewerStanding === null) return null;
    if (earnings) return <EarningsCard mode={mode} standing={viewerStanding} earnings={earnings} payout={payout} />;
    if (payout && (payout.coins > 0 || payout.xp > 0)) return <GuestOffer standing={viewerStanding} payout={payout} />;
    return null;
  };

  // On desktop, the header is a bar across the window, and the rest is in a phone-width column down the middle. The
  // column is left out of the layout on phones.
  return (
    <div className="flex flex-1 flex-col gap-[22px] px-4 pt-3.5 pb-9 xl:gap-0 xl:p-0">
      <Header title={resultMessages.gameOver} subtitle={resultMessages.subtitle(mode)} settings="phones" />
      <div
        className="contents xl:mx-auto xl:flex xl:w-full xl:max-w-[430px] xl:flex-1 xl:flex-col xl:gap-[22px] xl:px-5
          xl:pt-10 xl:pb-12"
      >
        <section
          className="flex items-center gap-4 rounded-[22px] border-t-8 bg-ludo-card py-[18px] pr-[18px] pl-5
            text-ludo-ink"
          style={{ borderTopColor: colours(winner).colour }}
        >
          {/* Their Seat's colour is the card's top edge. */}
          <PlayerAvatar
            player={{ seat: winner }}
            cosmetics={board.seats[winner]?.cosmetics ?? {}}
            playerName={winnerName}
            className="size-14 border-[3px]! border-ludo-card-raised! text-2xl font-normal!"
            signedIn={board.seats[winner]?.signedIn ?? false}
            aiPlayer={board.seats[winner]?.aiPlayer ?? false}
            isOwn={winner === viewer}
          />
          <div className="flex min-w-0 flex-col gap-1">
            {/* Desktop only: on phones, the header says so. */}
            <h2 className="m-0 hidden text-xs font-bold tracking-[0.14em] text-ludo-ink-muted uppercase xl:block">
              {resultMessages.won}
            </h2>
            <h1 className="m-0 font-ludo-display text-2xl leading-[1.15] font-normal wrap-anywhere" aria-live="polite">
              {resultMessages.winner(winnerName, winner === viewer)}
            </h1>
            <p className="m-0 text-[13px] text-ludo-ink-muted">{howWon()}</p>
          </div>
        </section>
        {yourEarnings()}
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-xs font-semibold tracking-widest text-ludo-on-page-muted uppercase">
            {resultMessages.standingsHeading}
          </h2>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {standings.map((seat) => {
              const { playerName, standing, signedIn, aiPlayer, earnings: seatEarnings, index } = seat;
              const isViewer = index === viewer;
              const medal = standing === null ? undefined : medals[standing];
              const line = about(seat, index);
              // Each Account's Coins and XP, once paid. Nothing while they're worked out, or if they couldn't be.
              const paid = seatEarnings?.state === "paid" && (seatEarnings.coins > 0 || seatEarnings.xp > 0)
                ? seatEarnings
                : null;
              // The viewer's own row stands out, outlined in ivory and named in gold, as in the Lobby. Its edge is
              // thicker, so it has less padding, to stay the same size. Every row has its Seat's colour as a bar down
              // its left edge, inside its border and following its corners, drawn as a shadow so it takes no space.
              return (
                <li
                  key={index}
                  className={`flex items-center gap-2.5 rounded-[14px] ${
                    isViewer
                      ? "border-[1.5px] border-ludo-on-page bg-ludo-on-page/13 px-[11.5px] py-[9.5px]"
                      : "border border-ludo-row-line bg-ludo-row px-3 py-2.5"
                  }`}
                  style={{ boxShadow: `inset 5px 0 0 ${colours(index).colour}` }}
                >
                  {/* As on the Leaderboard: the number, on a disc of its medal's colour for 1st to 3rd. Read out as
                      the ordinal, "1st". */}
                  <span
                    className={`flex h-7 min-w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${
                      medal ? `${medal} px-1 text-ludo-ink` : "text-ludo-on-page-muted"
                    }`}
                  >
                    {standing !== null && (
                      <>
                        <span aria-hidden>{standing.toLocaleString("en")}</span>
                        <span className="sr-only">{resultMessages.standing(standing)}</span>
                      </>
                    )}
                  </span>
                  <PlayerAvatar
                    player={{ seat: index }}
                    cosmetics={seat.cosmetics}
                    playerName={playerName ?? ""}
                    signedIn={signedIn}
                    aiPlayer={aiPlayer}
                    isOwn={isViewer}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={`text-[15px] leading-tight wrap-anywhere ${
                        isViewer ? "font-bold text-ludo-accent-light" : "font-semibold"
                      }`}
                    >
                      {playerName}
                      <span className="sr-only">{resultMessages.seatColour(seatsClockwise(viewer, index))}</span>
                    </span>
                    {line && (
                      <span
                        className={`text-xs ${
                          isViewer ? "text-ludo-accent-light" : "text-ludo-on-page-muted"
                        }`}
                      >
                        {line}
                      </span>
                    )}
                  </span>
                  {paid && (
                    <span className="flex flex-none flex-col items-end gap-[3px] text-xs">
                      {paid.coins > 0 && (
                        <span className="inline-flex items-center gap-[3px]">
                          {resultMessages.coinsEarned(paid.coins)}
                          <Coin size={14} />
                          <span className="sr-only">{` ${resultMessages.coinsLabel}`}</span>
                        </span>
                      )}
                      {paid.xp > 0 && (
                        <span className="inline-flex items-center gap-[3px]">
                          {resultMessages.xpEarned(paid.xp)}
                          <XpIcon size={12} />
                        </span>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
        <div className="flex-1 xl:hidden" />
        <BottomBar className="-mb-9">
          <Button variant="accent" onClick={onBackToStart}>
            {resultMessages.backToStart}
          </Button>
        </BottomBar>
      </div>
    </div>
  );
}
