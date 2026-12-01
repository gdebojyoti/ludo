import { Lock, Shirt } from "lucide-react";
import { economyConfig, levelOf, type OwnProfileSnapshot, type Prize } from "@ludo/shared";
import Avatar from "./Avatar";
import { profileMessages } from "./messages";
import { placeholderProfile, showPlaceholderProfile } from "./profilePlaceholder";
import { useOwnProfile } from "./profiles";
import { seatView } from "./seatView";
import SignOut from "./SignOut";
import StatsByMode from "./StatsByMode";
import SupporterBadge from "./SupporterBadge";

interface Props {
  playerName: string;
  /** The Account's Coin balance and all its XP; undefined until the server has sent them, or if it couldn't read them. */
  balance: Prize | undefined;
  /** How many times it has been opened: each time, it asks the server for the Profile again. Nothing is asked at 0. */
  opened: number;
}

// What's on a signed-in Player's Profile, below its title: on the Profile tab on phones, and in the Profile dialog on
// desktop. Their Player name, Level, XP, stats and Rivals are real, and Sign out. The parts that don't exist yet are
// made up when the placeholder is switched on (profilePlaceholder.ts), and left out otherwise.
export default function AccountProfile({ playerName, balance, opened }: Props) {
  const profile = placeholderProfile;
  const progress = balance && levelOf(balance.xp, economyConfig);
  const fetched = useOwnProfile(opened);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <section className="flex flex-col items-center gap-2.5 text-center">
        <span className="relative flex size-[92px] flex-none items-center justify-center">
          {/* In its frame, a Cosmetic, here the placeholder's. */}
          {showPlaceholderProfile && (
            <svg className="absolute inset-0 size-full" viewBox="0 0 48 48" aria-hidden>
              <circle cx="24" cy="24" r="22.6" fill="none" stroke="#8e97a3" strokeWidth="1.4" />
              <circle cx="24" cy="24" r="20" fill="none" stroke="#8e97a3" strokeWidth="1.4" />
            </svg>
          )}
          {/* In the viewer's own colour, as their Seat is on every Board they see. */}
          <Avatar
            playerName={playerName}
            colours={seatView(0)}
            className="relative size-[72px] border-[3px]! border-ludo-card! text-[30px] font-normal!"
          />
        </span>
        <div className="flex flex-col items-center gap-1">
          <h2 className="m-0 inline-flex items-center gap-2 font-ludo-display text-[26px] font-normal wrap-anywhere">
            {playerName}
            {showPlaceholderProfile && profile.supporter && <SupporterBadge />}
          </h2>
          {showPlaceholderProfile && (
            <span className="text-xs font-bold tracking-[0.12em] text-ludo-accent-light uppercase">
              {profileMessages.placeholderTitle}
            </span>
          )}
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
              <span className="text-xs text-ludo-on-page-muted">
                {profileMessages.xp(progress.xpIntoLevel, progress.xpForNextLevel, progress.level)}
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

      {fetched.state === "loaded"
        ? sections(fetched.profile)
        : (
            <p className="m-auto py-10 text-center text-[15px] text-ludo-on-page-muted" role="status">
              {fetched.state === "failed" ? profileMessages.failed : profileMessages.loading}
            </p>
          )}

      <SignOut />
    </div>
  );
}

/**
 * The Profile's sections from the server: its stats and Rivals, with the made-up Achievements and Locker between and
 * after them, if the placeholder is switched on.
 */
const sections = ({ stats, rivals }: OwnProfileSnapshot) => {
  const profile = placeholderProfile;
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
          {profileMessages.statsHeading}
        </h2>
        <StatsByMode stats={stats} />
      </section>

      {showPlaceholderProfile && (
        <section className="flex flex-col gap-3">
          <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
            {profileMessages.achievementsHeading(profile.achievementsEarned, profile.achievementsTotal)}
          </h2>
          <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0">
            {profile.achievements.map((achievement) => {
              const { id, earned } = achievement;
              return (
                <li key={id} className="flex min-w-0 flex-col items-center gap-2 text-center">
                  {achievement.earned
                    ? (
                        <span
                          className="flex size-14 items-center justify-center rounded-full bg-ludo-accent-light
                            text-ludo-ink"
                        >
                          <achievement.icon aria-hidden />
                        </span>
                      )
                    : (
                        <span
                          className="flex size-14 items-center justify-center rounded-full border-2 border-dashed
                          border-ludo-on-page/30 text-ludo-on-page/45"
                          role="img"
                          aria-label={profileMessages.notEarned}
                        >
                          <Lock aria-hidden />
                        </span>
                      )}
                  <span className={`text-xs leading-[1.3] ${earned ? "" : "text-ludo-page-line"}`}>
                    {profileMessages.placeholderAchievements[id]}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
          {profileMessages.rivalsHeading}
        </h2>
        {rivals.length === 0
          ? <p className="m-0 text-sm leading-normal text-ludo-on-page-muted">{profileMessages.noRivals}</p>
          : (
              <ul className="m-0 list-none rounded-[18px] border border-ludo-row-line bg-ludo-row px-4 py-1">
                {/* Two Rivals can share a Player name, so they're told apart by their place. */}
                {rivals.map(({ playerName: rivalName, wins, losses }, index) => {
                  const shownName = rivalName ?? profileMessages.unnamedRival;
                  return (
                    <li key={index} className="flex items-center gap-3 border-ludo-on-page/12 py-2.5 not-first:border-t">
                      {/* In ivory, as in the Lobby, as a Rival has no Seat of their own here. */}
                      <Avatar playerName={shownName} className="size-9 text-[15px] font-normal!" />
                      <span className="min-w-0 flex-1 text-[15px] font-semibold wrap-anywhere">{shownName}</span>
                      <span className="flex-none text-[13px] text-ludo-on-page-muted">
                        {profileMessages.record(wins, losses)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
      </section>

      {showPlaceholderProfile && (
        <div className="flex items-center gap-3.5 rounded-[18px] border border-ludo-row-line bg-ludo-row p-4">
          <span
            className="flex size-10 flex-none items-center justify-center rounded-xl bg-ludo-accent-light/14
                text-ludo-accent-light"
          >
            <Shirt aria-hidden />
          </span>
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-bold">{profileMessages.locker}</span>
            <span className="text-[13px] text-ludo-on-page-muted">{profileMessages.lockerDetail(profile.cosmetics)}</span>
          </span>
        </div>
      )}
    </>
  );
};
