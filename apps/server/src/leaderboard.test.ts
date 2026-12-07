import type { EconomyConfig, Prize, Slot } from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryAccountStore } from "./account-store.js";
import { startServer, type Player, type TestServer } from "./testing.js";

// Values of the tests' own, so tuning the real economy never breaks a test. A Game won by forfeit pays from its first
// Round, so a Game won by every other Player Leaving at once pays its winner, 100 XP, or 50 against an AI Player.
const noBonuses = { captureBonus: { coins: 0, xp: 0 }, tokenHomeBonus: { coins: 0, xp: 0 } };
const winnerFirst: [Prize, ...Prize[]] = [{ coins: 20, xp: 100 }, { coins: 5, xp: 40 }];
const payout = {
  prizes: { 2: winnerFirst, 3: winnerFirst, 4: winnerFirst },
  ...noBonuses,
  minRoundsBeforeForfeitPays: 0,
};

const economy: EconomyConfig = {
  payouts: { classic: payout, oneKillWin: payout },
  aiXpFraction: 0.5,
  dailyCoinCap: 200,
  dailyReset: { utcOffsetMinutes: 330 },
  weeklyReset: { weekday: 3, utcOffsetMinutes: 330 },
  leaderboardSize: 2,
  signUpBonus: { coins: 100, xp: 50 },
  claimExtra: { coins: 60, xp: 250 },
  cosmetics: {
    owl: { name: "Owl", slot: "avatar", price: 10 },
    vines: { name: "Vines", slot: "profileFrame", price: 10 },
  },
  levelRewards: {},
  packs: {},
  levelCurve: { base: 200, growth: 0 },
};

// Wednesday 2 December 2026, at noon IST. The week started at 00:00 IST that day, 18:30 UTC the day before.
const wednesdayNoon = "2026-12-02T06:30:00.000Z";
const tuesdayNight = "2026-12-01T17:30:00.000Z";
const weekStart = "2026-12-01T18:30:00.000Z";
const nextWeekStart = "2026-12-08T18:30:00.000Z";

let server: TestServer;
let time = Date.parse(wednesdayNoon);

beforeEach(async () => {
  time = Date.parse(wednesdayNoon);
  server = await startServer({ economy, now: () => new Date(time) });
});

afterEach(async () => {
  await server.close();
});

/** A new browser, signed in to a new Account with this Google name, and that Account's ID. */
const signedIn = (name: string): { player: Player; accountId: string } => {
  const player = server.createPlayer();
  return { player, accountId: player.signIn({ name }) };
};

/**
 * A Game the `winner` hosts, and wins once the other Player, an AI Player or a Guest unless it's given, Leaves, waiting
 * until the winner's Account is paid.
 */
const wins = async (winner: { player: Player; accountId: string }, loser: Player | "ai" = server.createPlayer()) => {
  const paidBefore = await gamesPaid(winner.accountId);
  const { host, gameCode } = await server.hostInLobby({ player: winner.player });
  if (loser === "ai") {
    const ai = await server.connectAi();
    expect((await ai.joinGame(gameCode)).isError).toBe(false);
    await host.startGame();
    await ai.leaveGame();
  } else {
    const loserTab = await server.playerInLobby(gameCode, { player: loser });
    await host.startGame();
    await loserTab.leaveGame();
  }
  await vi.waitFor(async () => expect(await gamesPaid(winner.accountId)).toBe(paidBefore + 1));
};

const gamesPaid = async (accountId: string) => {
  return (await server.ledger(accountId)).filter(({ source }) => source === "game").length;
};

/** The Player's Account buys the Cosmetic and equips it. */
const equip = async (player: Player, slot: Slot, cosmeticId: string) => {
  const tab = await server.playerWithNoGame(player);
  expect(await tab.buyCosmetic(cosmeticId)).toEqual({ ok: true });
  expect(await tab.equipCosmetic(slot, cosmeticId)).toEqual({ ok: true });
};

/** This week's Leaderboard, as a new tab of `viewer`, a new Guest unless it's given, sees it. */
const leaderboardSeenBy = async (viewer: Player = server.createPlayer()) => {
  const tab = await server.playerWithNoGame(viewer);
  const reply = await tab.leaderboard();
  if (!reply.ok) throw new Error(`The Leaderboard was refused: ${reply.reason}`);
  return reply.leaderboard;
};

