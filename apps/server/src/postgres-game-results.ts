// The result store in Postgres, in the `ludo` schema's `game_results`, `game_result_players` and `game_leaves` tables.
import type { GameMode, Seat } from "@ludo/shared";
import type pg from "pg";

import { noStats, type GameResult, type GameResultStore, type PlayerResult } from "./game-results.js";
import type { JoinedVia } from "./game-store.js";

interface ResultRow {
  game_id: string;
  mode: GameMode;
  turns_played: number;
  rounds: number | null;
  counts: boolean;
  ended_at: Date;
}

interface PlayerRow {
  seat: Seat;
  joined_via: JoinedVia;
  account_id: string | null;
  standing: number;
  captures: number;
  tokens_home: number;
  has_left: boolean;
}

export const createPostgresGameResultStore = (pool: pg.Pool): GameResultStore => {
  return {
    save: async (result) => {
      // A transaction, so a result is kept with all its Players or not at all. The Game's ID is the table's primary
      // key, so a second result for it is refused.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO game_results (game_id, mode, turns_played, rounds, counts, ended_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [result.gameId, result.mode, result.turnsPlayed, result.rounds, result.counts, result.endedAt],
        );
        for (const player of result.players) {
          await client.query(
            `INSERT INTO game_result_players
               (game_id, seat, joined_via, account_id, standing, captures, tokens_home, has_left)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              result.gameId,
              player.seat,
              player.joinedVia,
              player.accountId,
              player.standing,
              player.captures,
              player.tokensHome,
              player.left,
            ],
          );
        }
        await client.query("COMMIT");
        client.release();
      } catch (error) {
        // A connection that broke can't roll back, and that failure would hide why the result wasn't kept. Releasing
        // it with the error closes it, rather than lending it to the next query.
        await client.query("ROLLBACK").catch(() => {});
        client.release(error instanceof Error ? error : true);
        throw error;
      }
    },
    findResult: async (gameId) => {
      const { rows: [row] } = await pool.query<ResultRow>(
        "SELECT game_id, mode, turns_played, rounds, counts, ended_at FROM game_results WHERE game_id = $1",
        [gameId],
      );
      if (!row) return undefined;
      const { rows } = await pool.query<PlayerRow>(
        `SELECT seat, joined_via, account_id, standing, captures, tokens_home, has_left
         FROM game_result_players WHERE game_id = $1 ORDER BY seat`,
        [gameId],
      );
      return fromRows(row, rows);
    },
    findStats: async (accountId) => {
      // `count` and `sum` give bigints, which pg returns as text, as they can be too big for a JavaScript number.
      // FILTER counts only the rows its WHERE picks out, as MySQL's SUM(IF(...)) would.
      const { rows } = await pool.query<ModeStatsRow>(
        `SELECT game_results.mode,
           count(*)::integer AS played,
           count(*) FILTER (WHERE standing = 1)::integer AS won,
           sum(captures)::integer AS captures,
           sum(tokens_home)::integer AS tokens_home
         FROM game_result_players JOIN game_results USING (game_id)
         WHERE account_id = $1 AND game_results.counts
         GROUP BY game_results.mode`,
        [accountId],
      );
      const stats = noStats();
      for (const row of rows) {
        stats[row.mode] = { played: row.played, won: row.won, captures: row.captures, tokensHome: row.tokens_home };
      }
      return stats;
    },
    findRivals: async (accountId, limit) => {
      const { rows } = await pool.query<RivalRow>(
        `${recordsAgainst}
         GROUP BY rival.account_id
         ORDER BY count(*) DESC, max(game_results.ended_at) DESC, rival.account_id
         LIMIT $2`,
        [accountId, limit],
      );
      return rows.map((row) => ({ accountId: row.account_id, wins: row.wins, losses: row.losses }));
    },
    findRecord: async (accountId, otherAccountId) => {
      const { rows: [row] } = await pool.query<RivalRow>(
        `${recordsAgainst} AND rival.account_id = $2 GROUP BY rival.account_id`,
        [accountId, otherAccountId],
      );
      return { wins: row?.wins ?? 0, losses: row?.losses ?? 0 };
    },
    findResultsThatCount: async (accountId) => {
      // A row for each Player, with their Game's columns on it, so each Game's rows come one after the other.
      const { rows } = await pool.query<ResultRow & PlayerRow>(
        `SELECT game_id, mode, turns_played, rounds, counts, ended_at,
           seat, joined_via, account_id, standing, captures, tokens_home, has_left
         FROM game_results JOIN game_result_players USING (game_id)
         WHERE counts AND game_id IN (SELECT game_id FROM game_result_players WHERE account_id = $1)
         ORDER BY ended_at, game_id, seat`,
        [accountId],
      );
      return [...Map.groupBy(rows, (row) => row.game_id).values()].flatMap((players) => {
        return players[0] ? fromRows(players[0], players) : [];
      });
    },
    saveLeave: async ({ gameId, accountId, mode, leftAt }) => {
      await pool.query(
        "INSERT INTO game_leaves (game_id, account_id, mode, left_at) VALUES ($1, $2, $3, $4)",
        [gameId, accountId, mode, leftAt],
      );
    },
    findLeaves: async (accountId) => {
      const { rows } = await pool.query<{ game_id: string; mode: GameMode; left_at: Date }>(
        "SELECT game_id, mode, left_at FROM game_leaves WHERE account_id = $1 ORDER BY left_at, game_id",
        [accountId],
      );
      return rows.map((row) => ({ gameId: row.game_id, accountId, mode: row.mode, leftAt: row.left_at.toISOString() }));
    },
  };
};

/**
 * The Account with ID `$1`'s rows, each beside every other Account's row on the same result, as `rival`, ready to be
 * grouped by Rival into the Account's record against each: a win for each result it won, and a loss for each the Rival
 * won. A Guest's or an AI Player's row has no Account, so it's never a Rival.
 */
const recordsAgainst = `
  SELECT rival.account_id,
    count(*) FILTER (WHERE own.standing = 1)::integer AS wins,
    count(*) FILTER (WHERE rival.standing = 1)::integer AS losses
  FROM game_result_players own
  JOIN game_result_players rival ON rival.game_id = own.game_id AND rival.account_id <> own.account_id
  JOIN game_results ON game_results.game_id = own.game_id
  WHERE own.account_id = $1 AND game_results.counts`;

interface ModeStatsRow {
  mode: GameMode;
  played: number;
  won: number;
  captures: number;
  tokens_home: number;
}

interface RivalRow {
  account_id: string;
  wins: number;
  losses: number;
}

/** The result kept in these rows, of the Game and of each of its Players. */
const fromRows = (row: ResultRow, players: PlayerRow[]): GameResult => {
  return {
    gameId: row.game_id,
    mode: row.mode,
    turnsPlayed: row.turns_played,
    rounds: row.rounds,
    counts: row.counts,
    endedAt: row.ended_at.toISOString(),
    players: players.map(fromPlayerRow),
  };
};

const fromPlayerRow = (row: PlayerRow): PlayerResult => {
  return {
    seat: row.seat,
    joinedVia: row.joined_via,
    accountId: row.account_id,
    standing: row.standing,
    captures: row.captures,
    tokensHome: row.tokens_home,
    left: row.has_left,
  };
};
