// Achievements (ADR-0019): what the config says of each one, and how to tell what they give. The Achievements Ludo has
// are in `config/achievements.ts`.
import { achievementConfig } from "./config/achievements.js";
import type { Prize } from "./economy.js";
import type { GameMode } from "./rules.js";
import type { TitleId } from "./titles.js";

/** An Achievement, as the config defines it. */
export interface AchievementConfig {
  /** What every Player is shown, as it's written. */
  name: string;
  /** What an Account has to have done to earn it, in the Games that count (ADR-0018). */
  condition: AchievementCondition;
  /** What it gives, once: always some XP, and any Coins are outside the Coin cap (ADR-0012). */
  reward: Prize;
  /** The Title it gives too, if any, which no other Achievement gives, and which isn't exclusive. */
  title?: TitleId;
}

/**
 * What earns an Achievement, worked out from the finished Games that count, or from the ledger. Totals add up every Game
 * mode. Those Games include the ones the Account Left, unless it says otherwise.
 */
export type AchievementCondition =
  /** Winning this many Games. */
  | { type: "wins"; count: number }
  /** Winning a Game of each of these Game modes. */
  | { type: "winInEach"; modes: readonly GameMode[] }
  /** Finishing this many Games without Leaving. */
  | { type: "finished"; count: number }
  /** Capturing this many of opponents' Tokens. */
  | { type: "captures"; count: number }
  /** Bringing this many Tokens Home. */
  | { type: "tokensHome"; count: number }
  /**
   * Winning this many Games of the Game mode in a row: a Streak, which Leaving any Game of it against humans ends, even one
   * that doesn't count. Only a Game mode an Achievement names has Streaks.
   */
  | { type: "streak"; mode: GameMode; count: number }
  /** Having this many Rivals. */
  | { type: "rivals"; count: number }
  /** Beating one Rival this many times. */
  | { type: "winsAgainstOneRival"; count: number }
  /** Finishing a week first on the Leaderboard, or tied first. */
  | { type: "toppedWeek" }
  | OneGameCondition;

/** Playing one Game of the Game mode in which everything given here is true. What's left out can be anything. */
export interface OneGameCondition {
  type: "oneGame";
  mode: GameMode;
  /** Whether the Account won it, or lost it without Leaving. */
  outcome?: "won" | "lost";
  /** Whether it was won by play, rather than by every other Player Leaving. */
  byPlay?: true;
  /** Whether nobody Left it. */
  nobodyLeft?: true;
  /** How many Players it had, those who Left included. */
  players?: number;
  /** The fewest, and the most, opponents' Tokens the Account Captured. */
  minCaptures?: number;
  maxCaptures?: number;
  /** The fewest Tokens the Account brought Home. */
  minTokensHome?: number;
  /** The most Tokens any one opponent brought Home. */
  maxOpponentTokensHome?: number;
  /** The most Rounds it had. */
  maxRounds?: number;
}

/** The id of one of Ludo's Achievements, which the database keeps for each Account that has earned it. */
export type AchievementId = keyof typeof achievementConfig;

/** Some of Ludo's Achievements, or all of them, by id. */
export type Achievements = Partial<Record<AchievementId, AchievementConfig>>;

/** Whether the Title comes from an Achievement, so Ludo's owner can't give it. */
export const isTitleFromAchievement = (titleId: TitleId): boolean => {
  const achievements: AchievementConfig[] = Object.values(achievementConfig);
  return achievements.some(({ title }) => title === titleId);
};
