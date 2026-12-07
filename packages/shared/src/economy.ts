// The economy (ADR-0012): what its config holds, and the rules worked out from it, the payout for a finished Game and
// the day the Coin cap counts. The values Ludo runs with are in `config/economy.ts`.
import type { CosmeticConfig } from "./cosmetics.js";
import type { GameMode } from "./rules.js";

/** Some Coins and XP. */
export interface Prize {
  coins: number;
  xp: number;
}

/** How many Players a Game can have. */
export type PlayerCount = 2 | 3 | 4;

/**
 * Every amount, price, threshold, cap and reset time Coins and XP are paid by, in one config, so the server, which
 * awards and charges them, and the web app, which shows them, never disagree.
 */
export interface EconomyConfig {
  /** What a Game pays, for each Game mode, in the same shape for every one, so one rule pays them all. */
  payouts: Record<GameMode, GameModePayout>;
  /** The fraction of its XP a Game pays when every opponent is an AI Player, rounded down. Such a Game pays no Coins. */
  aiXpFraction: number;
  /** The most Coins an Account can earn from Games in a day. Coins bought and the Sign-up bonus don't count. */
  dailyCoinCap: number;
  /** When each day the Coin cap counts starts: 00:00 at this many minutes ahead of UTC. */
  dailyReset: { utcOffsetMinutes: number };
  /**
   * When each week the Leaderboard counts starts: 00:00 on this day of the week, 0 for Sunday to 6 for Saturday, at this
   * many minutes ahead of UTC.
   */
  weeklyReset: { weekday: number; utcOffsetMinutes: number };
  /** The most Accounts the Leaderboard lists, besides the viewer's own place. */
  leaderboardSize: number;
  /** What an Account gets, once, the first time Ludo sees it. Its Coins are outside the Coin cap. */
  signUpBonus: Prize;
  /**
   * What the Sign-up bonus adds for an Account created to claim the Game just finished, from its Result screen. More
   * than any one Game pays, so a claim always gives more than the Game would have, without paying the Game itself.
   */
  claimExtra: Prize;
  /**
   * The XP the Levels take (ADR-0017): reaching Level L takes `base × (L − 1) + growth × (L − 1)²` in all, from Level 1
   * at no XP, so each Level takes `2 × growth` more than the one before.
   */
  levelCurve: LevelCurve;
  /**
   * The Cosmetics there are, by the id the database keeps for each Account that owns one. An id is never renamed or used
   * again, as the database would still have it: a Cosmetic that's dropped is retired instead.
   */
  cosmetics: Record<string, CosmeticConfig>;
  /**
   * The ids of the Cosmetics each Level gives, by Level: only Cosmetics, never Coins, and only those that are never sold
   * (ADR-0017). A Level that gives none is left out.
   */
  levelRewards: Record<number, string[]>;
  /**
   * What's bought with money (ADR-0021), the Coin packs and the Supporter pack, by the id the ledger keeps for each
   * purchase, so an id is never renamed or used again. Their prices are kept by the payment gateway.
   */
  packs: Record<string, PackConfig>;
}

/** Something bought with money: a Coin pack, or the Supporter pack. */
export interface PackConfig {
  name: string;
  /** The Coins it gives, outside the Coin cap. */
  coins: number;
}

/** The two numbers the Level curve is worked out from (ADR-0017). */
export interface LevelCurve {
  base: number;
  growth: number;
}

/** What a Game of one Game mode pays. A Game mode that has no bonus sets it to none. */
export interface GameModePayout {
  /**
   * What each Standing pays, for each number of Players: the winner's first. A Standing past the end of the list is
   * paid as the last one listed, so Standings that pay the same needn't be repeated.
   */
  prizes: Record<PlayerCount, [Prize, ...Prize[]]>;
  /** What each opponent's Token a Player Captured adds to their pay. */
  captureBonus: Prize;
  /** What each of a Player's Tokens Home at the end adds to their pay. */
  tokenHomeBonus: Prize;
  /**
   * The fewest Rounds a Game won by forfeit must have begun for it to pay anyone, or count at all (ADR-0018). A Game won
   * by play counts however short it is.
   */
  minRoundsBeforeForfeitPays: number;
}

