// The economy Ludo runs with (ADR-0012). What each value means is in `EconomyConfig`, in `../economy.ts`, and the rules
// these values must keep are checked in `economy.test.ts`, beside this file.
import type { EconomyConfig } from "../economy.js";

export const economyConfig: EconomyConfig = {
  // For each Game mode, Coins and XP by the number of Players, then by Standing, the winner's first. A Standing past
  // the end of a list is paid as the last one listed. Then what each Capture and each Token Home at the end adds.
  payouts: {
    classic: {
      prizes: {
        2: [{ coins: 20, xp: 100 }, { coins: 5, xp: 40 }],
        3: [{ coins: 30, xp: 120 }, { coins: 10, xp: 60 }, { coins: 0, xp: 30 }],
        4: [{ coins: 40, xp: 150 }, { coins: 20, xp: 90 }, { coins: 5, xp: 50 }, { coins: 0, xp: 30 }],
      },
      // bonuses kept to a minimum for now; will likely be increased in the near future after tuning
      captureBonus: { coins: 0, xp: 1 },
      tokenHomeBonus: { coins: 0, xp: 1 },
      minRoundsBeforeForfeitPays: 10,
    },
    oneKillWin: {
      // Every Player but the winner shares 2nd, as nobody brings a Token Home.
      prizes: {
        2: [{ coins: 15, xp: 60 }, { coins: 0, xp: 20 }],
        3: [{ coins: 20, xp: 70 }, { coins: 0, xp: 20 }],
        4: [{ coins: 25, xp: 80 }, { coins: 0, xp: 20 }],
      },
      // no bonuses for capture and reaching home, as they are not valid for OKW
      captureBonus: { coins: 0, xp: 0 },
      tokenHomeBonus: { coins: 0, xp: 0 },
      minRoundsBeforeForfeitPays: 3,
    },
  },
  // Against AI Players only: this much of the XP, and no Coins.
  aiXpFraction: 0.5,
  dailyCoinCap: 200,
  // 00:00 IST, India being 5 hours 30 minutes ahead of UTC all year.
  dailyReset: { utcOffsetMinutes: 330 },
  // Wednesday 00:00 IST.
  weeklyReset: { weekday: 3, utcOffsetMinutes: 330 },
  leaderboardSize: 50,
  signUpBonus: { coins: 75, xp: 175 },
  // Added to the Sign-up bonus for an Account created to claim the Game just finished: more than any one Game pays.
  claimExtra: { coins: 50, xp: 200 },
  // Reaching Level L takes 100 × (L − 1) + 5 × (L − 1)² XP in all (ADR-0017): 105 XP from Level 1, then 10 more for
  // each Level after.
  levelCurve: { base: 100, growth: 5 },
  // Placeholders until the Cosmetics research settles the catalogue (#63), with ids the real ones won't want. Those with
  // no price can only be earned.
  cosmetics: {
    placeholderGlitter: { name: "Glitter", slot: "tokenFinish", price: 150 },
    placeholderStripes: { name: "Stripes", slot: "tokenFinish", price: 100 },
    placeholderOwl: { name: "Owl", slot: "avatar", price: 100 },
    placeholderFox: { name: "Fox", slot: "avatar", price: 100 },
    placeholderVines: { name: "Vines", slot: "profileFrame", price: 200 },
    placeholderMidnight: { name: "Midnight", slot: "theme", price: 300 },
    placeholderMarble: { name: "Marble", slot: "tokenFinish", price: null },
    placeholderLaurels: { name: "Laurels", slot: "profileFrame", price: null },
  },
  // Placeholders too, until the rewards are decided. Only a Cosmetic with no price can be one.
  levelRewards: {
    5: ["placeholderMarble"],
    10: ["placeholderLaurels"],
  },
};
