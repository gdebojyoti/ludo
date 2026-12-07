import { useEffect, useState } from "react";
import { LucideProvider } from "lucide-react";
import type { SnapshotBoard } from "@ludo/shared";
import { keepSessionAlive } from "./accounts";
import { track } from "./analytics";
import { BalanceContext } from "./balance";
import BoardScreen from "./BoardScreen";
import CancelledScreen from "./CancelledScreen";
import ComingSoonScreen from "./ComingSoonScreen";
import LeaderboardScreen from "./LeaderboardScreen";
import LobbyScreen from "./LobbyScreen";
import NavBar, { type Tab } from "./NavBar";
import { ProfilesContext } from "./profiles";
import ProfileScreen from "./ProfileScreen";
import ResultScreen from "./ResultScreen";
import SettingsScreen from "./SettingsScreen";
import ServerStatus from "./ServerStatus";
import { useSettings } from "./settings";
import Snowfall from "./Snowfall";
import StartScreen from "./StartScreen";
import { noticeMessages } from "./messages";
import { loadPlayerName, newPlayerName } from "./playerName";
import { purchaseReturnOnLoad, removePurchaseReturnFromAddress } from "./purchaseReturn";
import { useGameServer } from "./useGameServer";
import "./ludo.css";

// The whole game, as one component: run standalone by ../bootstrap.tsx, and exposed to the host app as `ludo/Ludo`.
export default function Ludo() {
  const [playerName, setPlayerName] = useState(loadPlayerName);
  const {
    status,
    account,
    balance,
    game,
    error,
    notice,
    busy,
    gameCodeFromLink,
    createGame,
    joinGame,
    startGame,
    leaveGame,
    roll,
    move,
    backToStart,
    profileRequests,
  } = useGameServer(playerName);
  const noticeMessage = notice && noticeMessages[notice];
  // A Player signed in to an Account plays by its Player name, from Google, which the server enters them by.
  const shownName = account?.playerName ?? playerName;
  // Undefined until the server says.
  const signedIn = account === undefined ? undefined : account !== null;
  // The Account's Coins and XP, which show nothing until they're known.
  const knownBalance = balance ?? undefined;
  // The won Game's Board, once its last Move has played out, so its result can be shown.
  const [playedOutBoard, setPlayedOutBoard] = useState<SnapshotBoard>();
  const { theme } = useSettings();
  // The tab open outside a Game. It's not in the address, which stays as it is. Coming back from paying, it's the
  // Store, where the Player bought from.
  const [tab, setTab] = useState<Tab>(purchaseReturnOnLoad ? "store" : "play");
  // How the payment the Player came back from went, said on the Store until they leave it.
  const [purchaseReturn, setPurchaseReturn] = useState(purchaseReturnOnLoad);

  useEffect(() => {
    keepSessionAlive();
    removePurchaseReturnFromAddress();
  }, []);

  const openTab = (opened: Tab) => {
    setTab(opened);
    setPurchaseReturn(null);
    track("tab_open", { tab: opened });
  };

  const screen = () => {
    if (game?.state === "lobby") {
      return (
        <LobbyScreen
          game={game}
          playerName={shownName}
          disabled={busy}
          notice={noticeMessage}
          error={error}
          onStartGame={startGame}
          onLeaveGame={leaveGame}
        />
      );
    }
    if (game?.state === "won" && game.board && game.board === playedOutBoard) {
      return (
        <ResultScreen
          mode={game.mode}
          board={game.board}
          earnings={game.earnings}
          payout={game.payout}
          onBackToStart={backToStart}
        />
      );
    }
    if (game?.board) {
      return (
        <BoardScreen
          mode={game.mode}
          board={game.board}
          playing={game.state === "playing"}
          disabled={busy}
          notice={noticeMessage}
          error={error}
          onRoll={roll}
          onMove={move}
          onLeaveGame={leaveGame}
          onPlayedOut={() => setPlayedOutBoard(game.board ?? undefined)}
        />
      );
    }
    // Everyone but the Host, who chose it, is told why their Game ended.
    if (game?.state === "cancelled" && !game.isHost) {
      return <CancelledScreen game={game} onBackToStart={backToStart} />;
    }
    // Outside a Game, the tabs, and the open one's screen. The Start screen is shown, logo only, while the server is
    // yet to say whether the Player has an active Game, and the tabs are hidden. It's mounted afresh once it has, so a
    // code from a Join link that didn't work is filled in.
    return (
      <>
        {tabScreen()}
        <NavBar open={tab} hidden={game === undefined} onOpen={openTab} />
      </>
    );
  };

  const tabScreen = () => {
    const back = () => {
      setTab("play");
      setPurchaseReturn(null);
    };
    if (tab === "settings") return <SettingsScreen signedIn={signedIn} onBack={back} />;
    if (tab === "profile") {
      return <ProfileScreen playerName={shownName} signedIn={signedIn} balance={knownBalance} onBack={back} />;
    }
    if (tab === "leaderboard") return <LeaderboardScreen signedIn={signedIn} onBack={back} />;
    if (tab !== "play") return <ComingSoonScreen tab={tab} purchaseReturn={purchaseReturn} onBack={back} />;
    return (
      <StartScreen
        key={game === undefined ? "waiting" : "ready"}
        waiting={game === undefined}
        playerName={shownName}
        avatar={account?.equippedAvatar ?? null}
        profileFrame={account?.equippedProfileFrame ?? null}
        signedIn={signedIn}
        balance={knownBalance}
        disabled={busy}
        error={error}
        initialGameCode={gameCodeFromLink}
        onNewPlayerName={account?.playerName ? undefined : () => setPlayerName(newPlayerName())}
        onCreateGame={createGame}
        onJoinGame={joinGame}
      />
    );
  };

  // The colours and the theme sit on this element, not the page, so the host app's page keeps its own. On screens wider
  // than a phone but narrower than desktop, the game keeps its phone layout, in a channel down the middle. From desktop
  // width (Tailwind's xl, 1280px) on, each screen has its own desktop layout, across the whole window. The Christmas
  // theme's snow falls behind the screen, which is positioned to stay in front of it.
  // Every icon is Lucide's, drawn at this size and with this stroke unless it's given its own.
  return (
    <LucideProvider size={20} strokeWidth={1.75}>
      <div className="min-h-dvh bg-ludo-page-deep font-ludo-ui text-ludo-on-page" data-ludo-theme={theme}>
        <main className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-ludo-page xl:max-w-none">
          <Snowfall />
          <ServerStatus status={status} />
          <BalanceContext value={knownBalance}>
            <ProfilesContext value={profileRequests}>
              <div className="relative flex flex-1 flex-col">{screen()}</div>
            </ProfilesContext>
          </BalanceContext>
        </main>
      </div>
    </LucideProvider>
  );
}
