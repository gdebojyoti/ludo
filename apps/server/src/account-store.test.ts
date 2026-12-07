// The storage contract: one suite, run against every version of the Account store, so the in-memory one the server
// tests use can't drift from Postgres.
import { randomUUID } from "node:crypto";

import type pg from "pg";
import { economyConfig, type EconomyConfig, type TitleId } from "@ludo/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createMemoryAccountStore, type AccountStore } from "./account-store.js";
import { createPostgresAccountStore } from "./postgres-account-store.js";
import { createTestPool } from "./testing-database.js";

/** A version of the store to run the suite against, and how to let go of it once the suite is done. */
interface StoreUnderTest {
  store: AccountStore;
  close: () => Promise<void>;
}

const memoryStore = async (): Promise<StoreUnderTest> => {
  return { store: createMemoryAccountStore(), close: async () => {} };
};

const postgresStore = async (): Promise<StoreUnderTest> => {
  const pool: pg.Pool = createTestPool();
  return { store: createPostgresAccountStore(pool), close: () => pool.end() };
};

const signUpBonus = { coins: 100, xp: 50 };

// No Level gives anything, unless a test is about that.
const economy: EconomyConfig = { ...economyConfig, levelRewards: {} };

/** What a ledger entry says of where it came from, for every way but its own. */
const noSourceIds = {
  gameId: null,
  againstHumans: null,
  achievementId: null,
  cosmeticId: null,
  gateway: null,
  paymentId: null,
  packId: null,
};

// One day the Coin cap counts, from 00:00 IST on 30 November, and times in it and before it.
const dayStart = "2026-11-29T18:30:00.000Z";
const yesterday = "2026-11-29T18:00:00.000Z";
const morning = "2026-11-30T03:00:00.000Z";
const noon = "2026-11-30T06:30:00.000Z";

