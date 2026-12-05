import pg from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";

import { migrate } from "./migrate.js";
import { createTestPool, testDatabaseUrl } from "./testing-database.js";

let pool: pg.Pool | undefined;

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await pool?.end();
  pool = undefined;
});

/** The test database's tables in this schema, by name. */
const tablesIn = async (schema: string) => {
  pool ??= createTestPool();
  const { rows } = await pool.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name",
    [schema],
  );
  return rows.map((row) => row.table_name);
};

// Every test run starts by emptying the test database and running every migration (testing-global-setup.ts), as the
// server does when it starts on a new database.
describe("migrating", () => {
  it("puts every Ludo table in the ludo schema, with what has run, and nothing in public", async () => {
    expect(await tablesIn("ludo")).toEqual([
      "account_cosmetics",
      "account_settings",
      "account_titles",
      "equipped_cosmetics",
      "game_leaves",
      "game_result_players",
      "game_results",
      "ledger",
      "pgmigrations",
      "seen_accounts",
      "shown_titles",
    ]);
    expect(await tablesIn("public")).toEqual([]);
  });

  it("finds an Account's results through an index that leaves out Guests' and AI Players' rows", async () => {
    pool ??= createTestPool();
    const { rows } = await pool.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE schemaname = 'ludo' AND tablename = 'game_result_players'",
    );

    expect(rows.map((row) => row.indexdef)).toContain(
      "CREATE INDEX game_result_players_account_id ON ludo.game_result_players USING btree (account_id) " +
        "WHERE (account_id IS NOT NULL)",
    );
  });

  it("refers to no table outside the ludo schema, such as accounts' own", async () => {
    pool ??= createTestPool();
    const { rows } = await pool.query<{ referenced: string }>(
      `SELECT DISTINCT referenced.nspname AS referenced
       FROM pg_constraint
       JOIN pg_class ON pg_class.oid = pg_constraint.confrelid
       JOIN pg_namespace referenced ON referenced.oid = pg_class.relnamespace
       JOIN pg_namespace own ON own.oid = pg_constraint.connamespace
       WHERE pg_constraint.contype = 'f' AND own.nspname = 'ludo'`,
    );

    expect(rows).toEqual([{ referenced: "ludo" }]);
  });

  it("does nothing when every migration has run", async () => {
    expect(await migrate(testDatabaseUrl())).toEqual([]);
  });
});

// Ends a connection from Postgres's side, as when Neon stops after 5 minutes without queries.
const terminateConnection = async (pid: number) => {
  const client = new pg.Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  try {
    await client.query("SELECT pg_terminate_backend($1)", [pid]);
  } finally {
    await client.end();
  }
};

describe("the connection pool", () => {
  it("closes a connection left idle, well within Neon's 5 minutes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    pool = createTestPool();
    await pool.query("SELECT 1");
    expect(pool.totalCount).toBe(1);

    vi.advanceTimersByTime(60_000);

    expect(pool.totalCount).toBe(0);
  });

  it("logs an error on an idle connection rather than crashing, and connects again on the next query", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    pool = createTestPool();
    const { rows: [backend] } = await pool.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");

    await terminateConnection(backend?.pid ?? 0);

    await vi.waitFor(() => {
      expect(logged).toHaveBeenCalledWith("An idle database connection failed:", expect.any(String));
    });
    expect((await pool.query<{ one: number }>("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);
  });

  it("starts each connection in the ludo schema", async () => {
    pool = createTestPool();

    const { rows } = await pool.query<{ search_path: string }>("SHOW search_path");

    expect(rows).toEqual([{ search_path: "ludo" }]);
  });
});
