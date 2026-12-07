// The Account store in Postgres, in the `ludo` schema's `seen_accounts`, `account_settings`, `ledger`, `account_titles`,
// `shown_titles`, `account_cosmetics` and `equipped_cosmetics` tables.
import {
  isTitleId,
  levelRewardsReached,
  weekLength,
  type AchievementId,
  type EconomyConfig,
  type EquippedCosmetics,
  type Prize,
  type Settings,
  type Slot,
} from "@ludo/shared";
import type pg from "pg";

import {
  capped,
  recorded,
  type AccountStore,
  type LeaderboardPlace,
  type LedgerEntry,
  type Looks,
  type OwnedCosmetic,
} from "./account-store.js";

interface LedgerRow {
  coins: number;
  xp: number;
  source: LedgerEntry["source"];
  game_id: string | null;
  against_humans: boolean | null;
  achievement_id: string | null;
  cosmetic_id: string | null;
  gateway: string | null;
  payment_id: string | null;
  pack_id: string | null;
  created_at: Date;
}

interface CosmeticRow {
  cosmetic_id: string;
  source: OwnedCosmetic["source"];
  level: number | null;
  obtained_at: Date;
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

/**
 * Picks out the ledger's rows the Leaderboard counts: XP from a Game against humans. A Game that paid only Coins isn't
 * counted, so it doesn't make an Account look like it reached its XP later.
 */
const countsOnLeaderboard = "source = 'game' AND against_humans AND xp > 0";

export const createPostgresAccountStore = (pool: pg.Pool): AccountStore => {
  return {
    markSeen: (accountId, signUpBonus, economy, at) => inTransaction(pool, async (client) => {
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
      await grantLevelRewards(client, accountId, signUpBonus.xp, economy, at);
      return true;
    }),
    hasSeen: async (accountId) => {
      // The column is a UUID, which Postgres refuses to compare with anything else.
      if (!uuidPattern.test(accountId)) return false;
      const { rowCount } = await pool.query("SELECT 1 FROM seen_accounts WHERE account_id = $1", [accountId]);
      return rowCount === 1;
    },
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
    payForGame: (pay, cap, economy) => inTransaction(pool, async (client) => {
      // So a second Game paid at the same moment waits, and then counts this one's Coins towards the cap.
      await lockAccount(client, pay.accountId);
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
      const balance = await balanceOf(client, pay.accountId);
      await grantLevelRewards(client, pay.accountId, balance.xp, economy, pay.at);
      return { ...earnings, balance };
    }),
    grantAchievements: (accountId, grants, economy, at) => inTransaction(pool, async (client) => {
      // So with a Game paid at the same moment, whichever is second counts the XP of both towards the Account's Level.
      await lockAccount(client, accountId);
      const granted: AchievementId[] = [];
      for (const { achievementId, coins, xp, titleId } of grants) {
        // The index on an Account's Achievements is unique, so of two grants of one at the same moment, only one adds a
        // row, and only it gives the Title.
        const { rowCount } = await client.query(
          `INSERT INTO ledger (account_id, coins, xp, source, achievement_id, created_at)
           VALUES ($1, $2, $3, 'achievement', $4, $5)
           ON CONFLICT (account_id, achievement_id) WHERE source = 'achievement' DO NOTHING`,
          [accountId, coins, xp, achievementId, at],
        );
        if (rowCount !== 1) continue;
        granted.push(achievementId);
        if (titleId === null) continue;
        await client.query(
          `INSERT INTO account_titles (account_id, title_id, source, achievement_id, given_at)
           VALUES ($1, $2, 'achievement', $3, $4)`,
          [accountId, titleId, achievementId, at],
        );
      }
      await grantLevelRewards(client, accountId, (await balanceOf(client, accountId)).xp, economy, at);
      return granted;
    }),
    grantLevelRewards: async (accountId, economy, at) => {
      await grantLevelRewards(pool, accountId, (await balanceOf(pool, accountId)).xp, economy, at);
    },
    findAchievements: async (accountId) => {
      const { rows } = await pool.query<{ achievement_id: string; created_at: Date }>(
        `SELECT achievement_id, created_at FROM ledger
         WHERE account_id = $1 AND source = 'achievement' ORDER BY id DESC`,
        [accountId],
      );
      return rows.map((row) => ({ achievementId: row.achievement_id, at: row.created_at.toISOString() }));
    },
    findLedger: async (accountId) => {
      const { rows } = await pool.query<LedgerRow>(
        `SELECT coins, xp, source, game_id, against_humans, achievement_id, cosmetic_id, gateway, payment_id, pack_id,
           created_at
         FROM ledger WHERE account_id = $1 ORDER BY created_at, id`,
        [accountId],
      );
      return rows.map(fromLedgerRow);
    },
    findBalance: (accountId) => balanceOf(pool, accountId),
    findLeaderboard: async (since, size, viewerAccountId) => {
      // `week` adds up each Account's XP from Games against humans since the week started, with when it reached it, its
      // latest row's time.
      // `rank()` gives Accounts on the same XP one place and skips the places they'd have had, as Standings do, and
      // `row_number()` numbers them one after the other, the first to reach their XP first. Only the rows the
      // Leaderboard sends are read on, to add up all their XP for their Levels.
      const { rows } = await pool.query<LeaderboardRow>(
        `WITH week AS (
           SELECT account_id, sum(xp)::integer AS week_xp, max(created_at) AS reached_at FROM ledger
           WHERE ${countsOnLeaderboard} AND created_at >= $1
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
    hasToppedAWeek: async (accountId, weekStart) => {
      // `weeks_ago` numbers each past week by how long before `weekStart` it was, from 1 for the latest. `rank()` gives
      // Accounts tied on a week's XP the same place, as the Leaderboard does.
      const { rowCount } = await pool.query(
        `WITH past AS (
           SELECT account_id, xp, ceil(extract(epoch FROM $2::timestamptz - created_at) * 1000 / $3) AS weeks_ago
           FROM ledger
           WHERE ${countsOnLeaderboard} AND created_at < $2
         ), placed AS (
           SELECT account_id, rank() OVER (PARTITION BY weeks_ago ORDER BY sum(xp) DESC) AS place
           FROM past GROUP BY weeks_ago, account_id
         )
         SELECT 1 FROM placed WHERE account_id = $1 AND place = 1 LIMIT 1`,
        [accountId, weekStart, weekLength],
      );
      return rowCount === 1;
    },
    findProfileRefs: async (accountIds) => {
      if (accountIds.length === 0) return new Map();
      const { rows } = await pool.query<{ account_id: string; profile_ref: string }>(
        "SELECT account_id, profile_ref FROM seen_accounts WHERE account_id = ANY($1::uuid[])",
        [accountIds],
      );
      return new Map(rows.map((row) => [row.account_id, row.profile_ref]));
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
        "SELECT title_id FROM shown_titles WHERE account_id = $1",
        [accountId],
      );
      // A Title dropped from the config stays in the table, but is no longer shown.
      return rows.map((row) => row.title_id).find(isTitleId) ?? null;
    },
    findHeldTitles: async (accountId) => {
      const { rows } = await pool.query<{ title_id: string; achievement_id: string | null; given_at: Date }>(
        `SELECT title_id, achievement_id, given_at FROM account_titles
         WHERE account_id = $1 ORDER BY given_at, title_id COLLATE "C"`,
        [accountId],
      );
      return rows.map(({ title_id: titleId, achievement_id: achievementId, given_at: at }) => {
        return { titleId, achievementId, at: at.toISOString() };
      });
    },
    showTitle: async (accountId, titleId) => {
      if (titleId === null) {
        await pool.query("DELETE FROM shown_titles WHERE account_id = $1", [accountId]);
        return true;
      }
      // Adds no row if the Account doesn't hold the Title.
      const { rowCount } = await pool.query(
        `INSERT INTO shown_titles (account_id, title_id)
         SELECT account_id, title_id FROM account_titles WHERE account_id = $1 AND title_id = $2
         ON CONFLICT (account_id) DO UPDATE SET title_id = EXCLUDED.title_id`,
        [accountId, titleId],
      );
      return rowCount === 1;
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
    buyCosmetic: (accountId, cosmeticId, price, at) => inTransaction(pool, async (client) => {
      // So of two bought at the same moment, the second sees the Coins the first left.
      await lockAccount(client, accountId);
      const { rowCount: ownedCount } = await client.query(
        "SELECT 1 FROM account_cosmetics WHERE account_id = $1 AND cosmetic_id = $2",
        [accountId, cosmeticId],
      );
      if (ownedCount === 1) return { result: "alreadyOwned" };
      if ((await balanceOf(client, accountId)).coins < price) return { result: "notEnoughCoins" };
      await client.query(
        `INSERT INTO ledger (account_id, coins, xp, source, cosmetic_id, created_at)
         VALUES ($1, $2, 0, 'cosmetic', $3, $4)`,
        [accountId, -price, cosmeticId, at],
      );
      await client.query(
        "INSERT INTO account_cosmetics (account_id, cosmetic_id, source, obtained_at) VALUES ($1, $2, 'bought', $3)",
        [accountId, cosmeticId, at],
      );
      return { result: "bought", balance: await balanceOf(client, accountId) };
    }),
    creditPurchase: ({ accountId, gateway, paymentId, packId, coins, at }) => inTransaction(pool, async (client) => {
      // The unique index on the gateway and its payment ID lets only one of two at the same moment add a row. The other
      // waits for the first's transaction to end, then adds nothing.
      const { rowCount } = await client.query(
        `INSERT INTO ledger (account_id, coins, xp, source, gateway, payment_id, pack_id, created_at)
         VALUES ($1, $2, 0, 'purchase', $3, $4, $5, $6)
         ON CONFLICT (gateway, payment_id) WHERE source = 'purchase' DO NOTHING`,
        [accountId, coins, gateway, paymentId, packId, at],
      );
      return rowCount === 1 ? await balanceOf(client, accountId) : null;
    }),
    findOwnedCosmetics: async (accountId) => {
      const { rows } = await pool.query<CosmeticRow>(
        `SELECT cosmetic_id, source, level, obtained_at FROM account_cosmetics
         WHERE account_id = $1 ORDER BY obtained_at, cosmetic_id COLLATE "C"`,
        [accountId],
      );
      return rows.map(({ cosmetic_id: cosmeticId, source, level, obtained_at: at }) => {
        return { cosmeticId, source, level, at: at.toISOString() };
      });
    },
    findEquippedCosmetics: (accountId) => equippedBy(pool, accountId),
    findLooks: async (accountIds) => {
      if (accountIds.length === 0) return new Map();
      const { rows } = await pool.query<{ account_id: string; slot: "avatar" | "profileFrame"; cosmetic_id: string }>(
        `SELECT account_id, slot, cosmetic_id FROM equipped_cosmetics
         WHERE account_id = ANY($1::uuid[]) AND slot IN ('avatar', 'profileFrame')`,
        [accountIds],
      );
      const looks = new Map<string, Looks>();
      for (const { account_id: accountId, slot, cosmetic_id: cosmeticId } of rows) {
        looks.set(accountId, { ...looks.get(accountId), [slot]: cosmeticId });
      }
      return looks;
    },
    equipCosmetic: (accountId, slot, cosmeticId) => inTransaction(pool, async (client) => {
      if (cosmeticId === null) {
        await client.query("DELETE FROM equipped_cosmetics WHERE account_id = $1 AND slot = $2", [accountId, slot]);
        return equippedBy(client, accountId);
      }
      // Adds no row if the Account doesn't own the Cosmetic.
      const { rowCount } = await client.query(
        `INSERT INTO equipped_cosmetics (account_id, slot, cosmetic_id)
         SELECT account_id, $2, cosmetic_id FROM account_cosmetics WHERE account_id = $1 AND cosmetic_id = $3
         ON CONFLICT (account_id, slot) DO UPDATE SET cosmetic_id = EXCLUDED.cosmetic_id`,
        [accountId, slot, cosmeticId],
      );
      return rowCount === 1 ? equippedBy(client, accountId) : null;
    }),
  };
};

/**
 * Locks the Account until the transaction ends, so another that locks it waits until then. Postgres keys such a lock by a
 * number, worked out here from the Account's ID.
 */
const lockAccount = async (client: pg.PoolClient, accountId: string) => {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [accountId]);
};

/**
 * Grants the Account, with this much XP, every Level reward it has reached and doesn't own yet, through the pool, or
 * through one connection in a transaction.
 */
const grantLevelRewards = async (
  db: pg.Pool | pg.PoolClient,
  accountId: string,
  xp: number,
  economy: EconomyConfig,
  at: Date,
) => {
  const rewards = levelRewardsReached(xp, economy);
  if (rewards.length === 0) return;
  // `unnest` turns the two lists into rows, one for each reward, so they're all added at once. One already owned is
  // left as it was.
  await db.query(
    `INSERT INTO account_cosmetics (account_id, cosmetic_id, source, level, obtained_at)
     SELECT $1, cosmetic_id, 'level', level, $4 FROM unnest($2::text[], $3::integer[]) AS reward (cosmetic_id, level)
     ON CONFLICT (account_id, cosmetic_id) DO NOTHING`,
    [accountId, rewards.map(({ cosmeticId }) => cosmeticId), rewards.map(({ level }) => level), at],
  );
};

/** What the Account has equipped, read through the pool, or through one connection in a transaction. */
const equippedBy = async (db: pg.Pool | pg.PoolClient, accountId: string): Promise<EquippedCosmetics> => {
  const { rows } = await db.query<{ slot: Slot; cosmetic_id: string }>(
    "SELECT slot, cosmetic_id FROM equipped_cosmetics WHERE account_id = $1",
    [accountId],
  );
  return Object.fromEntries(rows.map((row) => [row.slot, row.cosmetic_id]));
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
    achievementId: row.achievement_id,
    cosmeticId: row.cosmetic_id,
    gateway: row.gateway,
    paymentId: row.payment_id,
    packId: row.pack_id,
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
