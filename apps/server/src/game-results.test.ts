// The storage contract: one suite, run against every version of the result store, so the in-memory one the server
// tests use can't drift from Postgres.
import { randomUUID } from "node:crypto";

import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createMemoryGameResultStore, type GameResult, type GameResultStore } from "./game-results.js";
import { createPostgresGameResultStore } from "./postgres-game-results.js";
import { createTestPool } from "./testing-database.js";

/** A version of the store to run the suite against, and how to let go of it once the suite is done. */
interface StoreUnderTest {
  store: GameResultStore;
  close: () => Promise<void>;
}

const memoryStore = async (): Promise<StoreUnderTest> => {
  return { store: createMemoryGameResultStore(), close: async () => {} };
};

const postgresStore = async (): Promise<StoreUnderTest> => {
  const pool: pg.Pool = createTestPool();
  return { store: createPostgresGameResultStore(pool), close: () => pool.end() };
};

/** The result of a 3-Player One Kill Win Game, with the ID of a Game of its own. */
const aResult = (): GameResult => ({
  gameId: randomUUID(),
  mode: "oneKillWin",
  turnsPlayed: 27,
  rounds: 9,
  counts: true,
  endedAt: "2026-11-26T10:15:30.125Z",
  players: [
    { seat: 0, joinedVia: "webApp", accountId: randomUUID(), standing: 2, captures: 0, tokensHome: 0, left: false },
    { seat: 1, joinedVia: "mcp", accountId: null, standing: 3, captures: 0, tokensHome: 0, left: true },
    { seat: 2, joinedVia: "webApp", accountId: null, standing: 1, captures: 1, tokensHome: 0, left: false },
  ],
});

