// Checks the economy Ludo runs with, so a change to its values can't break a rule ADR-0012 or the economy's own rules
// set. The rules that use it are tested with values of their own, in ../economy.test.ts.
import { describe, expect, it } from "vitest";

import { payout, type PlayerCount, type Prize } from "../economy.js";
import { gameModes } from "../rules.js";
import { isTheme } from "../settings.js";
import { economyConfig } from "./economy.js";

const playerCounts: PlayerCount[] = [2, 3, 4];

const { payouts } = economyConfig;

/** Each Game mode's prizes for each number of Players, labelled, for `it.each`. */
const prizeLists = gameModes.flatMap((mode) => {
  return playerCounts.map((players) => [`${mode}, ${players} Players`, players, payouts[mode].prizes[players]] as const);
});

/** Every amount the config pays, labelled by where it is. */
const everyPrize: Array<[string, Prize]> = [
  ...prizeLists.flatMap(([label, , prizes]) => prizes.map((prize, index): [string, Prize] => {
    return [`${label}, Standing ${index + 1}`, prize];
  })),
  ...gameModes.flatMap((mode): Array<[string, Prize]> => [
    [`${mode}, Capture bonus`, payouts[mode].captureBonus],
    [`${mode}, Token Home bonus`, payouts[mode].tokenHomeBonus],
  ]),
  ["Sign-up bonus", economyConfig.signUpBonus],
  ["claim's extra", economyConfig.claimExtra],
];

// More Captures than one Player makes in a Game in practice. A Game has no fixed limit on Captures, so the most it pays
// is worked out for this many.
const mostCaptures = 30;

/**
 * The most Coins, and the most XP, any one Game pays a Player: the winner's, against humans, with every Token Home and
 * `mostCaptures` Captures, in each Game mode and for each number of Players.
 */
const mostAnyGamePays = () => {
  const winners = gameModes.flatMap((mode) => playerCounts.map((players) => payout({
    mode,
    players,
    standing: 1,
    left: false,
    againstHumans: true,
    rounds: 100,
    endedByForfeit: false,
    captures: mostCaptures,
    tokensHome: 4,
  }, economyConfig)));
  return { coins: Math.max(...winners.map(({ coins }) => coins)), xp: Math.max(...winners.map(({ xp }) => xp)) };
};

describe("the economy config", () => {
  it.each(everyPrize)("pays whole numbers of Coins and XP, never fewer than none: %s", (_, { coins, xp }) => {
    expect(Number.isInteger(coins) && coins >= 0).toBe(true);
    expect(Number.isInteger(xp) && xp >= 0).toBe(true);
  });

  it.each(prizeLists)("lists no more Standings than there are Players: %s", (_, players, prizes) => {
    expect(prizes.length).toBeLessThanOrEqual(players);
  });

  it.each(prizeLists)("pays the winner the most, and no Standing more than the one above it: %s", (_, __, prizes) => {
    prizes.slice(1).forEach((prize, index) => {
      const above = prizes[index] as Prize;
      expect(prize.coins).toBeLessThanOrEqual(above.coins);
      expect(prize.xp).toBeLessThanOrEqual(above.xp);
    });
  });

  it.each(playerCounts)("pays Coins in One Kill Win only to the winner, of %i Players (ADR-0012)", (players) => {
    const [, ...others] = payouts.oneKillWin.prizes[players];

    expect(others.map(({ coins }) => coins)).toEqual(others.map(() => 0));
  });

  it("pays no bonus for Captures or Tokens Home in One Kill Win", () => {
    expect(payouts.oneKillWin.captureBonus).toEqual({ coins: 0, xp: 0 });
    expect(payouts.oneKillWin.tokenHomeBonus).toEqual({ coins: 0, xp: 0 });
  });

  it("pays a fraction of the XP, from none to all of it, when every opponent is an AI Player", () => {
    expect(economyConfig.aiXpFraction).toBeGreaterThanOrEqual(0);
    expect(economyConfig.aiXpFraction).toBeLessThanOrEqual(1);
  });

  it.each(gameModes)("needs a whole number of Rounds, at least 1, before a Game ended by forfeit pays: %s", (mode) => {
    const { minRoundsBeforeForfeitPays } = payouts[mode];

    expect(Number.isInteger(minRoundsBeforeForfeitPays)).toBe(true);
    expect(minRoundsBeforeForfeitPays).toBeGreaterThanOrEqual(1);
  });

  it("caps the Coins earned in a day at a whole number, never fewer than none", () => {
    expect(Number.isInteger(economyConfig.dailyCoinCap) && economyConfig.dailyCoinCap >= 0).toBe(true);
  });

  it("puts Levels on a curve of whole numbers: at least 1 XP for each Level, growing by none or more (ADR-0017)", () => {
    const { base, growth } = economyConfig.levelCurve;

    expect(Number.isInteger(base) && base >= 1).toBe(true);
    expect(Number.isInteger(growth) && growth >= 0).toBe(true);
  });

  it("adds more for a claim than any one Game pays, in Coins and in XP (ADR-0012)", () => {
    const most = mostAnyGamePays();

    expect(economyConfig.claimExtra.coins).toBeGreaterThan(most.coins);
    expect(economyConfig.claimExtra.xp).toBeGreaterThan(most.xp);
  });

  it.each(Object.entries(economyConfig.cosmetics))(
    "names the Cosmetic %s with something to show, and prices it at a whole number of Coins, if it's sold",
    (_, { name, price }) => {
      expect(name.trim()).toBe(name);
      expect(name).not.toBe("");
      expect(price === null || (Number.isInteger(price) && price > 0)).toBe(true);
    },
  );

  it.each(Object.entries(economyConfig.levelRewards))(
    "gives at Level %s only Cosmetics in the catalogue that are never sold (ADR-0017)",
    (level, cosmeticIds) => {
      expect(Number.isInteger(Number(level)) && Number(level) >= 1).toBe(true);
      expect(cosmeticIds.map((cosmeticId) => economyConfig.cosmetics[cosmeticId]?.price))
        .toEqual(cosmeticIds.map(() => null));
    },
  );

  it("gives each Cosmetic at no more than one Level", () => {
    const given = Object.values(economyConfig.levelRewards).flat();

    expect(new Set(given).size).toBe(given.length);
  });

  it("sells neither Christmas nor Heritage, which are free for every Player", () => {
    expect(Object.keys(economyConfig.cosmetics).filter(isTheme)).toEqual([]);
  });

  it("resets the Coin cap at 00:00 IST, 5 hours 30 minutes ahead of UTC (ADR-0012)", () => {
    expect(economyConfig.dailyReset).toEqual({ utcOffsetMinutes: 330 });
  });
});
