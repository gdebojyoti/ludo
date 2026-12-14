import { createServer, type Server as HttpServer } from "node:http";

import {
  achievementConfig,
  economyConfig,
  signUpBonusFor,
  type Achievements,
  type EconomyConfig,
} from "@ludo/shared";
import express from "express";
import { Server } from "socket.io";

import { createMemoryAccountStore, type AccountStore } from "./account-store.js";
import { createAchievements } from "./achievements.js";
import type { Config } from "./config.js";
import { createCosmetics } from "./cosmetics.js";
import { handleDebugGames } from "./debug-games.js";
import { withDevClock, withDevPay } from "./dev-settings.js";
import { createGameNotifier } from "./game-notifier.js";
import { createGameService, type Clock, type RandomInt } from "./game-service.js";
import { createMemoryGameResultStore, type GameResultStore } from "./game-results.js";
import { handleGameSockets, type GameIo } from "./game-sockets.js";
import { createMemoryGameStore } from "./game-store.js";
import { identifyPlayers } from "./identity.js";
import { createAiPlayers } from "./mcp/ai-players.js";
import { handleGameMcp } from "./mcp/game-mcp.js";
import { createPayments } from "./payments.js";
import { createProfiles } from "./profiles.js";
import type { CheckSession, FindAccountNames } from "./sessions.js";
import { handleXsollaPayments, handleXsollaWebhooks, type CallXsolla } from "./xsolla.js";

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
   * Reads Accounts' Google names from `accounts`, for the Rivals on a Profile: in the shared database in production, and
   * a fake in tests. Without it, no Rival has a name.
   */
  findAccountNames?: FindAccountNames;
  /**
   * What Ludo keeps of the Accounts it has seen, and their settings: Postgres in production. Kept in memory, for as long
   * as the server runs, unless it's given.
   */
  accounts?: AccountStore;
  /** Every amount, price, cap and reset time Coins and XP are paid by: Ludo's own unless it's given, as tests do. */
  economy?: EconomyConfig;
  /** The Achievements that Accounts can earn: Ludo's own unless they're given, as tests do. */
  achievements?: Achievements;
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
  /** Makes the calls to Xsolla, the payment gateway (ADR-0021). Tests replace it, so they never reach Xsolla. */
  callXsolla?: CallXsolla;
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
  // The development settings, all off in production, change the Accounts' pay and the clock for everything else.
  const accounts = withDevPay(options.accounts ?? createMemoryAccountStore(), config.devSettings);
  const economy = options.economy ?? economyConfig;
  const now = withDevClock(options.now ?? (() => new Date()), config.devSettings);
  const notifier = createGameNotifier();
  const gameResults = options.gameResults ?? createMemoryGameResultStore();
  const achievements = createAchievements(
    gameResults,
    accounts,
    notifier,
    options.achievements ?? achievementConfig,
    economy,
    now,
  );
  const cosmetics = createCosmetics(accounts, notifier, economy, now);
  identifyPlayers(io, {
    sessionCookieName: config.sessionCookieName,
    checkSession: options.checkSession,
    markSeen: (accountId, claimGame) => accounts.markSeen(accountId, signUpBonusFor(claimGame, economy), economy, now()),
    grantAchievements: achievements.grantOnConnecting,
    findShownTitle: (accountId) => accounts.findShownTitle(accountId),
    loadCosmetics: cosmetics.load,
    grantLevelRewards: cosmetics.grantLevelRewards,
  });
  io.on("connection", (socket) => {
    // Every command expects a reply. One sent without a callback for it would crash the server when answered,
    // so it's dropped here instead.
    socket.use((packet, next) => {
      if (typeof packet.at(-1) === "function") next();
    });
  });
  const findAccountNames = options.findAccountNames ?? (async () => new Map<string, string>());
  const profiles = createProfiles(gameResults, accounts, achievements, cosmetics, findAccountNames, economy, now);
  const gameService = createGameService(
    createMemoryGameStore(),
    gameResults,
    accounts,
    achievements,
    notifier,
    options.randomInt,
    now,
    economy,
  );
  // Long enough for a Game that stalls until the Player tells the AI to carry on (ADR-0008).
  const aiPlayers = createAiPlayers(gameService, notifier, options.aiPlayerIdleTimeout ?? 15 * 60_000);
  const playersNow = handleGameSockets(
    io,
    gameService,
    notifier,
    aiPlayers.isConnected,
    accounts,
    profiles,
    cosmetics,
  );
  handleDebugGames(app, gameService, playersNow);
  handleXsollaPayments(app, {
    webOrigins: config.webOrigins,
    webAppUrl: config.webAppUrl,
    sessionCookieName: config.sessionCookieName,
    checkSession: options.checkSession,
    xsolla: config.xsolla ?? null,
    callXsolla: options.callXsolla ?? fetch,
  });
  handleXsollaWebhooks(app, config.xsollaWebhookSecret ?? null, createPayments(accounts, notifier, economy, now));
  handleGameMcp(app, gameService, notifier, aiPlayers, playersNow, config.webAppUrl, {
    waitForTurn: options.waitForTurnTimeout ?? 30_000,
    sessionIdle: options.sessionIdleTimeout ?? 15 * 60_000,
    paceAiPlayers: options.paceAiPlayers ?? true,
  });

  return { httpServer, io };
};