/** What a Player's payout is worked out from, once the Game is won. */
export interface PayoutFor {
  mode: GameMode;
  /** How many Players were given a Seat, those who Left included. */
  players: number;
  /** Their Standing, counting from 1: Players who tie share the higher place. */
  standing: number;
  /** Whether they Left the Game during play. */
  left: boolean;
  /** Whether at least one other Player joined through the web app, as a Guest or an Account. */
  againstHumans: boolean;
  /** How many Rounds were played: the winner's own Turns, counting the one the Game ended in. */
  rounds: number;
  /** Whether the Game was won by every other Player Leaving. */
  endedByForfeit: boolean;
  /** How many opponents' Tokens they Captured. */
  captures: number;
  /** How many of their Tokens were Home at the end. */
  tokensHome: number;
}

const nothing: Prize = { coins: 0, xp: 0 };

/**
 * The Coins and XP a Player earns from a won Game, before the Coin cap: what their Standing pays in their Game mode,
 * with its bonus for each Capture and each Token Home. A Player who Left earns nothing, and so does everyone in a Game
 * ended by forfeit too soon. A Game where every opponent is an AI Player pays no Coins, and a fraction of the XP.
 */
export const payout = (player: PayoutFor, economy: EconomyConfig): Prize => {
  if (player.left) return nothing;
  if (endedTooSoon(player, economy)) return nothing;
  const prize = prizeFor(player, economy);
  if (player.againstHumans) return prize;
  return { coins: 0, xp: Math.floor(prize.xp * economy.aiXpFraction) };
};

/**
 * Whether the Game was won by forfeit before its Game mode's minimum Rounds, so it pays no one, and doesn't count
 * (ADR-0018).
 */
export const endedTooSoon = (
  { mode, endedByForfeit, rounds }: Pick<PayoutFor, "mode" | "endedByForfeit" | "rounds">,
  economy: EconomyConfig,
): boolean => {
  return endedByForfeit && rounds < economy.payouts[mode].minRoundsBeforeForfeitPays;
};

/** Why a Game paid a Player less than their Standing pays against humans. */
export type PayoutReason = "endedEarly" | "onlyAiOpponents";

/**
 * Why a Player's payout from a won Game is less than their Standing pays against humans, or null if it isn't: the Game
 * ended by forfeit too soon to pay anyone, or every opponent was an AI Player. A Game ended too soon says only that, as
 * it pays nothing whoever played it. A Player who Left has no reason: they earn nothing, whatever the Game.
 */
export const payoutReason = (player: PayoutFor, economy: EconomyConfig): PayoutReason | null => {
  if (player.left) return null;
  if (endedTooSoon(player, economy)) return "endedEarly";
  if (!player.againstHumans) return "onlyAiOpponents";
  return null;
};

/**
 * The Sign-up bonus an Account gets the first time Ludo sees it, with the claim's extra if it was created to claim the
 * Game just finished (ADR-0012).
 */
export const signUpBonusFor = (claimGame: boolean, { signUpBonus, claimExtra }: EconomyConfig): Prize => {
  if (!claimGame) return signUpBonus;
  return { coins: signUpBonus.coins + claimExtra.coins, xp: signUpBonus.xp + claimExtra.xp };
};

/** An Account's Level, worked out from all the XP it has. */
export interface LevelProgress {
  /** Its Level, from 1. */
  level: number;
  /** The XP it has towards the next Level. */
  xpIntoLevel: number;
  /** The XP the next Level takes, from the start of this one. */
  xpForNextLevel: number;
}

/** The Level an Account with this much XP is at, and how far it is towards the next. */
export const levelOf = (xp: number, { levelCurve }: EconomyConfig): LevelProgress => {
  // The Levels passed, from solving the curve for this XP. The square root can be a point off on a Level's boundary, so
  // it's checked against the curve in whole numbers.
  let passed = Math.max(estimateLevelsPassed(xp, levelCurve), 0);
  while (passed > 0 && xpToPass(passed, levelCurve) > xp) passed--;
  while (xpToPass(passed + 1, levelCurve) <= xp) passed++;
  const start = xpToPass(passed, levelCurve);
  return { level: passed + 1, xpIntoLevel: xp - start, xpForNextLevel: xpToPass(passed + 1, levelCurve) - start };
};

