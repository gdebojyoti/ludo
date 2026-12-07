import { describe, expect, it } from "vitest";

import {
  dayEndsAt,
  dayStartedAt,
  levelOf,
  payout,
  payoutReason,
  signUpBonusFor,
  weekEndsAt,
  weekStartedAt,
  type EconomyConfig,
  type PayoutFor,
} from "./economy.js";

// Values of the tests' own, so tuning the real economy never breaks a test. The real values are checked in
// config/economy.test.ts.
const economy: EconomyConfig = {
  payouts: {
    classic: {
      prizes: {
        2: [{ coins: 20, xp: 100 }, { coins: 5, xp: 40 }],
        3: [{ coins: 30, xp: 120 }, { coins: 10, xp: 60 }, { coins: 0, xp: 30 }],
        4: [{ coins: 40, xp: 150 }, { coins: 20, xp: 90 }, { coins: 5, xp: 50 }, { coins: 0, xp: 30 }],
      },
      captureBonus: { coins: 2, xp: 3 },
      tokenHomeBonus: { coins: 1, xp: 2 },
      minRoundsBeforeForfeitPays: 5,
    },
    oneKillWin: {
      // Only the winner's and 2nd's: the rest repeat 2nd's.
      prizes: {
        2: [{ coins: 15, xp: 60 }, { coins: 0, xp: 20 }],
        3: [{ coins: 20, xp: 70 }, { coins: 0, xp: 20 }],
        4: [{ coins: 25, xp: 80 }, { coins: 0, xp: 20 }],
      },
      captureBonus: { coins: 0, xp: 0 },
      tokenHomeBonus: { coins: 0, xp: 0 },
      minRoundsBeforeForfeitPays: 2,
    },
  },
  aiXpFraction: 0.5,
  dailyCoinCap: 200,
  dailyReset: { utcOffsetMinutes: 330 },
  weeklyReset: { weekday: 3, utcOffsetMinutes: 330 },
  leaderboardSize: 50,
  signUpBonus: { coins: 100, xp: 50 },
  claimExtra: { coins: 60, xp: 250 },
  cosmetics: {},
  levelRewards: {},
  packs: {},
  levelCurve: { base: 100, growth: 5 },
};

/** A Player who finished a 4-Player Classic Game against humans, played for 8 Rounds, in this Standing. */
const finished = (standing: number, changes: Partial<PayoutFor> = {}): PayoutFor => {
  return {
    mode: "classic",
    players: 4,
    standing,
    left: false,
    againstHumans: true,
    rounds: 8,
    endedByForfeit: false,
    captures: 0,
    tokensHome: 0,
    ...changes,
  };
};

