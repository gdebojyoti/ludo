import { use, useId, type RefObject } from "react";
import { Swords } from "lucide-react";
import { economyConfig, levelOf, type ProfileOf } from "@ludo/shared";
import AchievementList from "./AchievementList";
import Avatar from "./Avatar";
import { BalanceContext } from "./balance";
import { closeOnScrimTap } from "./dialog";
import { commonMessages, playerSheetMessages, profileMessages } from "./messages";
import PlayerTitle from "./PlayerTitle";
import { placeholderProfile, showPlaceholderProfile } from "./profilePlaceholder";
import { usePlayerProfile } from "./profiles";
import StatsByMode from "./StatsByMode";
import SupporterBadge from "./SupporterBadge";

interface Props {
  /** For the avatar that opens it to call showModal() on. */
  ref: RefObject<HTMLDialogElement | null>;
  /** Which Player in the Game it is, or which Account on the Leaderboard or among the viewer's Rivals. */
  player: ProfileOf;
  /** How many times it has been opened: each time, it asks the server for their Profile again. */
  opened: number;
  playerName: string;
  signedIn: boolean;
  /** Whether it's an AI Player, who has no Profile, and can't get one by signing in as a Guest can. */
  aiPlayer?: boolean;
  /** Whether it's the viewer's own, which has no record against themselves. */
  isOwn: boolean;
}

// The Player's Profile, as anyone in their Game sees it, opened by tapping their avatar, an entry on the Leaderboard
// or a Rival: on phones, in a sheet that slides up from the bottom of the screen over a scrim, and on desktop, in a
// card in the middle of the window. A tap on the scrim, outside it, closes it, as does Escape. For a Player signed in
// to an Account, their Title, Level, stats, Achievements and the viewer's record against them, from the server as it
// opens, and the parts that don't exist yet, made up, if the placeholder is switched on (profilePlaceholder.ts); for
// a Guest or an AI Player, that they have none. The viewer's own Level comes from their XP, as everywhere else.
export default function PlayerSheet({
  ref,
  player,
  opened,
  playerName,
  signedIn,
  aiPlayer = false,
  isOwn,
}: Props) {
  const nameId = useId();
  const fetched = usePlayerProfile(signedIn ? player : undefined, opened);
  const profile = fetched.state === "loaded" ? fetched.value : undefined;
  const showPlaceholder = signedIn && showPlaceholderProfile;
  const balance = use(BalanceContext);
  const level = isOwn ? balance && levelOf(balance.xp, economyConfig).level : profile?.level;

  const about = () => {
    if (!signedIn) {
      return (
        <span className="text-[13px] text-ludo-ink-muted">
          {aiPlayer ? commonMessages.aiPlayer : profileMessages.guest}
        </span>
      );
    }
    return (
      <>
        {profile?.title && <PlayerTitle title={profile.title} className="text-xs text-ludo-ink-muted" />}
        {level && (
          <span
            className="mt-0.5 inline-flex h-[22px] items-center rounded-full bg-ludo-card-sunk px-[9px] text-xs
              font-bold shadow-[inset_0_0_0_1px_var(--color-ludo-accent-shade)]"
          >
            {profileMessages.level(level)}
          </span>
        )}
      </>
    );
  };

  const details = () => {
    if (aiPlayer) {
      return <p className="m-0 text-sm leading-normal text-ludo-ink-muted">{playerSheetMessages.aiPlayerNoProfile}</p>;
    }
    if (!signedIn) {
      return isOwn
        ? (
            <div className="flex flex-col gap-1.5 text-sm leading-normal">
              <p className="m-0 text-ludo-ink-muted">{playerSheetMessages.ownGuest}</p>
              <p className="m-0">{playerSheetMessages.ownGuestSignIn}</p>
            </div>
          )
        : (
            <div className="flex flex-col gap-1.5 text-sm leading-normal">
              <p className="m-0 text-ludo-ink-muted">{playerSheetMessages.guestNoProfile}</p>
              <p className="m-0">
                <strong className="font-bold">{playerSheetMessages.askToSignIn}</strong>
                {playerSheetMessages.askToSignInWhy}
              </p>
            </div>
          );
    }
    if (!profile) {
      return (
        <p className="m-0 py-6 text-center text-[15px] text-ludo-ink-muted" role="status">
          {fetched.state === "failed" ? profileMessages.failed : profileMessages.loading}
        </p>
      );
    }
    const { record } = profile;
    return (
      <>
        <StatsByMode stats={profile.stats} onCard />
        <AchievementList achievements={profile.achievements} onCard />
        {record && (
          <div
            className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-ludo-notice-line
              bg-ludo-notice px-4 py-3.5"
          >
            <div className="flex flex-col gap-[3px]">
              <span className="text-xs font-bold tracking-[0.12em] text-ludo-ink-muted uppercase">
                {playerSheetMessages.recordHeading}
              </span>
              <span className="font-ludo-display text-[22px]">{profileMessages.record(record.wins, record.losses)}</span>
            </div>
            <Swords className="flex-none text-ludo-ink-muted" aria-hidden />
          </div>
        )}
      </>
    );
  };

  return (
    <dialog
      ref={ref}
      className="ludo-dialog mx-auto mt-auto mb-0 w-full max-w-[430px] rounded-t-[28px] bg-ludo-card px-4 pt-2.5 pb-7
        text-left font-ludo-ui text-ludo-ink motion-safe:animate-ludo-sheet-in xl:m-auto xl:rounded-[22px] xl:px-5
        xl:pt-6 xl:shadow-[0_20px_50px_rgba(0,0,0,0.5)] xl:motion-safe:animate-none"
      aria-labelledby={nameId}
      onClick={closeOnScrimTap}
    >
      <div className="flex flex-col gap-4">
        {/* The sheet's handle, which a card on desktop doesn't have. */}
        <span className="h-1 w-10 self-center rounded-sm bg-ludo-board-line xl:hidden" aria-hidden />
        <div className="flex items-center gap-3.5">
          {/* In ivory, as in the Lobby, not in a Seat's colour. Framed by a Cosmetic, here the placeholder's. */}
          <span className="relative flex size-20 flex-none items-center justify-center">
            {showPlaceholder && (
              <svg className="absolute inset-0 size-full" viewBox="0 0 48 48" aria-hidden>
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  fill="none"
                  stroke="#8e97a3"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeDasharray="0.01 5.76"
                />
              </svg>
            )}
            <Avatar
              playerName={playerName}
              className="relative size-[62px] border-2 border-ludo-board-line bg-ludo-card-raised! text-[26px]
                font-normal!"
            />
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <h2
              id={nameId}
              className="m-0 inline-flex items-center gap-2 font-ludo-display text-2xl leading-[1.15] font-normal
                wrap-anywhere"
            >
              {playerName}
              {showPlaceholder && placeholderProfile.supporter && <SupporterBadge small />}
            </h2>
            {about()}
          </div>
        </div>
        {details()}
      </div>
    </dialog>
  );
}
