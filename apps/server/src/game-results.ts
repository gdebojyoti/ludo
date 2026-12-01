// Where the result of each finished Game is kept, for Coins, XP, Profiles and the Leaderboard to be worked out from.
// Live Games stay in memory (ADR-0004), but their results outlive the server, in Postgres. Like the Game store, it's an
// interface, with an in-memory version for the server tests, so they don't need a database.
import {
  gameModes,
  tokensHome,
  type GameMode,
  type ModeStats,
  type PayoutFor,
  type RecordAgainst,
  type Seat,
} from "@ludo/shared";

import type { Game, JoinedVia } from "./game-store.js";
import { standingsAt } from "./snapshot.js";

/** A finished Game, as it's kept once it has been won. */
export interface GameResult {
  /** The ID of the Game. */
  gameId: string;
  mode: GameMode;
  /** How many Turns were played, counting the one the Game ended in. */
  turnsPlayed: number;
  /** When the Game was won, as an ISO 8601 time. */
  endedAt: string;
  /** Each Player who was given a Seat, including those who Left, by Seat. */
  players: PlayerResult[];
}

export interface PlayerResult {
  seat: Seat;
  /** How they created or joined the Game. */
  joinedVia: JoinedVia;
  /**
   * The ID of the Account the server knew them by when the Game ended, or when they Left it; null for a Guest or an AI
   * Player.
   */
  accountId: string | null;
  /** Their Standing, counting from 1: Players who tie share one. */
  standing: number;
  /** How many opponents' Tokens they Captured. */
  captures: number;
  /** How many of their Tokens were Home at the end, or when they Left. */
  tokensHome: number;
  /** Whether they Left the Game during play. */
  left: boolean;
}

export interface GameResultStore {
  /** Keeps the result of a Game that has ended. A second result for the same Game is refused. */
  save: (result: GameResult) => Promise<void>;
  /** The result kept for the Game with this ID, if there is one. */
  findResult: (gameId: string) => Promise<GameResult | undefined>;
  /** The Account's stats in each Game mode, from every result it's on, with none in a Game mode it hasn't played. */
  findStats: (accountId: string) => Promise<Record<GameMode, ModeStats>>;
  /**
   * Up to `limit` of the Account's Rivals: the other Accounts on results it's on, with its record against each. Those
   * it's on the most results with come first, then those it's on the latest result with.
   */
  findRivals: (accountId: string, limit: number) => Promise<Rival[]>;
  /** The Account's record against the other Account, from the results they're both on. */
  findRecord: (accountId: string, otherAccountId: string) => Promise<RecordAgainst>;
}

/** Another Account on results an Account is on, and the Account's record against it. */
export interface Rival extends RecordAgainst {
  accountId: string;
}

/** Stats for each Game mode, all none. */
export const noStats = (): Record<GameMode, ModeStats> => {
  const none = (): ModeStats => ({ played: 0, won: 0, captures: 0, tokensHome: 0 });
  return Object.fromEntries(gameModes.map((mode) => [mode, none()])) as Record<GameMode, ModeStats>;
};

/** The in-memory store, which also lists every result it holds, so a test can check what was kept. */
export interface MemoryGameResultStore extends GameResultStore {
  /** Every result kept, in the order they were saved. */
  results: () => GameResult[];
}