/** A Cosmetic a Level gives. */
export interface LevelReward {
  level: number;
  /** Its id in the config. */
  cosmeticId: string;
}

/** Every reward an Account with this much XP has reached: those of its own Level, and of every Level before it. */
export const levelRewardsReached = (xp: number, economy: EconomyConfig): LevelReward[] => {
  const { level: reached } = levelOf(xp, economy);
  return Object.entries(economy.levelRewards)
    .map(([level, cosmeticIds]) => ({ level: Number(level), cosmeticIds }))
    .filter(({ level }) => level <= reached)
    .flatMap(({ level, cosmeticIds }) => cosmeticIds.map((cosmeticId) => ({ level, cosmeticId })));
};

/** All the XP it takes to pass this many Levels, from Level 1. */
const xpToPass = (levels: number, { base, growth }: LevelCurve): number => {
  return base * levels + growth * levels * levels;
};

/** How many Levels this much XP passes, from solving the curve, which can be a point off. */
const estimateLevelsPassed = (xp: number, { base, growth }: LevelCurve): number => {
  if (growth === 0) return Math.floor(xp / base);
  return Math.floor((Math.sqrt(base * base + 4 * growth * xp) - base) / (2 * growth));
};

/** What the Player's Standing pays in their Game mode, with its bonuses, against humans. */
const prizeFor = ({ mode, players, standing, captures, tokensHome }: PayoutFor, economy: EconomyConfig): Prize => {
  const { prizes, captureBonus, tokenHomeBonus } = economy.payouts[mode];
  const listed = prizes[players as PlayerCount] ?? [nothing];
  // A Standing past the end of the list is paid as the last one listed.
  const prize = listed[Math.min(standing, listed.length) - 1] ?? nothing;
  return {
    coins: prize.coins + captures * captureBonus.coins + tokensHome * tokenHomeBonus.coins,
    xp: prize.xp + captures * captureBonus.xp + tokensHome * tokenHomeBonus.xp,
  };
};

const dayLength = 24 * 60 * 60_000;
/** How long a week on the Leaderboard is, in milliseconds. */
export const weekLength = 7 * dayLength;

/** When the day the Coin cap counts started, as of `now`: the latest reset at or before it. */
export const dayStartedAt = (now: Date, { utcOffsetMinutes }: EconomyConfig["dailyReset"]): Date => {
  const offset = utcOffsetMinutes * 60_000;
  // Shifted to the reset's own time, a day starts at a whole number of days since 1970.
  const local = now.getTime() + offset;
  return new Date(local - (((local % dayLength) + dayLength) % dayLength) - offset);
};

/** When the day the Coin cap counts, as of `now`, ends, and the cap resets: the next reset after it. */
export const dayEndsAt = (now: Date, dailyReset: EconomyConfig["dailyReset"]): Date => {
  return new Date(dayStartedAt(now, dailyReset).getTime() + dayLength);
};

/** When the week the Leaderboard counts started, as of `now`: the latest reset at or before it. */
export const weekStartedAt = (now: Date, { weekday, utcOffsetMinutes }: EconomyConfig["weeklyReset"]): Date => {
  const offset = utcOffsetMinutes * 60_000;
  // Shifted to the reset's own time, 1 January 1970 was a Thursday, day 4, so a week starts on its weekday that many
  // days, and a whole number of weeks, since then.
  const local = now.getTime() + offset;
  const sinceStart = local - (weekday - 4) * dayLength;
  return new Date(local - (((sinceStart % weekLength) + weekLength) % weekLength) - offset);
};

/** When the week the Leaderboard counts, as of `now`, ends, and the Leaderboard resets: the next reset after it. */
export const weekEndsAt = (now: Date, weeklyReset: EconomyConfig["weeklyReset"]): Date => {
  return new Date(weekStartedAt(now, weeklyReset).getTime() + weekLength);
};
