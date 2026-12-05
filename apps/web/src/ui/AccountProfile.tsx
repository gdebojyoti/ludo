import { economyConfig, levelOf, titleConfig, type OwnProfileSnapshot, type Prize } from "@ludo/shared";
import AchievementList from "./AchievementList";
import Avatar from "./Avatar";
import LockerSection from "./LockerSection";
import { profileMessages } from "./messages";
import PlayerTitle from "./PlayerTitle";
import { placeholderProfile, showPlaceholderProfile } from "./profilePlaceholder";
import ProfileFrame, { framedAvatarLook } from "./ProfileFrame";
import { useLocker, useOwnProfile } from "./profiles";
import RivalList from "./RivalList";
import { seatView } from "./seatView";
import SignOut from "./SignOut";
import StatsByMode from "./StatsByMode";
import SupporterBadge from "./SupporterBadge";
import XpIcon from "./XpIcon";

interface Props {
  playerName: string;
  /** The Account's Coin balance and all its XP; undefined until the server has sent them, or if it couldn't read them. */
  balance: Prize | undefined;
  /** How many times it has been opened: each time, it asks the server for the Profile again. Nothing is asked at 0. */
  opened: number;
}

// What's on a signed-in Player's Profile, below its title: on the Profile tab on phones, and in the Profile dialog on
// desktop. Their Player name, Title, Avatar, Profile frame, Level, XP, stats, Achievements and Rivals are real, and
// Sign out, and so is their Locker, where they change their look. The Supporter badge, which doesn't exist yet, is made
// up when the placeholder is switched on (profilePlaceholder.ts), and left out otherwise.
export default function AccountProfile({ playerName, balance, opened }: Props) {
  const progress = balance && levelOf(balance.xp, economyConfig);
  const fetched = useOwnProfile(opened);
  // What they wear is shown from their Locker, which keeps each change they make in it.
  const [fetchedLocker, keepLocker] = useLocker(opened);
  const locker = fetchedLocker.state === "loaded" ? fetchedLocker.value : undefined;
  const frame = locker?.equipped.profileFrame;
  const title = locker?.shownTitle;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <section className="flex flex-col items-center gap-2.5 text-center">
        <span className="relative flex size-23 flex-none items-center justify-center">
          {/* In the viewer's own colour, as their Seat is on every Board they see. */}
          <Avatar
            playerName={playerName}
            art={locker?.equipped.avatar}
            colours={seatView(0)}
            className={`relative size-18 border-3! text-[30px] font-normal! ${framedAvatarLook(frame)}`}
          />
          {/* In its frame, a Cosmetic, laid over the avatar's edges. */}
          {frame && <ProfileFrame cosmeticId={frame} />}
        </span>
        <div className="flex flex-col items-center gap-1">
          <h2 className="m-0 inline-flex items-center gap-2 font-ludo-display text-[26px] font-normal wrap-anywhere">
            {playerName}
            {showPlaceholderProfile && placeholderProfile.supporter && <SupporterBadge />}
          </h2>
          {title && <PlayerTitle title={titleConfig[title].name} className="text-xs text-ludo-accent-light" />}
        </div>
        {progress && (
          <div className="mt-1.5 flex w-full flex-col gap-[7px]">
            <div className="flex items-center justify-between gap-3">
              <span
                className="inline-flex h-[22px] items-center rounded-full bg-ludo-accent-light/14 px-[9px] text-xs
                  font-bold text-ludo-accent-light
                  shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-ludo-accent-light)_55%,transparent)]"
              >
                {profileMessages.level(progress.level)}
              </span>
              <span className="inline-flex items-center gap-[3px] text-xs text-ludo-on-page-muted">
                {profileMessages.xp(progress.xpIntoLevel, progress.xpForNextLevel)}
                <XpIcon size={12} />
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded bg-ludo-on-page/14"
              role="img"
              aria-label={profileMessages.xpLabel(progress.xpIntoLevel, progress.xpForNextLevel, progress.level)}
            >
              <div
                className="h-full rounded bg-ludo-accent-light"
                style={{ width: `${(progress.xpIntoLevel / progress.xpForNextLevel) * 100}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {locker && <LockerSection playerName={playerName} locker={locker} onChange={keepLocker} />}

      {fetched.state === "loaded"
        ? sections(fetched.value)
        : (
            <p className="m-auto py-10 text-center text-[15px] text-ludo-on-page-muted" role="status">
              {fetched.state === "failed" ? profileMessages.failed : profileMessages.loading}
            </p>
          )}

      <SignOut />
    </div>
  );
}

/** The Profile's sections from the server: its stats, Achievements and Rivals. */
const sections = ({ stats, achievements, rivals }: OwnProfileSnapshot) => {
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
          {profileMessages.statsHeading}
        </h2>
        <StatsByMode stats={stats} />
      </section>

      <AchievementList achievements={achievements} />

      <RivalList rivals={rivals} />
    </>
  );
};
