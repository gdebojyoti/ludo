import {
  dayEndsAt,
  economyConfig,
  levelOf,
  type EarningsSnapshot,
  type Earnings,
  type GameMode,
  type PayoutSnapshot,
} from "@ludo/shared";
import EarnedAmounts from "./EarnedAmounts";
import LevelBar from "./LevelBar";
import { resetTime, resultMessages } from "./messages";
import ResultNote from "./ResultNote";

interface Props {
  mode: GameMode;
  /** The viewer's Standing. */
  standing: number;
  earnings: EarningsSnapshot;
  /** What the viewer's Standing pays, and why it's less than against people, if it is. */
  payout: PayoutSnapshot | null;
}

// The XP the viewer's Account had before the Game. Until the server sends an Account's XP (#75), every Account is shown
// as starting each Game at Level 1, with none.
const xpBeforeGame = 0;

/** Why the Account earned less than its Standing pays against people, if it did: at most one reason applies. */
const noteFor = (mode: GameMode, standing: number, earnings: Earnings, payout: PayoutSnapshot | null) => {
  if (payout?.reason === "endedEarly") return resultMessages.endedEarly;
  if (payout?.reason === "onlyAiOpponents") return resultMessages.onlyAiOpponents(economyConfig.aiXpFraction);
  if (earnings.coinsHeldBack > 0) {
    const now = new Date();
    return resultMessages.heldBack(earnings.coinsHeldBack, resetTime(dayEndsAt(now, economyConfig.dailyReset), now));
  }
  if (mode === "oneKillWin" && standing > 1) return resultMessages.oneKillWinNotWinner;
  return null;
};

// What the viewer's Account earned from the Game, on the Result screen: its Coins and XP, why they're less than its
// Standing pays, if they are, a new Level, if it reached one, and how far it is towards the next.
export default function EarningsCard({ mode, standing, earnings, payout }: Props) {
  const content = () => {
    if (earnings.state === "calculating") return <p className="m-0 text-sm">{resultMessages.calculating}</p>;
    if (earnings.state === "failed") return <p className="m-0 text-sm">{resultMessages.failed}</p>;
    const before = levelOf(xpBeforeGame, economyConfig);
    const after = levelOf(xpBeforeGame + earnings.xp, economyConfig);
    const note = noteFor(mode, standing, earnings, payout);
    return (
      <>
        <EarnedAmounts earned={earnings} />
        {after.level > before.level && (
          <p
            className="m-0 flex items-center gap-3 rounded-[14px] bg-ludo-accent-light/12 px-3.5 py-3
              shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-ludo-accent-light)_55%,transparent)]"
          >
            {/* <span
              className="inline-flex h-[26px] flex-none items-center rounded-full bg-ludo-accent px-2.5 text-[13px]
                font-bold text-ludo-ink"
            >
              {resultMessages.levelChip(after.level)}
            </span>
            <span className="font-ludo-display text-xl">{resultMessages.levelUp(after.level)}</span> */}
            <span className="text-center w-full">{resultMessages.newLevel}</span>
          </p>
        )}
        {note && <ResultNote note={note} />}
        <LevelBar {...after} />
      </>
    );
  };

  return (
    <section
      className="flex flex-col gap-3.5 rounded-[18px] border border-ludo-row-line bg-ludo-row px-[18px] py-4"
      aria-live="polite"
    >
      <div className="flex items-baseline justify-between text-xs text-ludo-on-page-muted">
        <h2 className="m-0 text-xs font-bold tracking-[0.12em] uppercase">{resultMessages.youEarned}</h2>
        <span>{resultMessages.place(standing)}</span>
      </div>
      {content()}
    </section>
  );
}
