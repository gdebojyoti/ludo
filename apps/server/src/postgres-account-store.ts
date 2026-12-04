// The Account store in Postgres, in the `ludo` schema's `seen_accounts`, `account_settings`, `ledger` and `account_titles`
// tables.
import { isTitleId, type Prize, type Settings } from "@ludo/shared";
import type pg from "pg";

import { capped, recorded, type AccountStore, type LeaderboardPlace, type LedgerEntry } from "./account-store.js";

interface LedgerRow {
  coins: number;
  xp: number;
  source: LedgerEntry["source"];
  game_id: string | null;
  against_humans: boolean | null;
  created_at: Date;
}

interface LeaderboardRow {
  account_id: string;
  profile_ref: string;
  place: number;
  week_xp: number;
  /** Where the Leaderboard lists it, from 1, with no two the same. */
  listed_order: number;
  xp: number;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const createPostgresAccountStore = (pool: pg.Pool): AccountStore => {
  return {
    markSeen: (accountId, signUpBonus, at) => inTransaction(pool, async (client) => {
      // The Account ID is the primary key, so of two inserts at the same moment, only one adds a row, and only it
      // returns one. The other waits for its transaction to end first.
      const { rowCount } = await client.query(
        "INSERT INTO seen_accounts (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING RETURNING account_id",
        [accountId],
      );
      if (rowCount !== 1) return false;
      await client.query(
        "INSERT INTO ledger (account_id, coins, xp, source, created_at) VALUES ($1, $2, $3, 'signUpBonus', $4)",
        [accountId, signUpBonus.coins, signUpBonus.xp, at],
      );
      return true;
    }),
    findSettings: async (accountId) => {
      const { rows: [row] } = await pool.query<{ settings: Partial<Settings> }>(
        "SELECT settings FROM account_settings WHERE account_id = $1",
        [accountId],
      );
      return row?.settings ?? {};
    },
    changeSettings: async (accountId, changed) => {
      // `||` merges two JSON objects, the right one's keys winning, as PHP's array_merge() does. It's done in the one
      // statement, so two changes at the same moment are each merged into what the other left.
      const { rows: [row] } = await pool.query<{ settings: Partial<Settings> }>(
        `INSERT INTO account_settings (account_id, settings) VALUES ($1, $2)
         ON CONFLICT (account_id) DO UPDATE SET settings = account_settings.settings || EXCLUDED.settings
         RETURNING settings`,
        [accountId, changed],
      );
      return row?.settings ?? {};
    },
    payForGame: (pay, cap) => inTransaction(pool, async (client) => {
      // A lock on the Account until the transaction ends, so a second Game paid at the same moment waits, and then counts
      // this one's Coins towards the cap. Postgres keys such a lock by a number, worked out here from the Account's ID.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [pay.accountId]);
      const { rows: [row] } = await client.query<{ earned: number }>(
        `SELECT coalesce(sum(coins), 0)::integer AS earned FROM ledger
         WHERE account_id = $1 AND source = 'game' AND created_at >= $2`,
        [pay.accountId, cap.since],
      );
      const earnedToday = row?.earned ?? 0;
      // Paid already, by a try whose answer was lost.
      const { rows: [paid] } = await client.query<{ coins: number; xp: number }>(
        "SELECT coins, xp FROM ledger WHERE account_id = $1 AND source = 'game' AND game_id = $2",
        [pay.accountId, pay.gameId],
      );
      if (paid) {
        return { ...recorded(pay, paid, earnedToday, cap.coins), balance: await balanceOf(client, pay.accountId) };
      }
      const earnings = capped(pay, earnedToday, cap.coins);
      if (earnings.coins > 0 || earnings.xp > 0) {
        await client.query(
          `INSERT INTO ledger (account_id, coins, xp, source, game_id, against_humans, created_at)
           VALUES ($1, $2, $3, 'game', $4, $5, $6)`,
          [pay.accountId, earnings.coins, earnings.xp, pay.gameId, pay.againstHumans, pay.at],
        );
      }
      // Read in the transaction, under the lock, so it has this Game's row, and no Game's paid after it.
      return { ...earnings, balance: await balanceOf(client, pay.accountId) };
    }),
    findLedger: async (accountId) => {
      const { rows } = await pool.query<LedgerRow>(
        `SELECT coins, xp, source, game_id, against_humans, created_at FROM ledger
         WHERE account_id = $1 ORDER BY created_at, id`,
        [accountId],
      );
      return rows.map(fromLedgerRow);
    },
    findBalance: (accountId) => balanceOf(pool, accountId),
    findLeaderboard: async (since, size, viewerAccountId) => {
      // `week` adds up each Account's XP from Games against humans since the week started, with when it reached it, its
      // latest row's time. Only rows with XP are read, so a Game that paid only Coins doesn't make it look later.
      // `rank()` gives Accounts on the same XP one place and skips the places they'd have had, as Standings do, and
      // `row_number()` numbers them one after the other, the first to reach their XP first. Only the rows the
      // Leaderboard sends are read on, to add up all their XP for their Levels.
      const { rows } = await pool.query<LeaderboardRow>(
        `WITH week AS (
           SELECT account_id, sum(xp)::integer AS week_xp, max(created_at) AS reached_at FROM ledger
           WHERE source = 'game' AND against_humans AND xp > 0 AND created_at >= $1
           GROUP BY account_id
         ), listed AS (
           SELECT account_id, profile_ref, week_xp,
             rank() OVER (ORDER BY week_xp DESC)::integer AS place,
             row_number() OVER (ORDER BY week_xp DESC, reached_at, account_id)::integer AS listed_order
           FROM week JOIN seen_accounts USING (account_id)
         )
         SELECT account_id, profile_ref, place, week_xp, listed_order,
           (SELECT coalesce(sum(xp), 0)::integer FROM ledger WHERE ledger.account_id = listed.account_id) AS xp
         FROM listed WHERE listed_order <= $2 OR account_id = $3::uuid
         ORDER BY listed_order`,
        [since, size, viewerAccountId],
      );
      const place = (row: LeaderboardRow): LeaderboardPlace => {
        const { place: rowPlace, xp } = row;
        return { accountId: row.account_id, profileRef: row.profile_ref, place: rowPlace, weekXp: row.week_xp, xp };
      };
      const own = rows.find((row) => row.account_id === viewerAccountId);
      return { top: rows.filter((row) => row.listed_order <= size).map(place), own: own ? place(own) : null };
    },
    findAccountByProfileRef: async (profileRef) => {
      // Anything that isn't a UUID can't be a Profile ref, and Postgres would refuse to compare it with one.
      if (!uuidPattern.test(profileRef)) return null;
      const { rows: [row] } = await pool.query<{ account_id: string }>(
        "SELECT account_id FROM seen_accounts WHERE profile_ref = $1",
        [profileRef],
      );
      return row?.account_id ?? null;
    },
    findShownTitle: async (accountId) => {
      const { rows } = await pool.query<{ title_id: string }>(
        "SELECT title_id FROM account_titles WHERE account_id = $1 ORDER BY given_at DESC, title_id",
        [accountId],
      );
      // A Title dropped from the config stays in the table, but is no longer shown.
      return rows.map((row) => row.title_id).find(isTitleId) ?? null;
    },
    giveTitle: (accountId, titleId, exclusive, at) => inTransaction(pool, async (client) => {
      // A lock on the Title until the transaction ends, so of two gives of it at the same moment, the second sees the
      // first's row, and an exclusive Title can't end up with two holders.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [`title:${titleId}`]);
      const { rowCount: seenCount } = await client.query(
        "SELECT 1 FROM seen_accounts WHERE account_id = $1",
        [accountId],
      );
      if (seenCount !== 1) return "notSeen";
      const { rows: holders } = await client.query<{ account_id: string }>(
        "SELECT account_id FROM account_titles WHERE title_id = $1",
        [titleId],
      );
      if (holders.some((holder) => holder.account_id === accountId)) return "alreadyHeld";
      if (exclusive && holders.length > 0) return "heldByAnother";
      await client.query(
        "INSERT INTO account_titles (account_id, title_id, source, given_at) VALUES ($1, $2, 'given', $3)",
        [accountId, titleId, at],
      );
      return "given";
    }),
    takeBackTitle: async (accountId, titleId) => {
      const { rowCount } = await pool.query(
        "DELETE FROM account_titles WHERE account_id = $1 AND title_id = $2 AND source = 'given'",
        [accountId, titleId],
      );
      return rowCount === 1;
    },
  };
};

/** The Account's Coin balance and all its XP, read through the pool, or through one connection in a transaction. */
const balanceOf = async (db: pg.Pool | pg.PoolClient, accountId: string): Promise<Prize> => {
  // `sum` is a bigint, which pg returns as text, as it can be too big for a JavaScript number.
  const { rows: [row] } = await db.query<Prize>(
    `SELECT coalesce(sum(coins), 0)::integer AS coins, coalesce(sum(xp), 0)::integer AS xp FROM ledger
     WHERE account_id = $1`,
    [accountId],
  );
  return { coins: row?.coins ?? 0, xp: row?.xp ?? 0 };
};

const fromLedgerRow = (row: LedgerRow): LedgerEntry => {
  return {
    coins: row.coins,
    xp: row.xp,
    source: row.source,
    gameId: row.game_id,
    againstHumans: row.against_humans,
    at: row.created_at.toISOString(),
  };
};

/**
 * Runs `use` on one connection in a transaction, committed if it succeeds and rolled back if it throws, as PHP's PDO
 * beginTransaction() and commit() do, and returns what it returned.
 */
const inTransaction = async <Result>(pool: pg.Pool, use: (client: pg.PoolClient) => Promise<Result>) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await use(client);
    await client.query("COMMIT");
    client.release();
    return result;
  } catch (error) {
    // A connection that broke can't roll back, and that failure would hide why the transaction failed. Releasing it
    // with the error closes it, rather than lending it to the next query.
    await client.query("ROLLBACK").catch(() => {});
    client.release(error instanceof Error ? error : true);
    throw error;
  }
};
