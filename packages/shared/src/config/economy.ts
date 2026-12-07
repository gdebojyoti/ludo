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
  // Placeholders until the Cosmetics research settles the catalogue (#63), with ids the real ones won't want, and names
  // that say so. Those with no price can only be earned. The Locker lists them in this order. The art of the Avatars,
  // Profile frames and Token finishes is in the web app's `AvatarArt.tsx`, `ProfileFrame.tsx` and `TokenFinish.tsx`.
  // The Avatars are from the Locker's design, Owl and Fox, named before they had any, drawn as a moon and a leaf. The
  // Yellow Frame is one of the test frames (#113).
  cosmetics: {
    placeholderGlitter: { name: "Placeholder Glitter", slot: "tokenFinish", price: null },
    placeholderStripes: { name: "Placeholder Stripes", slot: "tokenFinish", price: 100 },
    placeholderOwl: { name: "Placeholder Moon", slot: "avatar", price: 100 },
    placeholderFox: { name: "Placeholder Leaf", slot: "avatar", price: null },
    placeholderSun: { name: "Placeholder Sun", slot: "avatar", price: 150 },
    placeholderStar: { name: "Placeholder Star", slot: "avatar", price: 250 },
    placeholderCrown: { name: "Placeholder Crown", slot: "avatar", price: 400 },
    placeholderYellowFrame: { name: "Placeholder Yellow Frame", slot: "profileFrame", price: null },
    placeholderWotChristmasFrame: { name: "Placeholder Xmas Frame", slot: "profileFrame", price: null },
    placeholderNeonFrame: { name: "Placeholder Neon Frame", slot: "profileFrame", price: null },
    placeholderNeonBreakoutFrame: { name: "Placeholder Breakout Frame", slot: "profileFrame", price: null },
  },
  // Placeholders too, until the rewards are decided. Only a Cosmetic with no price can be one.
  levelRewards: {
    3: ["placeholderYellowFrame", "placeholderWotChristmasFrame", "placeholderFox"],
    4: ["placeholderNeonFrame"],
    5: ["placeholderGlitter"],
    15: ["placeholderNeonBreakoutFrame"],
  },
  // As Xsolla's sandbox catalog has them, until the packs are decided. The Supporter pack gives only its Coins until the
  // rest of it is built (#79).
  packs: {
    coins1000: { name: "1000 Coins", coins: 1000 },
    supporterPack: { name: "Supporter Pack", coins: 2000 },
  },
};
