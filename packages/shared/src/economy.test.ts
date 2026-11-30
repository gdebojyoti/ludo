import { describe, expect, it } from "vitest";

import { dayStartedAt, payout, type EconomyConfig, type PayoutFor } from "./economy.js";

// Values of the tests' own, so tuning the real economy never breaks a test.
const economy: EconomyConfig = {
  classic: {
    prizes: {
      2: [{ coins: 20, xp: 100 }, { coins: 5, xp: 40 }],
      3: [{ coins: 30, xp: 120 }, { coins: 10, xp: 60 }, { coins: 0, xp: 30 }],
      4: [{ coins: 40, xp: 150 }, { coins: 20, xp: 90 }, { coins: 5, xp: 50 }, { coins: 0, xp: 30 }],
    },
    captureBonus: { coins: 2, xp: 3 },
    tokenHomeBonus: { coins: 1, xp: 2 },
  },
  oneKillWin: {
    winner: { 2: { coins: 15, xp: 60 }, 3: { coins: 20, xp: 70 }, 4: { coins: 25, xp: 80 } },
    baseXp: 20,
  },
  aiXpFraction: 0.5,
  minTurnsBeforeForfeitPays: 10,
  dailyCoinCap: 200,
  dailyReset: { utcOffsetMinutes: 330 },
  signUpBonus: { coins: 100, xp: 50 },
};

/** A Player who finished a 4-Player Classic Game against humans, played for 30 Turns, in this Standing. */
const finished = (standing: number, changes: Partial<PayoutFor> = {}): PayoutFor => {
  return {
    mode: "classic",
    players: 4,
    standing,
    left: false,
    againstHumans: true,
    turnsPlayed: 30,
    endedByForfeit: false,
    captures: 0,
    tokensHome: 0,
    ...changes,
  };
};

describe("the payout for a Classic Game", () => {
  it.each([
    [1, { coins: 40, xp: 150 }],
    [2, { coins: 20, xp: 90 }],
    [3, { coins: 5, xp: 50 }],
    [4, { coins: 0, xp: 30 }],
  ])("pays Standing %i of 4 by the config, the winner the most", (standing, prize) => {
    expect(payout(finished(standing), economy)).toEqual(prize);
  });

  it.each([
    [2, 1, { coins: 20, xp: 100 }],
    [2, 2, { coins: 5, xp: 40 }],
    [3, 1, { coins: 30, xp: 120 }],
    [3, 3, { coins: 0, xp: 30 }],
  ])("pays by the number of Players: of %i, Standing %i", (players, standing, prize) => {
    expect(payout(finished(standing, { players }), economy)).toEqual(prize);
  });

  it("pays Players who tie the higher place they share, as their Standing is", () => {
    // Two Players tied behind the winner both have Standing 2.
    expect(payout(finished(2), economy)).toEqual({ coins: 20, xp: 90 });
  });
});

describe("the payout for a One Kill Win Game", () => {
  it.each([
    [2, { coins: 15, xp: 60 }],
    [3, { coins: 20, xp: 70 }],
    [4, { coins: 25, xp: 80 }],
  ])("pays the winner of %i Players by the config", (players, prize) => {
    expect(payout(finished(1, { mode: "oneKillWin", players }), economy)).toEqual(prize);
  });

  it("pays every other Player who finishes the base XP, and no Coins", () => {
    expect(payout(finished(2, { mode: "oneKillWin" }), economy)).toEqual({ coins: 0, xp: 20 });
  });
});

describe("a payout of nothing", () => {
  it("is what a Player who Left earns", () => {
    expect(payout(finished(4, { left: true }), economy)).toEqual({ coins: 0, xp: 0 });
  });

  it("is what everyone earns in a Game ended by forfeit before the minimum number of Turns", () => {
    expect(payout(finished(1, { endedByForfeit: true, turnsPlayed: 9 }), economy)).toEqual({ coins: 0, xp: 0 });
  });

  it("isn't what a Game ended by forfeit at the minimum number of Turns pays", () => {
    expect(payout(finished(1, { endedByForfeit: true, turnsPlayed: 10 }), economy)).toEqual({ coins: 40, xp: 150 });
  });

  it("isn't what a Game won early, but not by forfeit, pays", () => {
    const quickWin = finished(1, { mode: "oneKillWin", players: 2, turnsPlayed: 3 });

    expect(payout(quickWin, economy)).toEqual({ coins: 15, xp: 60 });
  });
});

describe("the bonuses for Captures and Tokens Home, in Classic", () => {
  it("add the config's bonus for each Capture and each Token Home to what the Standing pays", () => {
    // 2nd of 4 pays 20 Coins and 90 XP, 2 Captures 4 and 6 more, and 3 Tokens Home 3 and 6 more.
    expect(payout(finished(2, { captures: 2, tokensHome: 3 }), economy)).toEqual({ coins: 27, xp: 102 });
  });

  it("are only for Classic: a One Kill Win winner's Capture adds nothing", () => {
    expect(payout(finished(1, { mode: "oneKillWin", players: 2, captures: 1 }), economy)).toEqual({ coins: 15, xp: 60 });
  });

  it("aren't paid to a Player who Left", () => {
    expect(payout(finished(4, { left: true, captures: 3, tokensHome: 2 }), economy)).toEqual({ coins: 0, xp: 0 });
  });

  it("pay no Coins, and the same fraction of their XP, when every opponent is an AI Player", () => {
    // 1st of 4 pays 150 XP, and 4 Tokens Home 8 more: half of 158.
    const againstAi = finished(1, { againstHumans: false, tokensHome: 4 });

    expect(payout(againstAi, economy)).toEqual({ coins: 0, xp: 79 });
  });
});

describe("the payout for a Game where every opponent is an AI Player", () => {
  it("is no Coins, and the config's fraction of the XP", () => {
    expect(payout(finished(1, { againstHumans: false }), economy)).toEqual({ coins: 0, xp: 75 });
  });

  it("rounds the XP down", () => {
    expect(payout(finished(1, { mode: "oneKillWin", players: 3, againstHumans: false }), economy))
      .toEqual({ coins: 0, xp: 35 });
    expect(payout(finished(2, { players: 2, againstHumans: false }), { ...economy, aiXpFraction: 0.3 }))
      .toEqual({ coins: 0, xp: 12 });
  });
});

describe("the start of the day the Coin cap counts", () => {
  it.each([
    ["at 00:00 IST, the reset itself", "2026-11-29T18:30:00.000Z", "2026-11-29T18:30:00.000Z"],
    ["just after 00:00 IST", "2026-11-29T18:30:01.000Z", "2026-11-29T18:30:00.000Z"],
    ["late in the IST day, early in the UTC one", "2026-11-30T03:00:00.000Z", "2026-11-29T18:30:00.000Z"],
    ["just before the next 00:00 IST", "2026-11-30T18:29:59.999Z", "2026-11-29T18:30:00.000Z"],
  ])("is the latest 00:00 IST: %s", (_, now, start) => {
    expect(dayStartedAt(new Date(now), economy.dailyReset).toISOString()).toBe(start);
  });
});
