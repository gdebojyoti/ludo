// The economy Ludo runs with (ADR-0012). What each value means is in `EconomyConfig`, in `../economy.ts`.
import type { EconomyConfig } from "../economy.js";

export const economyConfig: EconomyConfig = {
  // Coins and XP for a Classic Game, by the number of Players, then by Standing, the winner's first.
  classic: {
    2: [{ coins: 20, xp: 100 }, { coins: 5, xp: 40 }],
    3: [{ coins: 30, xp: 120 }, { coins: 10, xp: 60 }, { coins: 0, xp: 30 }],
    4: [{ coins: 40, xp: 150 }, { coins: 20, xp: 90 }, { coins: 5, xp: 50 }, { coins: 0, xp: 30 }],
  },
  oneKillWin: {
    // Coins and XP for the winner, by the number of Players.
    winner: { 2: { coins: 15, xp: 60 }, 3: { coins: 20, xp: 70 }, 4: { coins: 25, xp: 80 } },
    // XP for every other Player who finishes.
    baseXp: 20,
  },
  // Against AI Players only: this much of the XP, and no Coins.
  aiXpFraction: 0.5,
  minTurnsBeforeForfeitPays: 10,
  dailyCoinCap: 200,
  // 00:00 IST, India being 5 hours 30 minutes ahead of UTC all year.
  dailyReset: { utcOffsetMinutes: 330 },
  signUpBonus: { coins: 100, xp: 50 },
};
