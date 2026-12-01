import { useEffect, useRef, useState } from "react";
import type { LeaderboardEntry } from "@ludo/shared";
import LeaderboardRow from "./LeaderboardRow";
import { leaderboardMessages, profileMessages } from "./messages";
import PlayerSheet from "./PlayerSheet";
import { useLeaderboard } from "./profiles";
import ResetCountdown from "./ResetCountdown";
import SignIn from "./SignIn";
import SnowCap from "./SnowCap";

interface Props {
  /** Whether the Player is signed in to an Account; undefined until the server says. */
  signedIn: boolean | undefined;
  /** How many times it has been opened: each time, it asks the server for the Leaderboard again. */
  opened: number;
  /**
   * Where the viewer's own place, when it's below the top Accounts, or a Guest's offer of an Account, sticks while the
   * list scrolls under it: above the tabs on phones, or at the bottom of the dialog on desktop.
   */
  stuckAt: string;
}

// This week's Leaderboard, on the page's colours: the top Accounts, by place, each opening its Profile, and the viewer's
// own place, highlighted in the list or, below it, stuck to the bottom. A Guest is offered an Account to get on it,
// stuck to the bottom too. Below it all, which Games count.
export default function Leaderboard({ signedIn, opened, stuckAt }: Props) {
  const fetched = useLeaderboard(opened);
  const leaderboard = fetched.state === "loaded" ? fetched.value : undefined;
  const own = leaderboard?.own ?? null;
  const ownInTop = own !== null && leaderboard?.top.some((entry) => entry.profileRef === own.profileRef);

  // The entry whose Profile is open, and how many times one has been opened, so it's asked for again each time.
  const sheetRef = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<LeaderboardEntry>();
  const [sheetOpened, setSheetOpened] = useState(0);

  // Once the sheet has the entry, it's opened.
  useEffect(() => {
    if (sheetOpened > 0) sheetRef.current?.showModal();
  }, [sheetOpened]);

  const openProfile = (entry: LeaderboardEntry) => {
    setChosen(entry);
    setSheetOpened((times) => times + 1);
  };

  const row = (entry: LeaderboardEntry) => (
    <LeaderboardRow
      key={entry.profileRef}
      entry={entry}
      isOwn={entry.profileRef === own?.profileRef}
      onOpen={() => openProfile(entry)}
    />
  );

  const list = () => {
    if (!leaderboard) {
      return (
        <p className="m-0 py-6 text-center text-[15px] text-ludo-on-page-muted" role="status">
          {fetched.state === "failed" ? leaderboardMessages.failed : profileMessages.loading}
        </p>
      );
    }
    if (leaderboard.top.length === 0) {
      return <p className="m-0 text-sm leading-normal text-ludo-on-page-muted">{leaderboardMessages.empty}</p>;
    }
    return <ol className="m-0 flex list-none flex-col gap-2 p-0">{leaderboard.top.map(row)}</ol>;
  };

  return (
    <div className="flex flex-1 flex-col gap-5">
      {signedIn && !own && leaderboard && leaderboard.top.length > 0 && (
        <p className="m-0 text-sm leading-normal text-ludo-on-page-muted">{leaderboardMessages.notOnIt}</p>
      )}
      <section className="flex flex-col gap-2">
        {/* The heading, and how long until it resets on the right. */}
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-xs font-bold tracking-[0.12em] text-ludo-on-page-muted uppercase">
            {leaderboardMessages.thisWeek}
          </h2>
          <ResetCountdown />
        </div>
        {list()}
      </section>
      {/* Below the top Accounts, the viewer's own place, stuck to the bottom while the list scrolls above it, on the
          page's colour, so the list doesn't show through. */}
      {own && !ownInTop && (
        <ol className={`sticky z-1 m-0 -mx-1 -my-3 list-none bg-ludo-page px-1 py-3 ${stuckAt}`}>
          {row(own)}
        </ol>
      )}
      {/* For a Guest, the offer of an Account, at the bottom, stuck there while the list scrolls above it, as the
          viewer's own place is. Drawn as the Guest's Profile tab's offer is (GuestProfile.tsx), with the same sizes and
          gaps, its pitch muted. */}
      {signedIn === false && (
        <div className={`sticky z-1 -my-3 mt-auto bg-ludo-page py-3 ${stuckAt}`}>
          <section
            className="relative flex flex-col gap-4 rounded-[22px] bg-ludo-card px-5 pt-[22px] pb-5 text-ludo-ink"
          >
            <SnowCap />
            <h2 className="m-0 font-ludo-display text-[26px] leading-[1.2] font-normal">
              {leaderboardMessages.guestTitle}
            </h2>
            <p className="m-0 text-[15px] leading-[1.4] text-ludo-ink-muted">{leaderboardMessages.guestPitch}</p>
            <SignIn pitch={profileMessages.noPassword} onCard />
          </section>
        </div>
      )}
      {/* Which Games count, at the very bottom, below the Guest's offer if there is one. */}
      <p
        className={`m-0 text-center text-xs leading-normal text-ludo-on-page-muted ${
          signedIn === false ? "" : "mt-auto"
        }`}
      >
        {leaderboardMessages.note}
      </p>
      {chosen && (
        <PlayerSheet
          ref={sheetRef}
          player={{ profileRef: chosen.profileRef }}
          opened={sheetOpened}
          playerName={chosen.playerName ?? profileMessages.unnamedPlayer}
          signedIn
          isOwn={chosen.profileRef === own?.profileRef}
        />
      )}
    </div>
  );
}
