import { useRef, useState, type ComponentProps } from "react";
import type { PlayerInGame } from "@ludo/shared";
import Avatar from "./Avatar";
import { usePhoneLayout } from "./layout";
import { playerSheetMessages } from "./messages";
import PlayerSheet from "./PlayerSheet";

interface Props extends ComponentProps<typeof Avatar> {
  /** Which Player in the Game it is, for their sheet to ask the server for their Profile. */
  player: PlayerInGame;
  /** Whether the Player is signed in to an Account, which decides what their sheet shows. */
  signedIn: boolean;
  /** Whether it's the viewer's own avatar. */
  isOwn: boolean;
}

// A Player's avatar in a Game, from the Lobby to its result. On phones, tapping it opens their sheet (PlayerSheet.tsx),
// and it reaches a little past its edge, so it's easier to hit. On desktop, it's only the avatar, for now.
export default function PlayerAvatar({ player, signedIn, isOwn, ...avatar }: Props) {
  const sheetRef = useRef<HTMLDialogElement>(null);
  const isPhone = usePhoneLayout();
  // How many times the sheet has been opened, so it asks for the Profile again each time.
  const [opened, setOpened] = useState(0);
  if (!isPhone) return <Avatar {...avatar} />;

  const open = () => {
    sheetRef.current?.showModal();
    setOpened((times) => times + 1);
  };

  return (
    <>
      <button
        type="button"
        className="relative flex-none cursor-pointer touch-manipulation rounded-full before:absolute before:-inset-1
          before:content-['']"
        aria-label={playerSheetMessages.open(avatar.playerName, isOwn)}
        onClick={open}
      >
        <Avatar {...avatar} />
      </button>
      <PlayerSheet
        ref={sheetRef}
        player={player}
        opened={opened}
        playerName={avatar.playerName}
        signedIn={signedIn}
        isOwn={isOwn}
      />
    </>
  );
}