describe("the payout by Standing", () => {
  it.each([
    [1, { coins: 40, xp: 150 }],
    [2, { coins: 20, xp: 90 }],
    [3, { coins: 5, xp: 50 }],
    [4, { coins: 0, xp: 30 }],
  ])("pays Standing %i of 4 by the Game mode's prizes, the winner the most", (standing, prize) => {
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

  it("pays each Game mode by its own prizes", () => {
    expect(payout(finished(1, { mode: "oneKillWin" }), economy)).toEqual({ coins: 25, xp: 80 });
    expect(payout(finished(2, { mode: "oneKillWin" }), economy)).toEqual({ coins: 0, xp: 20 });
  });

  it.each([3, 4])("pays Standing %i, past the end of the prizes listed, as the last one listed", (standing) => {
    expect(payout(finished(standing, { mode: "oneKillWin" }), economy)).toEqual({ coins: 0, xp: 20 });
  });

  it("pays a Standing past the end of a list of the winner's alone as the winner", () => {
    const { classic } = economy.payouts;
    const prizes = { ...classic.prizes, 2: [{ coins: 9, xp: 9 }] } satisfies typeof classic.prizes;
    const winnerOnly = { ...economy, payouts: { ...economy.payouts, classic: { ...classic, prizes } } };

    expect(payout(finished(2, { players: 2 }), winnerOnly)).toEqual({ coins: 9, xp: 9 });
  });
});

describe("the bonuses for Captures and Tokens Home", () => {
  it("add the Game mode's bonus for each Capture and each Token Home to what the Standing pays", () => {
    // 2nd of 4 pays 20 Coins and 90 XP, 2 Captures 4 and 6 more, and 3 Tokens Home 3 and 6 more.
    expect(payout(finished(2, { captures: 2, tokensHome: 3 }), economy)).toEqual({ coins: 27, xp: 102 });
  });

  it("add nothing in a Game mode whose bonuses are none", () => {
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

describe("a payout of nothing", () => {
  it("is what a Player who Left earns", () => {
    expect(payout(finished(4, { left: true }), economy)).toEqual({ coins: 0, xp: 0 });
  });

  it("is what everyone earns in a Game ended by forfeit before the minimum number of Rounds", () => {
    expect(payout(finished(1, { endedByForfeit: true, rounds: 4 }), economy)).toEqual({ coins: 0, xp: 0 });
  });

  it("isn't what a Game ended by forfeit at the minimum number of Rounds pays", () => {
    expect(payout(finished(1, { endedByForfeit: true, rounds: 5 }), economy)).toEqual({ coins: 40, xp: 150 });
  });

  it("takes each Game mode's own minimum number of Rounds", () => {
    // One Kill Win's minimum is 2 Rounds, and Classic's 5.
    const forfeitIn = (mode: PayoutFor["mode"]) => finished(1, { mode, players: 2, endedByForfeit: true, rounds: 2 });

    expect(payout(forfeitIn("oneKillWin"), economy)).toEqual({ coins: 15, xp: 60 });
    expect(payout(forfeitIn("classic"), economy)).toEqual({ coins: 0, xp: 0 });
  });

  it("isn't what a Game won early, but not by forfeit, pays", () => {
    const quickWin = finished(1, { mode: "oneKillWin", players: 2, rounds: 1 });

    expect(payout(quickWin, economy)).toEqual({ coins: 15, xp: 60 });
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

describe("why a payout is less than the Standing pays against humans", () => {
  it("is nothing for a Game against humans", () => {
    expect(payoutReason(finished(1), economy)).toBeNull();
  });

  it("is that the Game ended too early, when it ended by forfeit before the minimum number of Rounds", () => {
    expect(payoutReason(finished(1, { endedByForfeit: true, rounds: 4 }), economy)).toBe("endedEarly");
  });

  it("is only that the Game ended too early, even when every opponent was an AI Player, as it pays nothing", () => {
    const againstAi = finished(1, { endedByForfeit: true, rounds: 4, againstHumans: false });

    expect(payoutReason(againstAi, economy)).toBe("endedEarly");
  });

  it("is nothing for a Game ended by forfeit at the minimum number of Rounds", () => {
    expect(payoutReason(finished(1, { endedByForfeit: true, rounds: 5 }), economy)).toBeNull();
  });

  it("is that every opponent was an AI Player", () => {
    expect(payoutReason(finished(2, { againstHumans: false }), economy)).toBe("onlyAiOpponents");
  });

  it("is nothing for a Player who Left, who earns nothing whatever the Game", () => {
    expect(payoutReason(finished(4, { left: true, againstHumans: false }), economy)).toBeNull();
  });
});

describe("the Sign-up bonus", () => {
  it("is the config's, for an Account that isn't claiming a Game", () => {
    expect(signUpBonusFor(false, economy)).toEqual({ coins: 100, xp: 50 });
  });

  it("adds the claim's extra, in Coins and XP, for an Account created to claim the Game just finished", () => {
    expect(signUpBonusFor(true, economy)).toEqual({ coins: 160, xp: 300 });
  });
});

describe("the Level", () => {
  it.each([
    [0, { level: 1, xpIntoLevel: 0, xpForNextLevel: 105 }],
    [104, { level: 1, xpIntoLevel: 104, xpForNextLevel: 105 }],
    [105, { level: 2, xpIntoLevel: 0, xpForNextLevel: 115 }],
    [300, { level: 3, xpIntoLevel: 80, xpForNextLevel: 125 }],
    [16_905, { level: 50, xpIntoLevel: 0, xpForNextLevel: 595 }],
  ])("of an Account with %i XP follows the curve, each Level taking 10 XP more than the one before", (xp, level) => {
    expect(levelOf(xp, economy)).toEqual(level);
  });

  it("starts exactly at each Level's XP, with a point less still the Level before, up to Level 1,000", () => {
    for (let level = 2; level <= 1_000; level++) {
      const passed = level - 1;
      const xp = 100 * passed + 5 * passed * passed;

      expect(levelOf(xp, economy).level).toBe(level);
      expect(levelOf(xp - 1, economy).level).toBe(level - 1);
    }
  });

  it("is one more for each Level's worth of XP on a curve that doesn't grow", () => {
    const flat = { ...economy, levelCurve: { base: 200, growth: 0 } };

    expect(levelOf(470, flat)).toEqual({ level: 3, xpIntoLevel: 70, xpForNextLevel: 200 });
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

describe("the end of the day the Coin cap counts", () => {
  it.each([
    ["at 00:00 IST, the reset itself", "2026-11-29T18:30:00.000Z", "2026-11-30T18:30:00.000Z"],
    ["late in the IST day, early in the UTC one", "2026-11-30T03:00:00.000Z", "2026-11-30T18:30:00.000Z"],
    ["just before the next 00:00 IST", "2026-11-30T18:29:59.999Z", "2026-11-30T18:30:00.000Z"],
  ])("is the next 00:00 IST, when the cap resets: %s", (_, now, end) => {
    expect(dayEndsAt(new Date(now), economy.dailyReset).toISOString()).toBe(end);
  });
});

describe("the start of the week the Leaderboard counts", () => {
  it.each([
    ["at Wednesday 00:00 IST, the reset itself", "2026-12-01T18:30:00.000Z", "2026-12-01T18:30:00.000Z"],
    ["just before the reset, still the week before", "2026-12-01T18:29:59.000Z", "2026-11-24T18:30:00.000Z"],
    ["on Wednesday in IST but Tuesday in UTC", "2026-12-01T20:00:00.000Z", "2026-12-01T18:30:00.000Z"],
    ["late on Tuesday in IST, the week's last day", "2026-12-08T18:00:00.000Z", "2026-12-01T18:30:00.000Z"],
  ])("%s", (_, now, start) => {
    expect(weekStartedAt(new Date(now), economy.weeklyReset).toISOString()).toBe(start);
  });
});

describe("the end of the week the Leaderboard counts", () => {
  it.each([
    ["at Wednesday 00:00 IST, the reset itself", "2026-12-01T18:30:00.000Z", "2026-12-08T18:30:00.000Z"],
    ["on Sunday", "2026-12-06T06:30:00.000Z", "2026-12-08T18:30:00.000Z"],
  ])("%s", (_, now, end) => {
    expect(weekEndsAt(new Date(now), economy.weeklyReset).toISOString()).toBe(end);
  });
});
