import { createServer, type Server as HttpServer } from "node:http";

import { economyConfig, type EconomyConfig, type Prize } from "@ludo/shared";
import express from "express";
import { Server } from "socket.io";

import { createMemoryAccountStore, type AccountStore } from "./account-store.js";
import type { Config } from "./config.js";
import { handleDebugGames } from "./debug-games.js";
import { createGameNotifier } from "./game-notifier.js";
import { createGameService, type Clock, type RandomInt } from "./game-service.js";
import { createMemoryGameResultStore, type GameResultStore } from "./game-results.js";
import { handleGameSockets, type GameIo } from "./game-sockets.js";
import { createMemoryGameStore } from "./game-store.js";
import { identifyPlayers } from "./identity.js";
import { createAiPlayers } from "./mcp/ai-players.js";
import { handleGameMcp } from "./mcp/game-mcp.js";
import type { CheckSession } from "./sessions.js";

export interface GameServer {
  httpServer: HttpServer;
  io: GameIo;
}

export interface GameServerOptions {
  /**
   * Where the result of each finished Game is kept: Postgres in production. Kept in memory, for as long as the server
   * runs, unless it's given.
   */
  gameResults?: GameResultStore;
  /**
   * Checks a Player's Session, made by `accounts`: in the shared database in production, and a fake in tests. Without
   * it, every Player is a Guest.
   */
  checkSession?: CheckSession;
  /**
   * What Ludo keeps of the Accounts it has seen, and their settings: Postgres in production. Kept in memory, for as long
   * as the server runs, unless it's given.
   */
  accounts?: AccountStore;
  /** Every amount, cap and reset time Coins and XP are paid by: Ludo's own unless it's given, as tests do. */
  economy?: EconomyConfig;
  /** Makes every random choice, such as Game codes. Tests replace it to make them predictable. */
  randomInt?: RandomInt;
  /**
   * Says when each Game is created and saved, and when Coins and XP are paid. Tests replace it to make the times
   * predictable.
   */
  now?: Clock;
  /** How long, in milliseconds, an AI Player's `wait_for_turn` waits before saying to call it again. */
  waitForTurnTimeout?: number;
  /** How long, in milliseconds, an MCP session can go without a request open before the server closes it. */
  sessionIdleTimeout?: number;
  /**
   * How long, in milliseconds, an AI Player can go without a tool call using its Player key before it's Away, and
   * Leaves a Game in the Lobby.
   */
  aiPlayerIdleTimeout?: number;
  /**
   * Whether an AI Player waits for each Roll and Move to play out on every screen before it Rolls or Moves, as it
   * does unless this is false (ADR-0008). Tests turn it off to run quickly.
   */
  paceAiPlayers?: boolean;
}

export const createGameServer = (config: Config, options: GameServerOptions = {}): GameServer => {
  const app = express();
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const httpServer = createServer(app);
  const io: GameIo = new Server(httpServer, {
    cors: { origin: config.webOrigins, credentials: true },
    // A tab whose connection drops without closing, such as on a phone that loses signal, is noticed within
    // pingInterval + pingTimeout, and only then are the others shown that its Player is Away. Socket.IO's defaults
    // would take up to 45 seconds.
    pingInterval: 5000,
    pingTimeout: 5000,
  });
  const accounts = options.accounts ?? createMemoryAccountStore();
  const economy = options.economy ?? economyConfig;
  const now = options.now ?? (() => new Date());
  identifyPlayers(io, {
    sessionCookieName: config.sessionCookieName,
    checkSession: options.checkSession,
    markSeen: (accountId, claimGame) => accounts.markSeen(accountId, signUpBonusFor(claimGame, economy), now()),
  });
  io.on("connection", (socket) => {
    // Every command expects a reply. One sent without a callback for it would crash the server when answered,
    // so it's dropped here instead.
    socket.use((packet, next) => {
      if (typeof packet.at(-1) === "function") next();
    });
  });
  const notifier = createGameNotifier();
  const gameService = createGameService(
    createMemoryGameStore(),
    options.gameResults ?? createMemoryGameResultStore(),
    accounts,
    notifier,
    options.randomInt,
    now,
    economy,
  );
  // Long enough for a Game that stalls until the Player tells the AI to carry on (ADR-0008).
  const aiPlayers = createAiPlayers(gameService, notifier, options.aiPlayerIdleTimeout ?? 15 * 60_000);
  const { isAway } = handleGameSockets(io, gameService, notifier, aiPlayers.isConnected, accounts);
  handleDebugGames(app, gameService, isAway);
  handleGameMcp(app, gameService, notifier, aiPlayers, isAway, config.webAppUrl, {
    waitForTurn: options.waitForTurnTimeout ?? 30_000,
    sessionIdle: options.sessionIdleTimeout ?? 15 * 60_000,
    paceAiPlayers: options.paceAiPlayers ?? true,
  });

  return { httpServer, io };
};

/**
 * The Sign-up bonus for an Account Ludo is seeing for the first time, with the claim's extra if it was created to claim
 * the Game just finished (ADR-0012): one entry in its ledger, outside the Coin cap.
 */
const signUpBonusFor = (claimGame: boolean, { signUpBonus, claimExtra }: EconomyConfig): Prize => {
  if (!claimGame) return signUpBonus;
  return { coins: signUpBonus.coins + claimExtra.coins, xp: signUpBonus.xp + claimExtra.xp };
};
