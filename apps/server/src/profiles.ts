// Profiles: what Players can see of an Account, worked out from the results of the finished Games it played, its XP, its
// Achievements, and, for its Rivals, their names in `accounts`. The weekly Leaderboard is worked out from the Accounts'
// ledgers.
import {
  levelOf,
  maxRivals,
  weekStartedAt,
  type EconomyConfig,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type OwnProfileSnapshot,
  type ProfileSnapshot,
} from "@ludo/shared";

import type { AccountStore, LeaderboardPlace } from "./account-store.js";
import type { AchievementService } from "./achievements.js";
import type { Clock } from "./game-service.js";
import type { GameResultStore } from "./game-results.js";
import { playerNameFrom } from "./identity.js";
import { titleName } from "./snapshot.js";
import type { FindAccountNames } from "./sessions.js";

export const createProfiles = (
  results: GameResultStore,
  accounts: AccountStore,
  achievements: AchievementService,
  findAccountNames: FindAccountNames,
  economy: EconomyConfig,
  now: Clock,
) => {
  /**
   * The Profile of the Account with this ID, as the viewer sees it, with their record against it, if the viewer is
   * signed in to another Account.
   */
  const profileOf = async (accountId: string, viewerAccountId: string | null): Promise<ProfileSnapshot> => {
    const against = viewerAccountId !== null && viewerAccountId !== accountId;
    const [balance, titleId, stats, earned, record] = await Promise.all([
      accounts.findBalance(accountId),
      accounts.findShownTitle(accountId),
      results.findStats(accountId),
      achievements.namesOf(accountId),
      against ? results.findRecord(viewerAccountId, accountId) : null,
    ]);
    const { level } = levelOf(balance.xp, economy);
    return { title: titleName(titleId), level, stats, achievements: earned, record };
  };

  /** The Account's own Profile, with its Rivals, each by its Player name. */
  const ownProfile = async (accountId: string): Promise<OwnProfileSnapshot> => {
    const [titleId, stats, earned, rivals] = await Promise.all([
      accounts.findShownTitle(accountId),
      results.findStats(accountId),
      achievements.namesOf(accountId),
      results.findRivals(accountId, maxRivals),
    ]);
    const names = await findAccountNames(rivals.map((rival) => rival.accountId));
    return {
      title: titleName(titleId),
      stats,
      achievements: earned,
      rivals: rivals.map(({ accountId: rivalId, wins, losses }) => {
        const name = names.get(rivalId);
        return { playerName: name === undefined ? null : playerNameFrom(name), wins, losses };
      }),
    };
  };

  /** This week's Leaderboard, with the viewer's own place, if they're signed in and on it, each by Player name. */
  const leaderboard = async (viewerAccountId: string | null): Promise<LeaderboardSnapshot> => {
    const since = weekStartedAt(now(), economy.weeklyReset);
    const { top, own } = await accounts.findLeaderboard(since, economy.leaderboardSize, viewerAccountId);
    const names = await findAccountNames([...top, ...(own ? [own] : [])].map(({ accountId }) => accountId));
    const entry = ({ accountId, profileRef, place, weekXp, xp }: LeaderboardPlace): LeaderboardEntry => {
      const name = names.get(accountId);
      return {
        place,
        playerName: name === undefined ? null : playerNameFrom(name),
        level: levelOf(xp, economy).level,
        xp: weekXp,
        profileRef,
      };
    };
    return { top: top.map(entry), own: own && entry(own) };
  };

  return { profileOf, ownProfile, leaderboard };
};

export type Profiles = ReturnType<typeof createProfiles>;