export const createMemoryGameResultStore = (): MemoryGameResultStore => {
  const results = new Map<string, GameResult>();

  return {
    save: async (result) => {
      if (results.has(result.gameId)) throw new Error(`Game ${result.gameId} already has a result`);
      results.set(result.gameId, structuredClone(result));
    },
    findResult: async (gameId) => {
      const result = results.get(gameId);
      return result && structuredClone(result);
    },
    findStats: async (accountId) => {
      const stats = noStats();
      for (const result of results.values()) {
        const player = result.players.find((other) => other.accountId === accountId);
        if (!player) continue;
        const modeStats = stats[result.mode];
        modeStats.played++;
        if (player.standing === 1) modeStats.won++;
        modeStats.captures += player.captures;
        modeStats.tokensHome += player.tokensHome;
      }
      return stats;
    },
    findRivals: async (accountId, limit) => {
      const rivals = new Map<string, Rival & { together: number; lastEndedAt: string }>();
      for (const result of results.values()) {
        const player = result.players.find((other) => other.accountId === accountId);
        if (!player) continue;
        for (const other of result.players) {
          if (other.accountId === null || other.accountId === accountId) continue;
          const rival = rivals.get(other.accountId) ??
            { accountId: other.accountId, wins: 0, losses: 0, together: 0, lastEndedAt: result.endedAt };
          rival.together++;
          if (player.standing === 1) rival.wins++;
          if (other.standing === 1) rival.losses++;
          if (result.endedAt > rival.lastEndedAt) rival.lastEndedAt = result.endedAt;
          rivals.set(other.accountId, rival);
        }
      }
      // As Postgres orders them, then by Account ID, as Postgres does too, so a tie always comes out in one order.
      return [...rivals.values()]
        .sort((one, other) => other.together - one.together ||
          compare(other.lastEndedAt, one.lastEndedAt) ||
          compare(one.accountId, other.accountId))
        .slice(0, limit)
        .map(({ accountId: rivalId, wins, losses }) => ({ accountId: rivalId, wins, losses }));
    },
    findRecord: async (accountId, otherAccountId) => {
      const record = { wins: 0, losses: 0 };
      if (accountId === otherAccountId) return record;
      for (const result of results.values()) {
        const player = result.players.find((other) => other.accountId === accountId);
        const other = result.players.find((another) => another.accountId === otherAccountId);
        if (!player || !other) continue;
        if (player.standing === 1) record.wins++;
        if (other.standing === 1) record.losses++;
      }
      return record;
    },
    results: () => [...results.values()].map((result) => structuredClone(result)),
  };
};

/**
 * Orders two strings by their characters' codes, as Postgres orders UUIDs, and as ISO 8601 times in one format order
 * by time. `localeCompare` would follow a language's rules instead.
 */
export const compare = (one: string, other: string) => (one < other ? -1 : one > other ? 1 : 0);

/**
 * What the Player's payout from the finished Game is worked out from (ADR-0012). They played against humans if at least
 * one other Player joined through the web app, and the Game ended by forfeit if they're the only one who didn't Leave.
 */
export const payoutFor = (result: GameResult, player: PlayerResult): PayoutFor => {
  return {
    mode: result.mode,
    players: result.players.length,
    standing: player.standing,
    left: player.left,
    againstHumans: result.players.some((other) => other.seat !== player.seat && other.joinedVia === "webApp"),
    turnsPlayed: result.turnsPlayed,
    endedByForfeit: result.players.filter((other) => !other.left).length === 1,
    captures: player.captures,
    tokensHome: player.tokensHome,
  };
};

/** The result of a Game that has been won, as of `endedAt`, or undefined if it hasn't been won. */
export const toGameResult = (game: Game, endedAt: string): GameResult | undefined => {
  const { board } = game;
  if (game.state !== "won" || !board) return undefined;
  const seatStandings = standingsAt(board);
  const players = board.seats.flatMap((seat, index): PlayerResult[] => {
    const standing = seatStandings[index];
    // A Seat no Player was given has no Standing.
    if (seat.joinedVia === null || standing === undefined || standing === null) return [];
    const left = seat.leaverName !== null;
    return [{
      seat: index,
      joinedVia: seat.joinedVia,
      accountId: seat.accountId,
      standing,
      captures: seat.captures,
      tokensHome: left ? seat.leaverTokensHome ?? 0 : tokensHome(seat.tokens),
      left,
    }];
  });
  return { gameId: game.id, mode: game.mode, turnsPlayed: board.turnsPlayed, endedAt, players };
};
