// Achievements (ADR-0019), granted by reconciling, as Level rewards are (ADR-0017): an Account is granted every one whose
// condition it meets and that it hasn't earned yet, once the result of a Game it was in is kept, and again when it
// connects. Every condition is worked out from what's kept, so nothing needs backfilling.
import {
  weekStartedAt,
  type AchievementCondition,
  type AchievementConfig,
  type AchievementId,
  type Achievements,
  type EconomyConfig,
  type GameMode,
  type OneGameCondition,
} from "@ludo/shared";

import { sum, type AccountStore } from "./account-store.js";
import type { GameNotifier } from "./game-notifier.js";
import { endedByForfeit, type GameResult, type GameResultStore, type PlayerResult } from "./game-results.js";
import type { Clock } from "./game-service.js";

export const createAchievements = (
  results: GameResultStore,
  accounts: AccountStore,
  notifier: GameNotifier,
  achievements: Achievements,
  economy: EconomyConfig,
  now: Clock,
) => {
  const all = Object.entries(achievements) as Array<[AchievementId, AchievementConfig]>;

  /** Grants the Account every Achievement it meets and hasn't earned yet, and says whether there were any. */
  const grantMet = async (accountId: string): Promise<boolean> => {
    const earned = (await accounts.findAchievements(accountId)).map(({ achievementId }) => achievementId);
    const unearned = all.filter(([id]) => !earned.includes(id));
    if (unearned.length === 0) return false;
    const at = now();
    // Adding up every past week's Leaderboard is only worth it for an Account that can still earn something by it.
    const needsWeeks = unearned.some(([, { condition }]) => condition.type === "toppedWeek");
    const [counted, toppedAWeek] = await Promise.all([
      results.findResultsThatCount(accountId),
      needsWeeks && accounts.hasToppedAWeek(accountId, weekStartedAt(at, economy.weeklyReset)),
    ]);
    const history = historyOf(accountId, counted);
    const met = unearned.filter(([, { condition }]) => isMet(condition, history, toppedAWeek));
    if (met.length === 0) return false;
    const grants = met.map(([achievementId, { reward, title }]) => {
      return { achievementId, coins: reward.coins, xp: reward.xp, titleId: title ?? null };
    });
    // None if another connection, or another Game, granted them at the same moment.
    return (await accounts.grantAchievements(accountId, grants, at)).length > 0;
  };

  /** Sends every tab signed in to the Account its balance, or logs that it couldn't be read. */
  const sendBalance = async (accountId: string) => {
    try {
      notifier.publishBalance(accountId, await accounts.findBalance(accountId));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`The balance of Account ${accountId} couldn't be sent:`, reason);
    }
  };

  /**
   * Grants the Account, as it connects, every Achievement it meets and hasn't earned yet, and sends the tabs already signed
   * in to it its new balance. If that fails, such as while the database is down, it's logged, and they're granted the next
   * time.
   */
  const grantOnConnecting = async (accountId: string): Promise<void> => {
    try {
      if (await grantMet(accountId)) await sendBalance(accountId);
    } catch (error) {
      logNotGranted(accountId, error);
    }
  };

  /**
   * Grants the Account, once the result of a Game it was in is kept, every Achievement it meets and hasn't earned yet, as
   * `grantOnConnecting` does, and returns the names of those it has earned since the Game ended. That's read back rather
   * than taken from what was granted here, as a tab connecting since the Game ended may have been first to grant them.
   */
  const grantAfterGame = async (accountId: string, endedAt: Date): Promise<string[]> => {
    try {
      await grantMet(accountId);
      const names = await namesOf(accountId, endedAt);
      if (names.length > 0) await sendBalance(accountId);
      return names;
    } catch (error) {
      logNotGranted(accountId, error);
      return [];
    }
  };

  /**
   * The names of the Achievements the Account has earned, since this time if it's given, the newest first. One since
   * dropped from the config is left out.
   */
  const namesOf = async (accountId: string, since = new Date(0)): Promise<string[]> => {
    const earned = await accounts.findAchievements(accountId);
    return earned
      .filter(({ at }) => new Date(at) >= since)
      .flatMap(({ achievementId }) => achievements[achievementId as AchievementId]?.name ?? []);
  };

  return { grantOnConnecting, grantAfterGame, namesOf };
};