describe.each([
  ["in memory", memoryStore],
  ["in Postgres", postgresStore],
])("the Account store, %s", (_, open) => {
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

  describe("Accounts seen", () => {
    const markSeen = (accountId: string) => store().markSeen(accountId, signUpBonus, economy, new Date(morning));

    it("tells an Account seen for the first time from one seen before", async () => {
      const accountId = randomUUID();

      expect(await markSeen(accountId)).toBe(true);
      expect(await markSeen(accountId)).toBe(false);
      expect(await markSeen(accountId)).toBe(false);
    });

    it("sees each Account apart from the others", async () => {
      const [one, other] = [randomUUID(), randomUUID()];
      await markSeen(one);

      expect(await markSeen(other)).toBe(true);
    });

    it("counts only one of two first sightings at the same moment as the first", async () => {
      const accountId = randomUUID();

      const firsts = await Promise.all([markSeen(accountId), markSeen(accountId)]);

      expect(firsts.toSorted()).toEqual([false, true]);
    });

    it("gives the Sign-up bonus the first time, once, in the ledger", async () => {
      const accountId = randomUUID();

      await Promise.all([markSeen(accountId), markSeen(accountId)]);
      await markSeen(accountId);

      expect(await store().findLedger(accountId)).toEqual([
        { coins: 100, xp: 50, source: "signUpBonus", ...noSourceIds, at: morning },
      ]);
      expect(await store().findBalance(accountId)).toEqual({ coins: 100, xp: 50 });
    });
  });

  describe("the ledger", () => {
    const cap = { coins: 50, since: new Date(dayStart) };

    /** Pays the Account for a new Game against humans, at `at`, unless it's given. */
    const pay = (accountId: string, coins: number, xp: number, { at = morning, againstHumans = true } = {}) => {
      return store().payForGame({ accountId, gameId: randomUUID(), againstHumans, coins, xp, at: new Date(at) }, cap, economy);
    };

    it("has nothing for an Account it has never paid", async () => {
      const accountId = randomUUID();

      expect(await store().findLedger(accountId)).toEqual([]);
      expect(await store().findBalance(accountId)).toEqual({ coins: 0, xp: 0 });
    });

    it("records a Game's pay with the Game and whether it was against humans, the oldest entry first", async () => {
      const accountId = randomUUID();
      const [one, other] = [randomUUID(), randomUUID()];

      const game = { accountId, againstHumans: true, coins: 20, xp: 100, at: new Date(morning) };
      await store().payForGame({ ...game, gameId: one }, cap, economy);
      await store().payForGame({ ...game, gameId: other, againstHumans: false, coins: 0, xp: 30, at: new Date(noon) }, cap, economy);

      expect(await store().findLedger(accountId)).toEqual([
        { coins: 20, xp: 100, source: "game", ...noSourceIds, gameId: one, againstHumans: true, at: morning },
        { coins: 0, xp: 30, source: "game", ...noSourceIds, gameId: other, againstHumans: false, at: noon },
      ]);
      expect(await store().findBalance(accountId)).toEqual({ coins: 20, xp: 130 });
    });

    it("says what was earned, how much of the Coin cap is left, and the balance with it", async () => {
      expect(await pay(randomUUID(), 20, 100)).toEqual({
        coins: 20,
        xp: 100,
        coinsHeldBack: 0,
        coinCapLeft: 30,
        balance: { coins: 20, xp: 100 },
      });
    });

    it("holds back the Coins past the cap, but none of the XP", async () => {
      const accountId = randomUUID();
      await pay(accountId, 40, 100);

      expect(await pay(accountId, 20, 100)).toEqual({
        coins: 10,
        xp: 100,
        coinsHeldBack: 10,
        coinCapLeft: 0,
        balance: { coins: 50, xp: 200 },
      });
      expect(await pay(accountId, 20, 100)).toEqual({
        coins: 0,
        xp: 100,
        coinsHeldBack: 20,
        coinCapLeft: 0,
        balance: { coins: 50, xp: 300 },
      });
      expect(await store().findBalance(accountId)).toEqual({ coins: 50, xp: 300 });
    });

    it("counts only Coins earned since the day started towards the cap, but every Coin in the balance", async () => {
      const accountId = randomUUID();
      await pay(accountId, 40, 100, { at: yesterday });

      expect(await pay(accountId, 40, 100)).toEqual({
        coins: 40,
        xp: 100,
        coinsHeldBack: 0,
        coinCapLeft: 10,
        balance: { coins: 80, xp: 200 },
      });
    });

    it("doesn't count the Sign-up bonus towards the cap, but does in the balance", async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, signUpBonus, economy, new Date(morning));

      expect(await pay(accountId, 40, 100)).toEqual({
        coins: 40,
        xp: 100,
        coinsHeldBack: 0,
        coinCapLeft: 10,
        balance: { coins: 140, xp: 150 },
      });
    });

    it("records nothing for a Game that paid nothing, but still says what's left of the cap", async () => {
      const accountId = randomUUID();
      await pay(accountId, 20, 100);

      expect(await pay(accountId, 0, 0)).toEqual({
        coins: 0,
        xp: 0,
        coinsHeldBack: 0,
        coinCapLeft: 30,
        balance: { coins: 20, xp: 100 },
      });
      expect(await store().findLedger(accountId)).toHaveLength(1);
    });

    it("pays two Games at the same moment within the cap together, as one after the other", async () => {
      const accountId = randomUUID();

      const earned = await Promise.all([pay(accountId, 40, 100), pay(accountId, 40, 100)]);

      expect(earned.map(({ coins }) => coins).toSorted()).toEqual([10, 40]);
      expect(earned.map(({ balance }) => balance).toSorted((one, other) => one.xp - other.xp)).toEqual([
        { coins: 40, xp: 100 },
        { coins: 50, xp: 200 },
      ]);
      expect(await store().findBalance(accountId)).toEqual({ coins: 50, xp: 200 });
    });

    it("pays an Account for a Game once, and paying it again says what the first pay recorded", async () => {
      const accountId = randomUUID();
      const game = { accountId, gameId: randomUUID(), againstHumans: true, coins: 20, xp: 100, at: new Date(morning) };
      const first = await store().payForGame(game, cap, economy);

      expect(await store().payForGame(game, cap, economy)).toEqual(first);
      expect(await store().findBalance(accountId)).toEqual({ coins: 20, xp: 100 });
    });

    it("says what the cap held back when paying again for a Game it capped", async () => {
      const accountId = randomUUID();
      await pay(accountId, 40, 100);
      const game = { accountId, gameId: randomUUID(), againstHumans: true, coins: 20, xp: 100, at: new Date(morning) };
      await store().payForGame(game, cap, economy);

      expect(await store().payForGame(game, cap, economy)).toEqual({
        coins: 10,
        xp: 100,
        coinsHeldBack: 10,
        coinCapLeft: 0,
        balance: { coins: 50, xp: 200 },
      });
      expect(await store().findBalance(accountId)).toEqual({ coins: 50, xp: 200 });
    });

    it("keeps each Account's ledger apart from the others'", async () => {
      const [one, other] = [randomUUID(), randomUUID()];
      await pay(one, 40, 100);

      expect(await pay(other, 40, 100)).toMatchObject({ coins: 40, coinCapLeft: 10, balance: { coins: 40, xp: 100 } });
      expect(await store().findBalance(other)).toEqual({ coins: 40, xp: 100 });
    });
  });

  describe("the Leaderboard", () => {
    const cap = { coins: 1000, since: new Date(dayStart) };
    const hour = 60 * 60_000;
    // Each test counts a week of its own, after every week the tests before it counted, so in Postgres, where the
    // Accounts of every test are kept together, none of theirs are on its Leaderboard.
    let weeksCounted = 0;
    let since = new Date();
    beforeEach(() => {
      since = new Date(Date.UTC(2031, 0, 7) + weeksCounted++ * 7 * 24 * hour);
    });

    /** A new Account, seen this week, with no XP besides what it's paid in it. */
    const newAccount = async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, { coins: 0, xp: 0 }, economy, since);
      return accountId;
    };

    /**
     * Pays the Account this XP, and Coins if they're given, for a new Game, this many hours into the week, against
     * humans unless it's said.
     */
    const pay = (accountId: string, xp: number, { hours = 1, againstHumans = true, coins = 0 } = {}) => {
      const at = new Date(since.getTime() + hours * hour);
      return store().payForGame({ accountId, gameId: randomUUID(), againstHumans, coins, xp, at }, cap, economy);
    };

    const leaderboard = (size = 50, viewer: string | null = null) => store().findLeaderboard(since, size, viewer);

    it("ranks Accounts by the XP they've earned against humans since the week started, with all their XP", async () => {
      const [luna, ginny, cho] = [await newAccount(), await newAccount(), await newAccount()];
      await pay(luna, 100);
      await pay(luna, 40, { againstHumans: false });
      await pay(ginny, 300, { hours: -1 });
      await pay(ginny, 200);
      // Only against AI Players, so not on it.
      await pay(cho, 500, { againstHumans: false });

      const { top } = await leaderboard();

      expect(top.map(({ accountId, place, weekXp, xp }) => ({ accountId, place, weekXp, xp }))).toEqual([
        { accountId: ginny, place: 1, weekXp: 200, xp: 500 },
        { accountId: luna, place: 2, weekXp: 100, xp: 140 },
      ]);
    });

    it("gives Accounts on the same XP one place, the first to reach it first, the next after them", async () => {
      const [luna, ginny, cho] = [await newAccount(), await newAccount(), await newAccount()];
      const hermione = await newAccount();
      await pay(luna, 100, { hours: 5 });
      await pay(ginny, 300);
      await pay(cho, 50, { hours: 2 });
      await pay(cho, 50, { hours: 3 });
      await pay(hermione, 50);

      const { top } = await leaderboard();

      expect(top.map(({ accountId, place }) => ({ accountId, place }))).toEqual([
        { accountId: ginny, place: 1 },
        { accountId: cho, place: 2 },
        { accountId: luna, place: 2 },
        { accountId: hermione, place: 4 },
      ]);
    });

    it("counts an Account as reaching its XP with its last Game that paid XP, not one paying only Coins", async () => {
      const [luna, ginny] = [await newAccount(), await newAccount()];
      await pay(luna, 100);
      await pay(luna, 0, { hours: 4, coins: 5 });
      await pay(ginny, 100, { hours: 2 });

      const { top } = await leaderboard();

      expect(top.map(({ accountId }) => accountId)).toEqual([luna, ginny]);
    });

    it("lists at most its size, with the viewer's own place, even when it's below them", async () => {
      const accounts = [await newAccount(), await newAccount(), await newAccount()];
      for (const [index, accountId] of accounts.entries()) await pay(accountId, 300 - index * 100);
      const [first, second, third] = accounts;

      const { top, own } = await leaderboard(2, third ?? null);

      expect(top.map(({ accountId }) => accountId)).toEqual([first, second]);
      expect(own).toMatchObject({ accountId: third, place: 3, weekXp: 100 });
      expect((await leaderboard(2, first ?? null)).own).toMatchObject({ accountId: first, place: 1 });
    });

    it("has no own place for a viewer with no XP against humans this week, or no viewer", async () => {
      const [luna, ginny] = [await newAccount(), await newAccount()];
      await pay(luna, 100);

      expect((await leaderboard(50, ginny)).own).toBeNull();
      expect((await leaderboard(50, null)).own).toBeNull();
    });

    it("says whether an Account finished any past week first, or tied first", async () => {
      // Years before anything in the other tests, as it counts the weeks before its own too.
      since = new Date(Date.UTC(2001, 0, 9));
      const [luna, ginny, cho] = [await newAccount(), await newAccount(), await newAccount()];
      const week = 7 * 24;
      // The first moment of the week before last, in which Luna and Ginny tie, ahead of Cho.
      await pay(luna, 100, { hours: -2 * week });
      await pay(ginny, 60, { hours: -2 * week + 1 });
      await pay(ginny, 40, { hours: -week - 1 });
      await pay(cho, 50, { hours: -2 * week + 1 });
      // This week, so far, and one only against AI Players.
      await pay(cho, 500, { hours: 0 });
      await pay(cho, 500, { hours: -2 * week, againstHumans: false });

      expect(await store().hasToppedAWeek(luna, since)).toBe(true);
      expect(await store().hasToppedAWeek(ginny, since)).toBe(true);
      expect(await store().hasToppedAWeek(cho, since)).toBe(false);
      expect(await store().hasToppedAWeek(cho, new Date(since.getTime() + week * hour))).toBe(true);
      // Before that week ended.
      expect(await store().hasToppedAWeek(luna, new Date(since.getTime() - 2 * week * hour))).toBe(false);
    });

    it("gives each Account a Profile ref of its own, not its ID, that finds it again", async () => {
      const [luna, ginny] = [await newAccount(), await newAccount()];
      await pay(luna, 200);
      await pay(ginny, 100);

      const { top } = await leaderboard();
      const [lunaRef, ginnyRef] = top.map(({ profileRef }) => profileRef);

      expect(lunaRef).not.toBe(ginnyRef);
      expect([lunaRef, ginnyRef]).not.toContain(luna);
      expect(await store().findAccountByProfileRef(lunaRef ?? "")).toBe(luna);
      expect(await store().findAccountByProfileRef(ginnyRef ?? "")).toBe(ginny);
    });

    it("finds the Profile refs of any Accounts it has seen, on the Leaderboard or not, leaving out the rest", async () => {
      const [luna, ginny] = [await newAccount(), await newAccount()];
      await pay(luna, 200);

      const refs = await store().findProfileRefs([luna, ginny, randomUUID()]);

      expect([...refs.keys()].sort()).toEqual([luna, ginny].sort());
      expect(refs.get(luna)).toBe((await leaderboard()).top.find(({ accountId }) => accountId === luna)?.profileRef);
      expect(await store().findAccountByProfileRef(refs.get(ginny) ?? "")).toBe(ginny);
      expect(await store().findProfileRefs([])).toEqual(new Map());
    });

    it("finds no Account by a Profile ref it never gave", async () => {
      expect(await store().findAccountByProfileRef(randomUUID())).toBeNull();
      expect(await store().findAccountByProfileRef("not a ref")).toBeNull();
    });
  });

  describe("Achievements (ADR-0019)", () => {
    const firstWin = { achievementId: "firstWin", coins: 0, xp: 100, titleId: null } as const;
    const legend = { achievementId: "ludoLegend", coins: 50, xp: 500, titleId: "ludoLegend" } as const;

    /** A new Account, seen, with nothing from its Sign-up bonus. */
    const seenAccount = async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, { coins: 0, xp: 0 }, economy, new Date(morning));
      return accountId;
    };

    it("records each with what it gives, and its Title, as from it, not yet shown, the newest found first", async () => {
      const luna = await seenAccount();

      expect(await store().grantAchievements(luna, [firstWin], economy, new Date(morning))).toEqual(["firstWin"]);
      expect(await store().grantAchievements(luna, [legend], economy, new Date(noon))).toEqual(["ludoLegend"]);

      const fromAchievement = { ...noSourceIds, source: "achievement" };
      expect((await store().findLedger(luna)).slice(1)).toEqual([
        { coins: 0, xp: 100, ...fromAchievement, achievementId: "firstWin", at: morning },
        { coins: 50, xp: 500, ...fromAchievement, achievementId: "ludoLegend", at: noon },
      ]);
      expect(await store().findAchievements(luna)).toEqual([
        { achievementId: "ludoLegend", at: noon },
        { achievementId: "firstWin", at: morning },
      ]);
      expect(await store().findHeldTitles(luna)).toEqual([
        { titleId: "ludoLegend", achievementId: "ludoLegend", at: noon },
      ]);
      expect(await store().findShownTitle(luna)).toBeNull();
    });

    it("grants each once, leaving one already earned as it was", async () => {
      const luna = await seenAccount();
      await store().grantAchievements(luna, [firstWin], economy, new Date(morning));

      expect(await store().grantAchievements(luna, [firstWin, legend], economy, new Date(noon))).toEqual(["ludoLegend"]);
      expect(await store().findBalance(luna)).toEqual({ coins: 50, xp: 600 });
    });

    it("grants one only once when it's granted twice at the same moment", async () => {
      const luna = await seenAccount();
      const grant = () => store().grantAchievements(luna, [firstWin, legend], economy, new Date(morning));

      const granted = await Promise.all([grant(), grant()]);

      expect(granted.flat().toSorted()).toEqual(["firstWin", "ludoLegend"]);
      expect(await store().findBalance(luna)).toEqual({ coins: 50, xp: 600 });
    });

    it("keeps each Account's apart from the others'", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];
      await store().grantAchievements(luna, [firstWin], economy, new Date(morning));

      expect(await store().findAchievements(ginny)).toEqual([]);
      expect(await store().grantAchievements(ginny, [firstWin], economy, new Date(morning))).toEqual(["firstWin"]);
    });

    it("never takes back a Title one gave", async () => {
      const luna = await seenAccount();
      await store().grantAchievements(luna, [legend], economy, new Date(morning));

      expect(await store().showTitle(luna, "ludoLegend")).toBe(true);
      expect(await store().takeBackTitle(luna, "ludoLegend")).toBe(false);
      expect(await store().findShownTitle(luna)).toBe("ludoLegend");
    });

    it("doesn't count the Coins of one towards the Coin cap", async () => {
      const luna = await seenAccount();
      await store().grantAchievements(luna, [legend], economy, new Date(morning));
      const game = { accountId: luna, gameId: randomUUID(), againstHumans: true, coins: 40, xp: 0, at: new Date(noon) };

      expect(await store().payForGame(game, { coins: 50, since: new Date(dayStart) }, economy)).toMatchObject({
        coins: 40,
        coinCapLeft: 10,
      });
    });
  });

  describe("settings", () => {
    it("has none kept for an Account that has changed none", async () => {
      expect(await store().findSettings(randomUUID())).toEqual({});
    });

    it("keeps a change, and returns the settings with it", async () => {
      const accountId = randomUUID();

      expect(await store().changeSettings(accountId, { theme: "heritage" })).toEqual({ theme: "heritage" });
      expect(await store().findSettings(accountId)).toEqual({ theme: "heritage" });
    });

    it("keeps the latest change to each setting, and the others as they were", async () => {
      const accountId = randomUUID();
      await store().changeSettings(accountId, { theme: "heritage", autoplay: true });
      await store().changeSettings(accountId, { diceOnLeft: true });

      const settings = await store().changeSettings(accountId, { theme: "christmas" });

      const expected = { theme: "christmas", autoplay: true, diceOnLeft: true };
      expect(settings).toEqual(expected);
      expect(await store().findSettings(accountId)).toEqual(expected);
    });

    it("keeps both of two changes to different settings at the same moment", async () => {
      const accountId = randomUUID();

      await Promise.all([
        store().changeSettings(accountId, { theme: "heritage" }),
        store().changeSettings(accountId, { autoplay: true }),
      ]);

      expect(await store().findSettings(accountId)).toEqual({ theme: "heritage", autoplay: true });
    });

    it("keeps each Account's settings apart from the others'", async () => {
      const [one, other] = [randomUUID(), randomUUID()];

      await store().changeSettings(one, { diceOnLeft: true });
      await store().changeSettings(other, { diceOnLeft: false });

      expect(await store().findSettings(one)).toEqual({ diceOnLeft: true });
      expect(await store().findSettings(other)).toEqual({ diceOnLeft: false });
    });
  });

  describe("Cosmetics", () => {
    /** A new Account, seen, with 100 Coins and 50 XP. */
    const seenAccount = async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, signUpBonus, economy, new Date(morning));
      return accountId;
    };

    const buy = (accountId: string, cosmeticId: string, price: number, at = morning) => {
      return store().buyCosmetic(accountId, cosmeticId, price, new Date(at));
    };

    it("records what each cost, and that it was bought, the first bought found first", async () => {
      const luna = await seenAccount();

      expect(await buy(luna, "vines", 30, morning)).toEqual({ result: "bought", balance: { coins: 70, xp: 50 } });
      expect(await buy(luna, "owl", 70, noon)).toEqual({ result: "bought", balance: { coins: 0, xp: 50 } });

      const spent = { ...noSourceIds, xp: 0, source: "cosmetic" };
      expect((await store().findLedger(luna)).slice(1)).toEqual([
        { coins: -30, ...spent, cosmeticId: "vines", at: morning },
        { coins: -70, ...spent, cosmeticId: "owl", at: noon },
      ]);
      expect(await store().findOwnedCosmetics(luna)).toEqual([
        { cosmeticId: "vines", source: "bought", level: null, at: morning },
        { cosmeticId: "owl", source: "bought", level: null, at: noon },
      ]);
      expect(await store().findOwnedCosmetics(await seenAccount())).toEqual([]);
    });

    it("sells an Account one only once, and only if it has the Coins", async () => {
      const luna = await seenAccount();
      await buy(luna, "owl", 60);

      expect(await buy(luna, "owl", 10)).toEqual({ result: "alreadyOwned" });
      expect(await buy(luna, "vines", 41)).toEqual({ result: "notEnoughCoins" });
      expect(await store().findBalance(luna)).toEqual({ coins: 40, xp: 50 });
      expect(await store().findOwnedCosmetics(luna)).toHaveLength(1);
    });

    it("never spends the same Coins twice, when two are bought at the same moment", async () => {
      const luna = await seenAccount();

      const purchases = await Promise.all([buy(luna, "owl", 60), buy(luna, "vines", 60)]);

      expect(purchases.map(({ result }) => result).toSorted()).toEqual(["bought", "notEnoughCoins"]);
      expect(await store().findBalance(luna)).toEqual({ coins: 40, xp: 50 });
    });

    it("leaves what's spent out of the Coins a day's cap counts", async () => {
      const luna = await seenAccount();
      await buy(luna, "owl", 60);

      const pay = { accountId: luna, gameId: randomUUID(), againstHumans: true, coins: 20, xp: 0, at: new Date(noon) };
      const earnings = await store().payForGame(pay, { coins: 50, since: new Date(dayStart) }, economy);

      expect(earnings).toMatchObject({ coins: 20, coinCapLeft: 30, balance: { coins: 60 } });
    });

    it("keeps one equipped in each Slot, until it goes back to the default", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];
      for (const cosmeticId of ["owl", "fox", "vines"]) await buy(luna, cosmeticId, 10);

      expect(await store().equipCosmetic(luna, "avatar", "owl")).toEqual({ avatar: "owl" });
      expect(await store().equipCosmetic(luna, "profileFrame", "vines"))
        .toEqual({ avatar: "owl", profileFrame: "vines" });
      expect(await store().equipCosmetic(luna, "avatar", "fox")).toEqual({ avatar: "fox", profileFrame: "vines" });
      expect(await store().equipCosmetic(luna, "profileFrame", null)).toEqual({ avatar: "fox" });
      expect(await store().findEquippedCosmetics(luna)).toEqual({ avatar: "fox" });
      expect(await store().findEquippedCosmetics(ginny)).toEqual({});
    });

    it("finds the Avatars and Profile frames any Accounts have equipped, leaving out those with neither", async () => {
      const [luna, ginny, cho, hermione] = [
        await seenAccount(), await seenAccount(), await seenAccount(), await seenAccount(),
      ];
      await buy(luna, "owl", 10);
      await buy(luna, "vines", 10);
      await buy(ginny, "fox", 10);
      await buy(cho, "vines", 10);
      await buy(hermione, "glitter", 10);
      await store().equipCosmetic(luna, "avatar", "owl");
      await store().equipCosmetic(luna, "profileFrame", "vines");
      await store().equipCosmetic(ginny, "avatar", "fox");
      await store().equipCosmetic(cho, "profileFrame", "vines");
      await store().equipCosmetic(hermione, "tokenFinish", "glitter");

      expect(await store().findLooks([luna, cho, hermione, randomUUID()])).toEqual(new Map([
        [luna, { avatar: "owl", profileFrame: "vines" }],
        [cho, { profileFrame: "vines" }],
      ]));
      expect(await store().findLooks([])).toEqual(new Map());
    });

    it("doesn't equip one the Account doesn't own, leaving what it had", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];
      await buy(luna, "owl", 10);
      await buy(ginny, "fox", 10);
      await store().equipCosmetic(luna, "avatar", "owl");

      expect(await store().equipCosmetic(luna, "avatar", "fox")).toBeNull();
      expect(await store().findEquippedCosmetics(luna)).toEqual({ avatar: "owl" });
    });
  });

  describe("purchases (ADR-0021)", () => {
    /** A new Account, seen, with 100 Coins and 50 XP. */
    const seenAccount = async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, signUpBonus, economy, new Date(morning));
      return accountId;
    };

    const credit = (accountId: string, paymentId: string, { gateway = "xsolla", packId = "coins", at = noon } = {}) => {
      return store().creditPurchase({ accountId, gateway, paymentId, packId, coins: 1000, at: new Date(at) });
    };

    it("records each with its gateway, the gateway's payment ID and the pack, and returns the balance", async () => {
      const luna = await seenAccount();
      const [one, other] = [randomUUID(), randomUUID()];

      expect(await credit(luna, one, { at: morning })).toEqual({ coins: 1100, xp: 50 });
      expect(await credit(luna, other, { packId: "supporter", at: noon })).toEqual({ coins: 2100, xp: 50 });

      const bought = { ...noSourceIds, coins: 1000, xp: 0, source: "purchase", gateway: "xsolla" };
      expect((await store().findLedger(luna)).slice(1)).toEqual([
        { ...bought, paymentId: one, packId: "coins", at: morning },
        { ...bought, paymentId: other, packId: "supporter", at: noon },
      ]);
    });

    it("credits a payment once, however many times and however close together it's confirmed", async () => {
      const luna = await seenAccount();
      const one = randomUUID();

      const credited = await Promise.all([credit(luna, one), credit(luna, one)]);
      const again = await credit(luna, one);

      expect(credited.filter((balance) => balance === null)).toHaveLength(1);
      expect(again).toBeNull();
      expect(await store().findBalance(luna)).toEqual({ coins: 1100, xp: 50 });
    });

    it("keeps each gateway's payment IDs apart from another's", async () => {
      const luna = await seenAccount();
      const one = randomUUID();
      await credit(luna, one, { gateway: "xsolla" });

      expect(await credit(luna, one, { gateway: "razorpay" })).toEqual({ coins: 2100, xp: 50 });
    });

    it("leaves bought Coins out of the Coins a day's cap counts", async () => {
      const luna = await seenAccount();
      const one = randomUUID();
      await credit(luna, one, { at: morning });

      const pay = { accountId: luna, gameId: randomUUID(), againstHumans: true, coins: 20, xp: 0, at: new Date(noon) };
      const earnings = await store().payForGame(pay, { coins: 50, since: new Date(dayStart) }, economy);

      expect(earnings).toMatchObject({ coins: 20, coinCapLeft: 30 });
    });

    it("says whether it has seen an Account, by any ID it's given", async () => {
      const luna = await seenAccount();

      expect(await store().hasSeen(luna)).toBe(true);
      expect(await store().hasSeen(randomUUID())).toBe(false);
      expect(await store().hasSeen("not-an-account-id")).toBe(false);
    });
  });

  describe("Level rewards (ADR-0017)", () => {
    // A Level for every 100 XP.
    const withRewards: EconomyConfig = {
      ...economy,
      levelCurve: { base: 100, growth: 0 },
      levelRewards: { 1: ["raven"], 2: ["marble"], 3: ["laurels", "owl"] },
    };
    const raven = { cosmeticId: "raven", source: "level", level: 1, at: morning };
    const marble = { cosmeticId: "marble", source: "level", level: 2, at: noon };

    /** A new Account, seen, with 100 Coins and 50 XP, at Level 1. */
    const seenAccount = async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, signUpBonus, withRewards, new Date(morning));
      return accountId;
    };

    const gameWith = (accountId: string, xp: number) => {
      return { accountId, gameId: randomUUID(), againstHumans: true, coins: 0, xp, at: new Date(noon) };
    };
    const cap = { coins: 50, since: new Date(dayStart) };

    it("come with the Sign-up bonus, a Game's pay and an Achievement, each as from its Level", async () => {
      const luna = await seenAccount();
      expect(await store().findOwnedCosmetics(luna)).toEqual([raven]);

      await store().payForGame(gameWith(luna, 50), cap, withRewards);
      expect(await store().findOwnedCosmetics(luna)).toEqual([raven, marble]);

      const firstWin = { achievementId: "firstWin" as const, coins: 0, xp: 100, titleId: null };
      await store().grantAchievements(luna, [firstWin], withRewards, new Date(noon));
      expect(await store().findOwnedCosmetics(luna)).toEqual([
        raven,
        { cosmeticId: "laurels", source: "level", level: 3, at: noon },
        marble,
        { cosmeticId: "owl", source: "level", level: 3, at: noon },
      ]);
    });

    it("can be granted later, for the XP the Account already has", async () => {
      const luna = await seenAccount();
      await store().payForGame(gameWith(luna, 50), cap, economy);
      expect(await store().findOwnedCosmetics(luna)).toEqual([raven]);

      await store().grantLevelRewards(luna, withRewards, new Date(noon));

      expect(await store().findOwnedCosmetics(luna)).toEqual([raven, marble]);
    });

    it("leave a Cosmetic the Account already owns as it was", async () => {
      const luna = await seenAccount();
      await store().buyCosmetic(luna, "marble", 10, new Date(morning));

      await store().payForGame(gameWith(luna, 50), cap, withRewards);
      await store().grantLevelRewards(luna, withRewards, new Date(noon));

      expect(await store().findOwnedCosmetics(luna)).toEqual([
        { cosmeticId: "marble", source: "bought", level: null, at: morning },
        raven,
      ]);
    });

    it("count the XP of a Game and an Achievement paid at the same moment together", async () => {
      const luna = await seenAccount();
      const legend = { achievementId: "ludoLegend" as const, coins: 0, xp: 75, titleId: null };

      // Neither reaches Level 3, at 200 XP, without the other.
      await Promise.all([
        store().payForGame(gameWith(luna, 75), cap, withRewards),
        store().grantAchievements(luna, [legend], withRewards, new Date(noon)),
      ]);

      const owned = await store().findOwnedCosmetics(luna);
      expect(owned.map(({ cosmeticId }) => cosmeticId)).toEqual(["raven", "laurels", "marble", "owl"]);
    });
  });

  describe("Titles (ADR-0019)", () => {
    // Every Title given in a test, taken back after it, as the store is shared and an exclusive one has one holder.
    let given: Array<[accountId: string, titleId: TitleId]> = [];

    afterEach(async () => {
      for (const [accountId, titleId] of given) await store().takeBackTitle(accountId, titleId);
      given = [];
    });

    /** A new Account, seen. */
    const seenAccount = async () => {
      const accountId = randomUUID();
      await store().markSeen(accountId, signUpBonus, economy, new Date(morning));
      return accountId;
    };

    const give = (accountId: string, titleId: TitleId, { exclusive = false, at = morning } = {}) => {
      given.push([accountId, titleId]);
      return store().giveTitle(accountId, titleId, exclusive, new Date(at));
    };

    it("shows none for an Account that holds none", async () => {
      expect(await store().findShownTitle(await seenAccount())).toBeNull();
    });

    it("shows none until the Account's Player picks one it holds, then that one, until they pick another", async () => {
      const accountId = await seenAccount();
      await give(accountId, "elPresidente", { at: morning });
      await give(accountId, "firstLady", { at: noon });

      expect(await store().findShownTitle(accountId)).toBeNull();
      expect(await store().showTitle(accountId, "elPresidente")).toBe(true);
      expect(await store().findShownTitle(accountId)).toBe("elPresidente");
      expect(await store().showTitle(accountId, "firstLady")).toBe(true);
      expect(await store().findShownTitle(accountId)).toBe("firstLady");
      expect(await store().showTitle(accountId, null)).toBe(true);
      expect(await store().findShownTitle(accountId)).toBeNull();
    });

    it("shows no Title the Account doesn't hold, leaving the one it shows as it was", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];
      await give(luna, "elPresidente");
      await give(ginny, "firstLady");
      await store().showTitle(luna, "elPresidente");

      expect(await store().showTitle(luna, "firstLady")).toBe(false);
      expect(await store().findShownTitle(luna)).toBe("elPresidente");
    });

    it("shows none once the Title it shows is taken back", async () => {
      const accountId = await seenAccount();
      await give(accountId, "elPresidente");
      await store().showTitle(accountId, "elPresidente");

      expect(await store().takeBackTitle(accountId, "elPresidente")).toBe(true);
      expect(await store().findShownTitle(accountId)).toBeNull();
      // Given back, it isn't shown again until it's picked again.
      await give(accountId, "elPresidente");
      expect(await store().findShownTitle(accountId)).toBeNull();
    });

    it("finds the Titles the Account holds, the first it got first, each with the Achievement it's from", async () => {
      const accountId = await seenAccount();
      await give(accountId, "firstLady", { at: noon });
      await give(accountId, "elPresidente", { at: morning });

      expect(await store().findHeldTitles(accountId)).toEqual([
        { titleId: "elPresidente", achievementId: null, at: morning },
        { titleId: "firstLady", achievementId: null, at: noon },
      ]);
    });

    it("gives a Title only to an Account it has seen, and only once", async () => {
      const accountId = randomUUID();

      expect(await give(accountId, "elPresidente")).toBe("notSeen");
      await store().markSeen(accountId, signUpBonus, economy, new Date(morning));
      expect(await give(accountId, "elPresidente")).toBe("given");
      expect(await give(accountId, "elPresidente")).toBe("alreadyHeld");
      expect((await store().findHeldTitles(accountId)).map(({ titleId }) => titleId)).toEqual(["elPresidente"]);
    });

    it("gives an exclusive Title to one Account at a time, and to another once it's taken back", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];

      expect(await give(luna, "firstLady", { exclusive: true })).toBe("given");
      expect(await give(ginny, "firstLady", { exclusive: true })).toBe("heldByAnother");
      expect(await store().takeBackTitle(luna, "firstLady")).toBe(true);
      expect(await give(ginny, "firstLady", { exclusive: true })).toBe("given");
      expect(await store().findHeldTitles(luna)).toEqual([]);
      expect((await store().findHeldTitles(ginny)).map(({ titleId }) => titleId)).toEqual(["firstLady"]);
    });

    it("gives a Title that isn't exclusive to as many Accounts as are given it", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];

      expect(await give(luna, "elPresidente")).toBe("given");
      expect(await give(ginny, "elPresidente")).toBe("given");
    });

    it("gives an exclusive Title to only one of two Accounts given it at the same moment", async () => {
      const [luna, ginny] = [await seenAccount(), await seenAccount()];

      const results = await Promise.all([
        give(luna, "elPresidente", { exclusive: true }),
        give(ginny, "elPresidente", { exclusive: true }),
      ]);

      expect(results.toSorted()).toEqual(["given", "heldByAnother"]);
    });

    it("takes back nothing from an Account that doesn't hold the Title", async () => {
      expect(await store().takeBackTitle(await seenAccount(), "elPresidente")).toBe(false);
    });
  });
});

describe("the Account store in Postgres", () => {
  let pool: pg.Pool | undefined;

  afterEach(async () => {
    await pool?.end();
  });

  it("records neither a Game's pay nor its Level rewards when one of them fails", async () => {
    pool = createTestPool();
    const store = createPostgresAccountStore(pool);
    // One never seen can own nothing, so its reward fails.
    const accountId = randomUUID();
    const game = { accountId, gameId: randomUUID(), againstHumans: true, coins: 5, xp: 50, at: new Date(noon) };

    const pay = store.payForGame(
      game,
      { coins: 50, since: new Date(dayStart) },
      { ...economy, levelRewards: { 1: ["raven"] } },
    );

    await expect(pay).rejects.toThrow("account_cosmetics");
    expect(await store.findLedger(accountId)).toEqual([]);
  });
});
