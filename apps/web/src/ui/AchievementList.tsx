import { profileMessages } from "./messages";

interface Props {
  /** The names of the Achievements an Account has earned; undefined from a server from before there were any. */
  achievements: string[] | undefined;
  /** Whether it's on an ivory card, as in a Player's sheet, rather than on the page. */
  onCard?: boolean;
}

// The Achievements an Account has earned, by name, with how many there are to earn above them.
export default function AchievementList({ achievements = [], onCard = false }: Props) {
  const muted = onCard ? "text-ludo-ink-muted" : "text-ludo-on-page-muted";
  return (
    <section className="flex flex-col gap-3">
      <h2 className={`m-0 text-xs font-bold tracking-[0.12em] uppercase ${muted}`}>
        {profileMessages.achievementsHeading(achievements.length)}
      </h2>
      {achievements.length === 0
        ? <p className={`m-0 text-sm leading-normal ${muted}`}>{profileMessages.noAchievements}</p>
        : (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {achievements.map((name) => (
                <li
                  key={name}
                  className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${
                    onCard ? "border-ludo-notice-line bg-ludo-notice" : "border-ludo-row-line bg-ludo-row"
                  }`}
                >
                  {name}
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}
