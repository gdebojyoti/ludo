// Profiles: what Players can see of an Account, worked out from the results of the finished Games it played, its XP,
// and, for its Rivals, their names in `accounts`.
import {
  levelOf,
  maxRivals,
  type EconomyConfig,
  type OwnProfileSnapshot,
  type ProfileSnapshot,
} from "@ludo/shared";

import type { AccountStore } from "./account-store.js";
import type { GameResultStore } from "./game-results.js";
import { playerNameFrom } from "./identity.js";
import type { FindAccountNames } from "./sessions.js";

export const createProfiles = (
  results: GameResultStore,
  accounts: AccountStore,
  findAccountNames: FindAccountNames,
  economy: EconomyConfig,
) => {
  /**
   * The Profile of the Account with this ID, as the viewer sees it, with their record against it, if the viewer is
   * signed in to another Account.
   */
  const profileOf = async (accountId: string, viewerAccountId: string | null): Promise<ProfileSnapshot> => {
    const against = viewerAccountId !== null && viewerAccountId !== accountId;
    const [balance, stats, record] = await Promise.all([
      accounts.findBalance(accountId),
      results.findStats(accountId),
      against ? results.findRecord(viewerAccountId, accountId) : null,
    ]);
    return { level: levelOf(balance.xp, economy).level, stats, record };
  };

  /** The Account's own Profile, with its Rivals, each by its Player name. */
  const ownProfile = async (accountId: string): Promise<OwnProfileSnapshot> => {
    const [stats, rivals] = await Promise.all([results.findStats(accountId), results.findRivals(accountId, maxRivals)]);
    const names = await findAccountNames(rivals.map((rival) => rival.accountId));
    return {
      stats,
      rivals: rivals.map(({ accountId: rivalId, wins, losses }) => {
        const name = names.get(rivalId);
        return { playerName: name === undefined ? null : playerNameFrom(name), wins, losses };
      }),
    };
  };

  return { profileOf, ownProfile };
};

export type Profiles = ReturnType<typeof createProfiles>;
