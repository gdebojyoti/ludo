import { useEffect, useRef, useState } from "react";
import {
  gameCodeLength,
  type AccountSnapshot,
  type Acknowledgement,
  type GameMode,
  type GameSnapshot,
  type Prize,
} from "@ludo/shared";
import { track } from "./analytics";
import { closingPage, enteringGame, leavingGame, returnedToPage, sawGame } from "./gameAnalytics";
import { gameCodeInAddress, isGameCode, removeJoinLinkFromAddress } from "./joinLink";
import { rejectionMessages, startMessages } from "./messages";
import type { ProfileRequests } from "./profiles";
import { followAccount } from "./settings";
import { connectToServer, type GameSocket } from "./socket";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

/** Something that happened without the Player doing it, shown until they act again: they opened a Join link while
 * already in a Game. */
export type Notice = "alreadyInGame";

/** How long, in milliseconds, a request for a Profile waits for the server's answer. */
const profileTimeout = 10_000;

/** Whether a Game has ended, won or cancelled, so it's shown until the Player goes back to the start. */
const isOver = (game: GameSnapshot) => game.state === "won" || game.state === "cancelled";

// The connection to the server, the Account the browser is signed in to, with its Coins and XP, and the latest snapshot
// of the Player's Game.
// The web app holds no game logic: it shows what the server last sent, and sends commands, with this Player name where
// they need one, which the server replaces with the Account's own.
export const useGameServer = (playerName: string) => {
  const socketRef = useRef<GameSocket>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  // Undefined until the server has said whether the Player has an active Game; null if they don't.
  const [game, setGame] = useState<GameSnapshot | null>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  // The code from a Join link that didn't work, filled in on the start screen so it can be fixed by hand.
  const [gameCodeFromLink, setGameCodeFromLink] = useState("");
  // Undefined until the server has said whether the browser is signed in to an Account; null for a Guest.
  const [account, setAccount] = useState<AccountSnapshot | null>();
  // The Account's Coin balance and all its XP. Undefined until the server has sent them; null for a Guest, or if the
  // server couldn't read them.
  const [balance, setBalance] = useState<Prize | null>();
  // Read when a command is sent, so picking a new Player name doesn't reconnect.
  const playerNameRef = useRef(playerName);

  // Read as each connection opens, so a Rejoin while a Game that has ended is shown is sent it again.
  const gameRef = useRef(game);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    const socket = connectToServer(() => !!gameRef.current && isOver(gameRef.current));
    socketRef.current = socket;
    // How many snapshots of the Player's Game the server has sent, so a reply that arrives after one can tell it's
    // out of date.
    let gamesReceived = 0;
    socket.on("connect", () => {
      socket.emit("ping", () => setStatus("connected"));
    });
    socket.on("disconnect", () => setStatus("disconnected"));
    socket.on("connect_error", () => setStatus("disconnected"));
    // Sent as each connection opens, and again when the Account's settings change on any browser.
    socket.on("account", (account) => {
      setAccount(account);
      if (!account) setBalance(null);
      // A change the server refuses, such as one sent just as the browser signed out on another game, stays in this
      // browser only.
      const send = (changed: AccountSnapshot["settings"]) => socket.emit("changeSettings", changed, () => {});
      followAccount(account?.settings ?? {}, account && send);
    });
    // Sent to an Account as each connection opens, after the Account, and again when a Game pays it, on any browser.
    socket.on("balance", setBalance);
    socket.on("game", (game) => {
      gamesReceived++;
      // A Join link still in the address hasn't been used, as it's taken out before joining.
      if (gameCodeInAddress() !== null) {
        setNotice("alreadyInGame");
        removeJoinLinkFromAddress();
      }
      sawGame(game);
      setGame(game);
    });
    socket.on("noActiveGame", async () => {
      // A Join link is used once. The start screen waits for the reply, so it doesn't flash up before the Lobby.
      const gameCode = gameCodeInAddress();
      // A tab that reconnects while showing a Game that's over is sent it again, but this, if the server no longer has
      // it, such as after a restart. Its result stays up until the Player goes back to the start.
      if (gameCode === null) {
        sawGame(null);
        return setGame((shown) => (shown && isOver(shown) ? shown : null));
      }
      removeJoinLinkFromAddress();
      if (isGameCode(gameCode)) {
        const gamesBefore = gamesReceived;
        const entered = enteringGame();
        // No reply if the connection drops first. If the server joined the Game anyway, it sends it when the
        // connection comes back.
        const reply = await socket.emitWithAck("joinGame", gameCode, playerNameRef.current).catch(() => undefined);
        if (reply?.ok) {
          sawGame(reply.game);
          entered();
          track("game_joined", { via: "link" });
          return setGame(reply.game);
        }
        entered();
        // A Game of the Player's own arrived meanwhile, such as one they created in another tab.
        if (gamesReceived !== gamesBefore) return;
        setError(reply ? rejectionMessages[reply.reason] : startMessages.joinLinkNoReply);
      } else setError(startMessages.invalidJoinLink);
      setGameCodeFromLink(gameCode.replace(/\D/g, "").slice(0, gameCodeLength));
      sawGame(null);
      setGame(null);
    });

    // A Player who navigates away from the game counts as gone until they come back; one who only switches tabs
    // does not. The browser may keep the page in its back/forward cache with the connection frozen but not closed,
    // so without this the other Players would see them as online until they returned.
    const leavePage = () => {
      closingPage();
      socket.disconnect();
    };
    const returnToPage = (event: PageTransitionEvent) => {
      // Only a page restored from the back/forward cache comes back with its old, closed connection.
      if (!event.persisted) return;
      returnedToPage();
      setStatus("connecting");
      socket.connect();
    };
    window.addEventListener("pagehide", leavePage);
    window.addEventListener("pageshow", returnToPage);

    return () => {
      window.removeEventListener("pagehide", leavePage);
      window.removeEventListener("pageshow", returnToPage);
      followAccount({}, null);
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const send = async <Result extends object>(command: (socket: GameSocket) => Promise<Acknowledgement<Result>>) => {
    const socket = socketRef.current;
    if (!socket) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    setGameCodeFromLink("");
    try {
      const reply = await command(socket);
      if (!reply.ok) setError(rejectionMessages[reply.reason]);
      return reply;
    } finally {
      setBusy(false);
    }
  };

  // Sends a command that puts the Player in a Game, and shows the Game from its reply. Then sends the event that says
  // so.
  const enterGame = async (
    command: (socket: GameSocket) => Promise<Acknowledgement<{ game: GameSnapshot }>>,
    onEntered: () => void,
  ) => {
    const entered = enteringGame();
    try {
      const reply = await send(command);
      if (!reply?.ok) return;
      sawGame(reply.game);
      setGame(reply.game);
      onEntered();
    } finally {
      entered();
    }
  };

  const createGame = (mode: GameMode) => enterGame(
    (socket) => socket.emitWithAck("createGame", playerNameRef.current, mode),
    () => track("game_created", { mode }),
  );

  // By a Game code typed in. A Join link joins by itself as soon as it's opened, above.
  const joinGame = (gameCode: string) => enterGame(
    (socket) => socket.emitWithAck("joinGame", gameCode, playerNameRef.current),
    () => track("game_joined", { via: "code" }),
  );

  // On success the server sends every Player the started Game.
  const startGame = () => send((socket) => socket.emitWithAck("startGame"));

  // On success the server sends a Host who Leaves the Lobby the cancelled Game. Any other Leaver, in the Lobby or in
  // play, is sent that they have no active Game. Either goes back to the start screen.
  const leaveGame = async () => {
    const left = leavingGame(game);
    const reply = await send((socket) => socket.emitWithAck("leaveGame"));
    if (reply?.ok) left();
  };

  // On success the server sends every Player the Game with the Roll, and the Turn passed if no Token can Move by it.
  const roll = () => send((socket) => socket.emitWithAck("roll"));

  // On success the server sends every Player the Game with the Move made and the Turn passed, or the Game won.
  const move = (token: number) => send((socket) => socket.emitWithAck("move", token));

  // Made once, as they only read the socket when they're called, so what they're handed to doesn't redraw. Each gives up
  // if no answer has come in time, such as while the server is away.
  const [profileRequests] = useState((): ProfileRequests => ({
    playerProfile: async (player) => {
      const asking = socketRef.current?.timeout(profileTimeout).emitWithAck("playerProfile", player);
      const reply = await asking?.catch(() => undefined);
      return reply?.ok ? reply.profile : undefined;
    },
    ownProfile: async () => {
      const reply = await socketRef.current?.timeout(profileTimeout).emitWithAck("ownProfile").catch(() => undefined);
      return reply?.ok ? reply.profile : undefined;
    },
    leaderboard: async () => {
      const reply = await socketRef.current?.timeout(profileTimeout).emitWithAck("leaderboard").catch(() => undefined);
      return reply?.ok ? reply.leaderboard : undefined;
    },
    locker: async () => {
      const reply = await socketRef.current?.timeout(profileTimeout).emitWithAck("locker").catch(() => undefined);
      return reply?.ok ? reply.locker : undefined;
    },
    equipCosmetic: async (slot, cosmeticId) => {
      const asking = socketRef.current?.timeout(profileTimeout).emitWithAck("equipCosmetic", slot, cosmeticId);
      return (await asking?.catch(() => undefined))?.ok === true;
    },
    showTitle: async (titleId) => {
      const asking = socketRef.current?.timeout(profileTimeout).emitWithAck("showTitle", titleId);
      return (await asking?.catch(() => undefined))?.ok === true;
    },
  }));

  // The server freed the Player when their Game ended, so going back to the start screen needs no command.
  const backToStart = () => {
    if (game) track("back_to_start", { from: game.state === "won" ? "result" : "cancelled" });
    setError(undefined);
    setNotice(undefined);
    sawGame(null);
    setGame(null);
  };

  return {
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
  };
};