describe("the Leaderboard", () => {
  it("ranks Accounts by XP from Games against humans this week, by Player name, Level and that XP", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    const cho = signedIn("Cho Chang");
    await wins(luna, ginny.player);
    await wins(luna);
    await wins(ginny);
    // Against an AI Player, so it counts towards Cho's Level, but not here.
    await wins(cho, "ai");
    await wins(cho, "ai");
    await wins(cho, "ai");

    const { top, own } = await leaderboardSeenBy();

    expect(top).toEqual([
      // 50 XP from the Sign-up bonus and 200 from Games: Level 2.
      {
        place: 1,
        playerName: "Luna Lovegood",
        avatar: null,
        profileFrame: null,
        level: 2,
        xp: 200,
        profileRef: expect.any(String),
      },
      {
        place: 2,
        playerName: "Ginny Weasley",
        avatar: null,
        profileFrame: null,
        level: 1,
        xp: 100,
        profileRef: expect.any(String),
      },
    ]);
    expect(own).toBeNull();
  });

  it("never carries an Account ID", async () => {
    const luna = signedIn("Luna Lovegood");
    await wins(luna);

    const leaderboard = await leaderboardSeenBy(luna.player);

    expect(leaderboard.top).toHaveLength(1);
    expect(JSON.stringify(leaderboard)).not.toContain(luna.accountId);
  });

  it("gives Accounts on the same XP one place, the first to reach it listed first", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    await wins(ginny);
    time += 1000;
    await wins(luna);

    const { top } = await leaderboardSeenBy();

    expect(top.map(({ place, playerName }) => ({ place, playerName }))).toEqual([
      { place: 1, playerName: "Ginny Weasley" },
      { place: 1, playerName: "Luna Lovegood" },
    ]);
  });

  it("lists at most the config's size, with the viewer's own place, even below them", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    const cho = signedIn("Cho Chang");
    for (let game = 0; game < 3; game++) await wins(luna);
    for (let game = 0; game < 2; game++) await wins(ginny);
    await wins(cho);

    const { top, own } = await leaderboardSeenBy(cho.player);

    expect(top.map(({ playerName }) => playerName)).toEqual(["Luna Lovegood", "Ginny Weasley"]);
    expect(own).toEqual({
      place: 3,
      playerName: "Cho Chang",
      avatar: null,
      profileFrame: null,
      level: 1,
      xp: 100,
      profileRef: expect.any(String),
    });
    expect((await leaderboardSeenBy(luna.player)).own).toMatchObject({ place: 1, playerName: "Luna Lovegood" });
  });

  it("has each Account's equipped Avatar and Profile frame, even if it hasn't connected since a restart", async () => {
    const accounts = createMemoryAccountStore();
    const restart = async (cosmetics = economy.cosmetics) => {
      await server.close();
      server = await startServer({ economy: { ...economy, cosmetics }, now: () => new Date(time), accounts });
    };
    await restart();
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    const cho = signedIn("Cho Chang");
    for (let game = 0; game < 3; game++) await wins(luna);
    for (let game = 0; game < 2; game++) await wins(ginny);
    await wins(cho);
    await equip(luna.player, "avatar", "owl");
    await equip(ginny.player, "profileFrame", "vines");
    await equip(cho.player, "avatar", "owl");
    await restart();
    const choAgain = server.createPlayer();
    choAgain.signIn({ accountId: cho.accountId, name: "Cho Chang" });

    const { top, own } = await leaderboardSeenBy(choAgain);

    expect(top.map(({ avatar, profileFrame }) => [avatar, profileFrame])).toEqual([["owl", null], [null, "vines"]]);
    expect(own).toMatchObject({ place: 3, avatar: "owl", profileFrame: null });

    // Once the owl and the vines are dropped from the catalogue.
    await restart({});
    const dropped = (await leaderboardSeenBy()).top;
    expect(dropped.map(({ avatar, profileFrame }) => [avatar, profileFrame])).toEqual([[null, null], [null, null]]);
  });

  it("has no own place for an Account with no XP from Games against humans this week", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    await wins(luna);
    await wins(ginny, "ai");

    expect((await leaderboardSeenBy(ginny.player)).own).toBeNull();
  });

  it("counts only XP earned since the last Wednesday 00:00 IST, and starts again at the next", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    time = Date.parse(tuesdayNight);
    await wins(luna);
    time = Date.parse(weekStart);
    await wins(ginny);

    expect((await leaderboardSeenBy()).top.map(({ playerName }) => playerName)).toEqual(["Ginny Weasley"]);

    time = Date.parse(nextWeekStart);
    expect((await leaderboardSeenBy()).top).toEqual([]);
  });
});

describe("a Profile opened from the Leaderboard", () => {
  it("is the Account's, by its Profile ref, with the viewer's record against it", async () => {
    const luna = signedIn("Luna Lovegood");
    const ginny = signedIn("Ginny Weasley");
    await wins(luna, ginny.player);
    const [lunaEntry] = (await leaderboardSeenBy()).top;
    const ginnyTab = await server.playerWithNoGame(ginny.player);

    expect(await ginnyTab.playerProfile({ profileRef: lunaEntry?.profileRef ?? "" })).toEqual({
      ok: true,
      profile: {
        playerName: "Luna Lovegood",
        title: null,
        cosmetics: {},
        level: 1,
        stats: {
          classic: { played: 1, won: 1, captures: 0, tokensHome: 0 },
          oneKillWin: { played: 0, won: 0, captures: 0, tokensHome: 0 },
        },
        achievements: [],
        record: { wins: 0, losses: 1 },
      },
    });
  });

  it("opens for a Guest with no Game, with no record", async () => {
    const luna = signedIn("Luna Lovegood");
    await wins(luna);
    const [lunaEntry] = (await leaderboardSeenBy()).top;
    const guestTab = await server.playerWithNoGame();

    expect(await guestTab.playerProfile({ profileRef: lunaEntry?.profileRef ?? "" })).toMatchObject({
      ok: true,
      profile: { record: null },
    });
  });

  it("is refused for a Profile ref no Account has", async () => {
    const tab = await server.playerWithNoGame();
    const replies = ["not a ref", "00000000-0000-4000-8000-000000000000", 7, null].map((profileRef) => {
      return new Promise((resolve) => tab.sendUnchecked("playerProfile", { profileRef }, resolve));
    });

    for (const reply of await Promise.all(replies)) expect(reply).toEqual({ ok: false, reason: "noProfile" });
  });
});