describe.each([
  ["in memory", memoryStore],
  ["in Postgres", postgresStore],
])("the result store, %s", (_, open) => {
  let underTest: StoreUnderTest | undefined;
  let openError: unknown;
  // A store that couldn't open, such as with no test database set, fails every test with the reason, rather than
  // having them reported as skipped.
  const store = () => {
    if (!underTest) throw openError;
    return underTest.store;
  };

  beforeAll(async () => {
    try {
      underTest = await open();
    } catch (error) {
      openError = error;
    }
  });

  afterAll(async () => {
    await underTest?.close();
  });

  it("finds a result it kept by its Game's ID, as it was kept", async () => {
    const result = aResult();

    await store().save(result);

    expect(await store().findResult(result.gameId)).toEqual(result);
  });

  it("keeps a Classic result, with Tokens Home and a Player who Left with some Home", async () => {
    const result: GameResult = {
      gameId: randomUUID(),
      mode: "classic",
      turnsPlayed: 1,
      rounds: 1,
      // Only one Player joined through the web app.
      counts: false,
      endedAt: "2026-11-26T23:59:59.999Z",
      players: [
        { seat: 0, joinedVia: "webApp", accountId: null, standing: 1, captures: 3, tokensHome: 4, left: false },
        { seat: 2, joinedVia: "mcp", accountId: null, standing: 2, captures: 2, tokensHome: 2, left: true },
      ],
    };

    await store().save(result);

    expect(await store().findResult(result.gameId)).toEqual(result);
  });

  it("keeps the Account ID of each Player who had one, Leavers included, and none for Guests", async () => {
    const [winner, leaver] = [randomUUID(), randomUUID()];
    const result: GameResult = {
      ...aResult(),
      players: [
        { seat: 0, joinedVia: "webApp", accountId: winner, standing: 1, captures: 1, tokensHome: 0, left: false },
        { seat: 1, joinedVia: "webApp", accountId: null, standing: 2, captures: 0, tokensHome: 0, left: false },
        { seat: 3, joinedVia: "webApp", accountId: leaver, standing: 3, captures: 0, tokensHome: 0, left: true },
      ],
    };

    await store().save(result);

    expect(await store().findResult(result.gameId)).toEqual(result);
  });

  it("keeps a result with no Rounds, as one kept before Rounds were counted has", async () => {
    const result = { ...aResult(), rounds: null };

    await store().save(result);

    expect(await store().findResult(result.gameId)).toEqual(result);
  });

  it("keeps a result with 0 Rounds, as when every other Player Left before the winner had a Turn", async () => {
    const result = { ...aResult(), rounds: 0 };

    await store().save(result);

    expect(await store().findResult(result.gameId)).toEqual(result);
  });

  it("keeps each time an Account Left a Game, before the Game has a result, the first first", async () => {
    const [luna, ginny] = [randomUUID(), randomUUID()];
    const leave = (accountId: string, mode: GameResult["mode"], leftAt: string) => {
      return { gameId: randomUUID(), accountId, mode, leftAt };
    };
    const second = leave(luna, "oneKillWin", "2026-12-01T11:00:00.000Z");
    const first = leave(luna, "classic", "2026-12-01T10:00:00.000Z");
    await store().saveLeave(second);
    await store().saveLeave(first);
    await store().saveLeave({ ...leave(ginny, "classic", "2026-12-01T10:30:00.000Z"), gameId: first.gameId });

    expect(await store().findLeaves(luna)).toEqual([first, second]);
    expect(await store().findLeaves(randomUUID())).toEqual([]);
  });

  it("finds nothing for a Game it kept no result for", async () => {
    expect(await store().findResult(randomUUID())).toBeUndefined();
  });

  it("refuses a second result for the same Game, keeping the first", async () => {
    const first = aResult();
    await store().save(first);

    await expect(store().save({ ...first, turnsPlayed: 99 })).rejects.toThrow();

    expect(await store().findResult(first.gameId)).toEqual(first);
  });

  describe("worked out for an Account", () => {
    /**
     * A result ending at this time, in this Game mode, with these Players, each an Account or a Guest (null), in Seats
     * from 0, with these Standings, Captures and Tokens Home.
     */
    const resultOf = (
      endedAt: string,
      mode: GameResult["mode"],
      players: Array<[accountId: string | null, standing: number, captures: number, tokensHome: number]>,
    ): GameResult => ({
      gameId: randomUUID(),
      mode,
      turnsPlayed: 40,
      rounds: 20,
      counts: true,
      endedAt,
      players: players.map(([accountId, standing, captures, tokensHome], seat) => ({
        seat,
        joinedVia: "webApp",
        accountId,
        standing,
        captures,
        tokensHome,
        left: false,
      })),
    });

    it("adds up its stats in each Game mode, with none in one it hasn't played", async () => {
      const [luna, ginny] = [randomUUID(), randomUUID()];
      await store().save(resultOf("2026-12-01T10:00:00.000Z", "classic", [[luna, 1, 3, 4], [ginny, 2, 1, 2]]));
      await store().save(resultOf("2026-12-01T11:00:00.000Z", "classic", [[ginny, 1, 2, 4], [luna, 2, 5, 3]]));
      await store().save(resultOf("2026-12-01T12:00:00.000Z", "oneKillWin", [[ginny, 1, 1, 0], [null, 2, 0, 0]]));

      expect(await store().findStats(luna)).toEqual({
        classic: { played: 2, won: 1, captures: 8, tokensHome: 7 },
        oneKillWin: { played: 0, won: 0, captures: 0, tokensHome: 0 },
      });
    });

    it("finds its Rivals, the most results together first, then the latest, with its record against each", async () => {
      const [luna, ginny, cho, hermione, neville] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      await store().save(resultOf("2026-12-01T10:00:00.000Z", "classic", [[luna, 1, 0, 4], [hermione, 2, 0, 0]]));
      // Neville wins, which counts as neither a win nor a loss for Luna against Ginny.
      await store().save(resultOf("2026-12-01T11:00:00.000Z", "classic", [
        [luna, 2, 0, 1],
        [ginny, 3, 0, 0],
        [neville, 1, 0, 4],
      ]));
      await store().save(resultOf("2026-12-01T12:00:00.000Z", "oneKillWin", [[ginny, 1, 1, 0], [luna, 2, 0, 0]]));
      // A Guest is never a Rival.
      await store().save(resultOf("2026-12-01T13:00:00.000Z", "classic", [
        [cho, 1, 0, 4],
        [luna, 2, 0, 0],
        [null, 3, 0, 0],
      ]));

      expect(await store().findRivals(luna, 10)).toEqual([
        { accountId: ginny, wins: 0, losses: 1 },
        { accountId: cho, wins: 0, losses: 1 },
        { accountId: neville, wins: 0, losses: 1 },
        { accountId: hermione, wins: 1, losses: 0 },
      ]);
      expect(await store().findRivals(luna, 2)).toEqual([
        { accountId: ginny, wins: 0, losses: 1 },
        { accountId: cho, wins: 0, losses: 1 },
      ]);
    });

    it("finds its record against another Account, and none against one it hasn't played or itself", async () => {
      const [luna, ginny, cho] = [randomUUID(), randomUUID(), randomUUID()];
      await store().save(resultOf("2026-12-01T10:00:00.000Z", "classic", [[luna, 1, 0, 4], [ginny, 2, 0, 0]]));
      await store().save(resultOf("2026-12-01T11:00:00.000Z", "oneKillWin", [[luna, 1, 1, 0], [ginny, 2, 0, 0]]));
      await store().save(resultOf("2026-12-01T12:00:00.000Z", "classic", [[ginny, 1, 0, 4], [luna, 2, 0, 0]]));

      expect(await store().findRecord(luna, ginny)).toEqual({ wins: 2, losses: 1 });
      expect(await store().findRecord(ginny, luna)).toEqual({ wins: 1, losses: 2 });
      expect(await store().findRecord(luna, cho)).toEqual({ wins: 0, losses: 0 });
      expect(await store().findRecord(luna, luna)).toEqual({ wins: 0, losses: 0 });
    });

    it("finds every result it's on that counts, with all its Players, the first Game to end first", async () => {
      const [luna, ginny] = [randomUUID(), randomUUID()];
      const second = resultOf("2026-12-01T11:00:00.000Z", "oneKillWin", [[ginny, 1, 1, 0], [luna, 2, 0, 0]]);
      const first = resultOf("2026-12-01T10:00:00.000Z", "classic", [[luna, 1, 3, 4], [null, 2, 1, 2], [ginny, 3, 0, 0]]);
      const notCounted = resultOf("2026-12-01T12:00:00.000Z", "classic", [[luna, 1, 0, 4], [ginny, 2, 0, 0]]);
      await store().save(second);
      await store().save(first);
      await store().save({ ...notCounted, counts: false });
      await store().save(resultOf("2026-12-01T13:00:00.000Z", "classic", [[ginny, 1, 0, 4], [null, 2, 0, 0]]));

      expect(await store().findResultsThatCount(luna)).toEqual([first, second]);
      expect(await store().findResultsThatCount(randomUUID())).toEqual([]);
    });

    it("leaves the results that don't count out of its stats, Rivals and records (ADR-0018)", async () => {
      const [luna, ginny, cho] = [randomUUID(), randomUUID(), randomUUID()];
      await store().save(resultOf("2026-12-01T10:00:00.000Z", "classic", [[luna, 1, 2, 4], [ginny, 2, 1, 0]]));
      const notCounted = resultOf("2026-12-01T11:00:00.000Z", "classic", [[luna, 1, 5, 4], [cho, 2, 0, 0]]);
      await store().save({ ...notCounted, counts: false });

      expect((await store().findStats(luna)).classic).toEqual({ played: 1, won: 1, captures: 2, tokensHome: 4 });
      expect(await store().findRivals(luna, 10)).toEqual([{ accountId: ginny, wins: 1, losses: 0 }]);
      expect(await store().findRecord(luna, cho)).toEqual({ wins: 0, losses: 0 });
    });
  });

  it("keeps each Game's result apart from the others'", async () => {
    const one = aResult();
    const other = { ...aResult(), mode: "classic" as const };

    await store().save(one);
    await store().save(other);

    expect(await store().findResult(one.gameId)).toEqual(one);
    expect(await store().findResult(other.gameId)).toEqual(other);
  });
});
