import { useId, useRef, useState } from "react";
import { Podium } from "lucide-react";
import { track } from "./analytics";
import Button from "./Button";
import { closeOnScrimTap } from "./dialog";
import Leaderboard from "./Leaderboard";
import { tabMessages } from "./messages";

interface Props {
  /** Whether the Player is signed in to an Account; undefined until the server says. */
  signedIn: boolean | undefined;
}

// On the desktop Start screen, which has no Leaderboard tab, beside Settings and drawn as it is: it opens the Leaderboard
// in a dialog over the screen, on the page's colours, as the tab is on phones. It scrolls inside when it's taller than
// the window, the viewer's own place sticking to its bottom. A tap on the scrim, outside it, closes it, as does Escape.
export default function LeaderboardButton({ signedIn }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // How many times the dialog has been opened, so it asks for the Leaderboard again each time, and not before the first.
  const [opened, setOpened] = useState(0);

  const open = () => {
    dialogRef.current?.showModal();
    setOpened((times) => times + 1);
    track("leaderboard_open");
  };

  return (
    <>
      <Button
        variant="icon"
        className="h-12 w-auto gap-2 border-ludo-line px-5 text-base font-semibold text-ludo-ink
          [--ludo-button-icon-fill:transparent]"
        onClick={open}
      >
        <Podium aria-hidden />
        {tabMessages.tabs.leaderboard}
      </Button>
      <dialog
        ref={dialogRef}
        className="ludo-dialog m-auto max-h-[calc(100dvh-64px)] w-[430px] max-w-[calc(100%-48px)] overflow-y-auto
          rounded-[22px] bg-ludo-page font-ludo-ui text-ludo-on-page shadow-[0_20px_50px_rgba(0,0,0,0.5)]
          [scrollbar-color:var(--color-ludo-row-line)_transparent]"
        aria-labelledby={titleId}
        onClick={closeOnScrimTap}
      >
        <div className="flex h-15 items-center justify-between gap-3 pr-4 pl-5">
          <h2 id={titleId} className="m-0 font-ludo-display text-[26px] font-normal">
            {tabMessages.tabs.leaderboard}
          </h2>
        </div>
        <div className="flex min-h-[420px] flex-col px-5 pt-3 pb-6">
          <Leaderboard signedIn={signedIn} opened={opened} stuckAt="bottom-0" />
        </div>
      </dialog>
    </>
  );
}
