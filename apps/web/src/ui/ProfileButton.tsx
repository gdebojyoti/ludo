import { useId, useRef, useState } from "react";
import { User } from "lucide-react";
import type { Prize } from "@ludo/shared";
import AccountProfile from "./AccountProfile";
import { track } from "./analytics";
import Button from "./Button";
import CoinBalance from "./CoinBalance";
import { closeOnScrimTap } from "./dialog";
import { tabMessages } from "./messages";

interface Props {
  playerName: string;
  /** The Account's Coin balance and all its XP; undefined until the server has sent them, or if it couldn't read them. */
  balance: Prize | undefined;
}

// For a signed-in Player, on the desktop Start screen, which has no Profile tab: drawn as Settings is, and opening their
// Profile in a dialog over the screen, on the page's colours, as the tab is on phones. It scrolls inside when it's
// taller than the window. A tap on the scrim, outside it, closes it, as does Escape.
export default function ProfileButton({ playerName, balance }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // How many times the dialog has been opened, so it asks for the Profile again each time, and not before the first.
  const [opened, setOpened] = useState(0);

  const open = () => {
    dialogRef.current?.showModal();
    setOpened((times) => times + 1);
    track("profile_open");
  };

  return (
    <>
      <Button
        variant="icon"
        className="h-12 w-auto gap-2 border-ludo-line px-5 text-base font-semibold text-ludo-ink
          [--ludo-button-icon-fill:transparent]"
        onClick={open}
      >
        <User aria-hidden />
        {tabMessages.tabs.profile}
      </Button>
      <dialog
        ref={dialogRef}
        className="ludo-dialog m-auto max-h-[calc(100dvh-64px)] w-[430px] max-w-[calc(100%-48px)] overflow-y-auto
          rounded-[22px] bg-ludo-page font-ludo-ui text-ludo-on-page shadow-[0_20px_50px_rgba(0,0,0,0.5)]"
        aria-labelledby={titleId}
        onClick={closeOnScrimTap}
      >
        <div className="flex h-15 items-center justify-between gap-3 pr-4 pl-5">
          <h2 id={titleId} className="m-0 font-ludo-display text-[26px] font-normal">{tabMessages.tabs.profile}</h2>
          <CoinBalance coins={balance?.coins} />
        </div>
        <div className="px-5 pt-3 pb-7">
          <AccountProfile playerName={playerName} balance={balance} opened={opened} />
        </div>
      </dialog>
    </>
  );
}
