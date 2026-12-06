// Profiles: what Players can see of an Account, worked out from the results of the finished Games it played, its XP, its
// Achievements, what it has equipped, and its name and its Rivals' in `accounts`. The weekly Leaderboard is worked out
// from the Accounts' ledgers.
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
import type { Cosmetics } from "./cosmetics.js";
import type { Clock } from "./game-service.js";
import type { GameResultStore } from "./game-results.js";
import { playerNameFrom } from "./identity.js";
import { titleName } from "./snapshot.js";
import type { FindAccountNames } from "./sessions.js";

export const createProfiles = (
  results: GameResultStore,
  accounts: AccountStore,
  achievements: AchievementService,
  cosmetics: Cosmetics,
  findAccountNames: FindAccountNames,
  economy: EconomyConfig,
  now: Clock,
) => {
  /** The Player name of the Account, from these names in `accounts`; null if it has none to show. */
  const playerNameOf = (accountId: string, names: Map<string, string>): string | null => {
    const name = names.get(accountId);
    return name === undefined ? null : playerNameFrom(name);
  };

  /**
   * The Profile of the Account with this ID, as the viewer sees it, with their record against it, if the viewer is
   * signed in to another Account.
   */
  const profileOf = async (accountId: string, viewerAccountId: string | null): Promise<ProfileSnapshot> => {
    const against = viewerAccountId !== null && viewerAccountId !== accountId;
    const [names, balance, titleId, shown, stats, earned, record] = await Promise.all([
      findAccountNames([accountId]),
      accounts.findBalance(accountId),
      accounts.findShownTitle(accountId),
      cosmetics.findShownBy(accountId),
      results.findStats(accountId),
      achievements.namesOf(accountId),
      against ? results.findRecord(viewerAccountId, accountId) : null,
    ]);
    const { level } = levelOf(balance.xp, economy);
    return {
      playerName: playerNameOf(accountId, names),
      title: titleName(titleId),
      cosmetics: shown,
      level,
      stats,
      achievements: earned,
      record,
    };
  };

  /** The Account's own Profile, with its Rivals, each by its Player name, with the Avatar and Profile frame it wears. */
  const ownProfile = async (accountId: string): Promise<OwnProfileSnapshot> => {
    const [titleId, shown, stats, earned, rivals] = await Promise.all([
      accounts.findShownTitle(accountId),
      cosmetics.findShownBy(accountId),
      results.findStats(accountId),
      achievements.namesOf(accountId),
      results.findRivals(accountId, maxRivals),
    ]);
    const rivalIds = rivals.map((rival) => rival.accountId);
    const [names, profileRefs, looks] = await Promise.all([
      findAccountNames(rivalIds),
      accounts.findProfileRefs(rivalIds),
      cosmetics.findLooks(rivalIds),
    ]);
    return {
      title: titleName(titleId),
      cosmetics: shown,
      stats,
      achievements: earned,
      rivals: rivals.map(({ accountId: rivalId, wins, losses }) => {
        return {
          playerName: playerNameOf(rivalId, names),
          avatar: looks.get(rivalId)?.avatar ?? null,
          profileFrame: looks.get(rivalId)?.profileFrame ?? null,
          profileRef: profileRefs.get(rivalId) ?? null,
          wins,
          losses,
        };
      }),
    };
  };

  /** This week's Leaderboard, with the viewer's own place, if they're signed in and on it. */
  const leaderboard = async (viewerAccountId: string | null): Promise<LeaderboardSnapshot> => {
    const since = weekStartedAt(now(), economy.weeklyReset);
    const { top, own } = await accounts.findLeaderboard(since, economy.leaderboardSize, viewerAccountId);
    const accountIds = [...top, ...(own ? [own] : [])].map(({ accountId }) => accountId);
    const [names, looks] = await Promise.all([findAccountNames(accountIds), cosmetics.findLooks(accountIds)]);
    const entry = ({ accountId, profileRef, place, weekXp, xp }: LeaderboardPlace): LeaderboardEntry => {
      return {
        place,
        playerName: playerNameOf(accountId, names),
        avatar: looks.get(accountId)?.avatar ?? null,
        profileFrame: looks.get(accountId)?.profileFrame ?? null,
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