const logNotGranted = (accountId: string, error: unknown) => {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`The Achievements of Account ${accountId} couldn't be granted:`, reason);
};

export type AchievementService = ReturnType<typeof createAchievements>;

/** A finished Game an Account was in, from its own side. */
interface PlayedGame {
  result: GameResult;
  own: PlayerResult;
  opponents: PlayerResult[];
  won: boolean;
}

/** Each of these results, as the Account with this ID played it. */
const historyOf = (accountId: string, results: GameResult[]): PlayedGame[] => {
  return results.flatMap((result) => {
    const own = result.players.find((player) => player.accountId === accountId);
    if (!own) return [];
    return [{ result, own, opponents: result.players.filter((player) => player !== own), won: own.standing === 1 }];
  });
};

/**
 * Whether an Account meets the condition, from every Game it played that counts, the first to end first, and whether it
 * has topped a week's Leaderboard.
 */
const isMet = (condition: AchievementCondition, history: PlayedGame[], toppedAWeek: boolean): boolean => {
  const wins = history.filter(({ won }) => won);
  switch (condition.type) {
    case "wins":
      return wins.length >= condition.count;
    case "winInEach":
      return condition.modes.every((mode) => wins.some(({ result }) => result.mode === mode));
    case "finished":
      return history.filter(({ own }) => !own.left).length >= condition.count;
    case "captures":
      return sum(history.map(({ own }) => own.captures)) >= condition.count;
    case "tokensHome":
      return sum(history.map(({ own }) => own.tokensHome)) >= condition.count;
    case "streak":
      return longestStreak(history, condition.mode) >= condition.count;
    case "rivals":
      return gamesWithEachRival(history).length >= condition.count;
    case "winsAgainstOneRival":
      return gamesWithEachRival(wins).some((games) => games >= condition.count);
    case "toppedWeek":
      return toppedAWeek;
    case "oneGame":
      return history.some((game) => isGameLike(condition, game));
  }
};

/** Whether everything the condition asks of one Game is true of this one. A Game with no Rounds kept had too many. */
const isGameLike = (condition: OneGameCondition, { result, own, opponents, won }: PlayedGame): boolean => {
  const { minCaptures = 0, maxCaptures = Infinity, minTokensHome = 0 } = condition;
  const { maxOpponentTokensHome = Infinity, maxRounds = Infinity } = condition;
  return result.mode === condition.mode &&
    (condition.outcome !== "won" || won) &&
    (condition.outcome !== "lost" || (!won && !own.left)) &&
    (!condition.byPlay || !endedByForfeit(result.players)) &&
    (!condition.nobodyLeft || result.players.every((player) => !player.left)) &&
    (condition.players === undefined || result.players.length === condition.players) &&
    own.captures >= minCaptures &&
    own.captures <= maxCaptures &&
    own.tokensHome >= minTokensHome &&
    opponents.every((opponent) => opponent.tokensHome <= maxOpponentTokensHome) &&
    (result.rounds ?? Infinity) <= maxRounds;
};

/** The longest Streak there has been in the Game mode: a win adds one, and a loss or Leaving ends it. */
const longestStreak = (history: PlayedGame[], mode: GameMode): number => {
  let streak = 0;
  let longest = 0;
  for (const { won } of history.filter(({ result }) => result.mode === mode)) {
    streak = won ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return longest;
};

/** How many of these Games each Rival was in. */
const gamesWithEachRival = (games: PlayedGame[]): number[] => {
  const rivalIds = games.flatMap(({ opponents }) => opponents.flatMap(({ accountId }) => accountId ?? []));
  return [...Map.groupBy(rivalIds, (rivalId) => rivalId).values()].map((together) => together.length);
};
