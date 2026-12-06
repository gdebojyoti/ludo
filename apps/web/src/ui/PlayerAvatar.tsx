import { useRef, useState, type ComponentProps } from "react";
import type { PlayerInGame, EquippedCosmetics } from "@ludo/shared";
import FramedAvatar from "./FramedAvatar";
import { playerSheetMessages } from "./messages";
import PlayerSheet from "./PlayerSheet";
import { hasFrameArt } from "./ProfileFrame";

interface Props extends Omit<ComponentProps<typeof FramedAvatar>, "avatar" | "profileFrame"> {
  /** Which Player in the Game it is, for their sheet to ask the server for their Profile. */
  player: PlayerInGame;
  /** The Cosmetics their Account has equipped, of which it draws the Avatar and the Profile frame. */
  cosmetics: EquippedCosmetics;
  /** Whether the Player is signed in to an Account, which decides what their sheet shows. */
  signedIn: boolean;
  /** Whether the Player is an AI Player, which does too. */
  aiPlayer: boolean;
  /** Whether it's the viewer's own avatar. */
  isOwn: boolean;
}

// A Player's whole avatar in a Game, from the Lobby to its result (FramedAvatar.tsx). Tapping it opens their sheet
// (PlayerSheet.tsx), and it reaches a little past its edge, so it's easier to hit.
export default function PlayerAvatar({ player, cosmetics, signedIn, aiPlayer, isOwn, ...avatar }: Props) {
  const sheetRef = useRef<HTMLDialogElement>(null);
  // How many times the sheet has been opened, so it asks for the Profile again each time.
  const [opened, setOpened] = useState(0);

  const open = () => {
    sheetRef.current?.showModal();
    setOpened((times) => times + 1);
  };

  return (
    <>
      <button
        type="button"
        className={`relative flex-none cursor-pointer touch-manipulation before:absolute before:-inset-1
          before:content-[''] ${hasFrameArt(cosmetics.profileFrame) ? "" : "rounded-full"}`}
        aria-label={playerSheetMessages.open(avatar.playerName, isOwn)}
        onClick={open}
      >
        <FramedAvatar {...avatar} avatar={cosmetics.avatar} profileFrame={cosmetics.profileFrame} />
      </button>
      <PlayerSheet
        ref={sheetRef}
        player={player}
        opened={opened}
        playerName={avatar.playerName}
        signedIn={signedIn}
        aiPlayer={aiPlayer}
        isOwn={isOwn}
      />
    </>
  );
}
