// Where the result of each finished Game is kept, for Coins, XP, Profiles and the Leaderboard to be worked out from.
// Live Games stay in memory (ADR-0004), but their results outlive the server, in Postgres. Like the Game store, it's an
// interface, with an in-memory version for the server tests, so they don't need a database.
import {
  endedTooSoon,
  gameModes,
  tokensHome,
  type EconomyConfig,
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
  /**
   * How many Rounds were played: the winner's own Turns, counting the one the Game ended in. Null for a Game kept before
   * Rounds were counted (ADR-0018).
   */
  rounds: number | null;
  /**
   * Whether it counts towards stats, Rivals, Streaks and Achievements (ADR-0018), decided once, as it ended: unless it
   * was won by forfeit too soon, or fewer than two of its Players joined through the web app.
   */
  counts: boolean;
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

/** An Account Leaving a Game during play, which ends its Streak then, however the Game turns out (ADR-0018). */
export interface GameLeave {
  gameId: string;
  accountId: string;
  mode: GameMode;
  /** When it Left, as an ISO 8601 time. */
  leftAt: string;
}

export interface GameResultStore {
  /** Keeps the result of a Game that has ended. A second result for the same Game is refused. */
  save: (result: GameResult) => Promise<void>;
  /** The result kept for the Game with this ID, if there is one. */
  findResult: (gameId: string) => Promise<GameResult | undefined>;
  /**
   * The Account's stats in each Game mode, from every result it's on that counts, with none in a Game mode it hasn't
   * played.
   */
  findStats: (accountId: string) => Promise<Record<GameMode, ModeStats>>;
  /**
   * Up to `limit` of the Account's Rivals: the other Accounts on results it's on that count, with its record against
   * each. Those it's on the most such results with come first, then those it's on the latest one with.
   */
  findRivals: (accountId: string, limit: number) => Promise<Rival[]>;
  /** The Account's record against the other Account, from the results they're both on that count. */
  findRecord: (accountId: string, otherAccountId: string) => Promise<RecordAgainst>;
  /** Every result the Account is on that counts, the first Game to end first. */
  findResultsThatCount: (accountId: string) => Promise<GameResult[]>;
  /** Keeps an Account Leaving a Game, which may not have a result yet, or ever. */
  saveLeave: (leave: GameLeave) => Promise<void>;
  /** Every time the Account Left a Game, the first first. */
  findLeaves: (accountId: string) => Promise<GameLeave[]>;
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
  const leaves: GameLeave[] = [];

  /** The results that count (ADR-0018). */
  const counted = () => [...results.values()].filter((result) => result.counts);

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
      for (const result of counted()) {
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
      for (const result of counted()) {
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
      for (const result of counted()) {
        const player = result.players.find((other) => other.accountId === accountId);
        const other = result.players.find((another) => another.accountId === otherAccountId);
        if (!player || !other) continue;
        if (player.standing === 1) record.wins++;
        if (other.standing === 1) record.losses++;
      }
      return record;
    },
    findResultsThatCount: async (accountId) => {
      // As Postgres orders them, then by the Game's ID, as Postgres does too, so a tie always comes out in one order.
      return counted()
        .filter((result) => result.players.some((player) => player.accountId === accountId))
        .sort((one, other) => compare(one.endedAt, other.endedAt) || compare(one.gameId, other.gameId))
        .map((result) => structuredClone(result));
    },
    saveLeave: async (leave) => {
      leaves.push({ ...leave });
    },
    findLeaves: async (accountId) => {
      return leaves
        .filter((leave) => leave.accountId === accountId)
        .sort((one, other) => compare(one.leftAt, other.leftAt) || compare(one.gameId, other.gameId))
        .map((leave) => ({ ...leave }));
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
export const payoutFor = (result: EndedGameResult, player: PlayerResult): PayoutFor => {
  return {
    mode: result.mode,
    players: result.players.length,
    standing: player.standing,
    left: player.left,
    againstHumans: result.players.some((other) => other.seat !== player.seat && other.joinedVia === "webApp"),
    rounds: result.rounds,
    endedByForfeit: endedByForfeit(result.players),
    captures: player.captures,
    tokensHome: player.tokensHome,
  };
};

/** The result of a Game as it ends, which always has its Rounds. */
export type EndedGameResult = GameResult & { rounds: number };

/**
 * Whether at least two of a Game's Players, or of the Seats given to them, joined through the web app. A Game against only
 * AI Players counts for nothing (ADR-0018).
 */
export const isBetweenHumans = (players: Array<{ joinedVia: JoinedVia | null }>) => {
  return players.filter(({ joinedVia }) => joinedVia === "webApp").length >= 2;
};

/** Whether the Game was won by every other Player Leaving: only the winner didn't. */
export const endedByForfeit = (players: PlayerResult[]) => players.filter((player) => !player.left).length === 1;

/**
 * The result of a Game that has been won, as of `endedAt`, or undefined if it hasn't been won, with whether it counts
 * (ADR-0018) decided by `economy` as it is now.
 */
export const toGameResult = (game: Game, endedAt: string, economy: EconomyConfig): EndedGameResult | undefined => {
  const { board } = game;
  if (game.state !== "won" || !board || board.winner === null) return undefined;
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
  const { mode } = game;
  const rounds = board.seats[board.winner]?.turns ?? 0;
  const tooSoon = endedTooSoon({ mode, endedByForfeit: endedByForfeit(players), rounds }, economy);
  const counts = !tooSoon && isBetweenHumans(players);
  return { gameId: game.id, mode, turnsPlayed: board.turnsPlayed, rounds, counts, endedAt, players };
};
