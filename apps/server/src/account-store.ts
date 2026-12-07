// What Ludo keeps of each Account it has seen: that it has seen it, its settings, its ledger of Coins and XP, its Titles
// and its Cosmetics. The Account itself belongs to `accounts` (ADR-0014), and Ludo knows it by its ID. Like the result
// store, it's an interface, with an in-memory version for the server tests, so they don't need a database.
import { randomUUID } from "node:crypto";

import {
  isTitleId,
  levelRewardsReached,
  weekLength,
  type AchievementId,
  type EconomyConfig,
  type Earnings,
  type EquippedCosmetics,
  type Prize,
  type Settings,
  type Slot,
  type TitleId,
} from "@ludo/shared";

import { compare } from "./game-results.js";

/** What of an Account's equipped Cosmetics shows beside its name in a list, such as on the Leaderboard. */
export type Looks = Pick<EquippedCosmetics, "avatar" | "profileFrame">;

/**
 * One change to an Account's Coins or XP, never edited once it's recorded, saying where it came from (ADR-0012). The
 * Coin balance is the sum of the Coins in them all.
 */
export interface LedgerEntry {
  coins: number;
  xp: number;
  source: "signUpBonus" | "game" | "achievement" | "cosmetic" | "purchase";
  /** The ID of the Game it was earned in; null for anything but a Game. */
  gameId: string | null;
  /** Whether that Game was against humans; null for anything but a Game. */
  againstHumans: boolean | null;
  /** The id of the Achievement it was earned by; null for anything but an Achievement. */
  achievementId: string | null;
  /** The id of the Cosmetic it paid for, its Coins below zero; null for anything but a Cosmetic. */
  cosmeticId: string | null;
  /** The payment gateway that took the money for a pack; null for anything but a purchase. */
  gateway: string | null;
  /** The gateway's own ID for that payment; null for anything but a purchase. */
  paymentId: string | null;
  /** The id of the pack bought; null for anything but a purchase. */
  packId: string | null;
  /** When it was recorded, as an ISO 8601 time. */
  at: string;
}

/** What one Account earned from one won Game, before the Coin cap. */
export interface GamePay extends Prize {
  accountId: string;
  gameId: string;
  againstHumans: boolean;
  /** When the Game was won. */
  at: Date;
}

/** An Achievement to grant an Account, with what it gives. */
export interface AchievementGrant extends Prize {
  achievementId: AchievementId;
  /** The Title it gives, if any. */
  titleId: TitleId | null;
}

/** An Achievement an Account has earned. */
export interface EarnedAchievement {
  /** Its id in the config, or the one it had there before it was dropped. */
  achievementId: string;
  /** When it was granted, as an ISO 8601 time. */
  at: string;
}

/** A Cosmetic an Account owns. */
export interface OwnedCosmetic {
  /** Its id in the config, or the one it had there before it was dropped. */
  cosmeticId: string;
  /** How it came: bought with Coins, or given by a Level. */
  source: "bought" | "level";
  /** The Level that gave it; null for anything but a Level. */
  level: number | null;
  /** When it came, as an ISO 8601 time. */
  at: string;
}

/** A pack bought with money, once its payment gateway has confirmed the payment (ADR-0021). */
export interface Purchase {
  accountId: string;
  /** The gateway's name, such as `xsolla`. */
  gateway: string;
  /** The gateway's own ID for the payment. */
  paymentId: string;
  packId: string;
  /** The Coins it gives. */
  coins: number;
  /** When it was confirmed. */
  at: Date;
}

/** What buying a Cosmetic did: bought it, with the Account's balance after, or why not. */
export type BuyCosmeticResult =
  | { result: "bought"; balance: Prize }
  | { result: "alreadyOwned" }
  | { result: "notEnoughCoins" };

/** What an Account earned from a Game, without its balance once paid, which the store reads as it pays. */
export type EarningsBeforeBalance = Omit<Earnings, "balance">;

/** The Coin cap: the most Coins an Account can earn from Games in a day, counting those earned since the day started. */
export interface CoinCap {
  coins: number;
  since: Date;
}

/** An Account's place on the Leaderboard. */
export interface LeaderboardPlace {
  accountId: string;
  /** What other Players open its Profile by, never its ID. */
  profileRef: string;
  /** Counting from 1: Accounts on the same XP share one. */
  place: number;
  /** The XP it has earned from Games against humans since the week started. */
  weekXp: number;
  /** All the XP it has, for its Level. */
  xp: number;
}

/** The Leaderboard's top Accounts, and the viewer's own place on it, if they have one. */
export interface Leaderboard {
  top: LeaderboardPlace[];
  own: LeaderboardPlace | null;
}

/**
 * What Ludo keeps of the Accounts it has seen. Whatever pays an Account XP takes the economy config, and grants it, in the
 * same transaction, every Level reward it has reached and doesn't own yet (ADR-0017).
 */
export interface AccountStore {
  /**
   * Records that Ludo has seen the Account, and says whether this is the first time, wherever the Account was created.
   * The first time, it records the Sign-up bonus with it, so it's given once. Of two calls at the same moment for an
   * Account not yet seen, only one says it's the first.
   */
  markSeen: (accountId: string, signUpBonus: Prize, economy: EconomyConfig, at: Date) => Promise<boolean>;
  /** Whether Ludo has seen the Account. False for an ID no Account could have. */
  hasSeen: (accountId: string) => Promise<boolean>;
  /** The settings the Account has changed, latest change to each winning. Those it never changed are left out. */
  findSettings: (accountId: string) => Promise<Partial<Settings>>;
  /** Keeps a change to some of the Account's settings, the others as they were, and returns them all. */
  changeSettings: (accountId: string, changed: Partial<Settings>) => Promise<Partial<Settings>>;
  /**
   * Records what the Account earned from a Game, its Coins stopped at the cap, and returns what it earned after the cap,
   * with its balance once paid. A Game that pays nothing records nothing. Two Games paid at the same moment are capped
   * as if one after the other. A second pay for the same Game records nothing more, and returns what the first recorded,
   * with the balance as it is then, so a pay can be tried again when it isn't known whether the first try recorded it.
   */
  payForGame: (pay: GamePay, cap: CoinCap, economy: EconomyConfig) => Promise<Earnings>;
  /**
   * Grants the Account these Achievements (ADR-0019), recording what each gives in its ledger, and its Title, as from that
   * Achievement, and returns the ids of those granted. One it has already earned is left as it was.
   */
  grantAchievements: (
    accountId: string,
    grants: AchievementGrant[],
    economy: EconomyConfig,
    at: Date,
  ) => Promise<AchievementId[]>;
  /** Grants the Account every Level reward it has reached and doesn't own yet, as from its Level. */
  grantLevelRewards: (accountId: string, economy: EconomyConfig, at: Date) => Promise<void>;
  /** The Achievements the Account has earned, the newest first, with those since dropped from the config among them. */
  findAchievements: (accountId: string) => Promise<EarnedAchievement[]>;
  /** The Account's ledger, the oldest entry first. */
  findLedger: (accountId: string) => Promise<LedgerEntry[]>;
  /** The Account's Coin balance and all the XP it has. */
  findBalance: (accountId: string) => Promise<Prize>;
  /**
   * The Leaderboard of the week that started at `since`: the Accounts that have earned XP from Games against humans
   * since then, the most first, with those on the same XP sharing a place, the first to reach it listed first. It has at
   * most `size` of them, and the place of the viewer's Account, if they're signed in and it's on it, even below them.
   */
  findLeaderboard: (since: Date, size: number, viewerAccountId: string | null) => Promise<Leaderboard>;
  /**
   * Whether the Account finished any week that ended by `weekStart`, itself the start of a week, first on the Leaderboard,
   * or tied first.
   */
  hasToppedAWeek: (accountId: string, weekStart: Date) => Promise<boolean>;
  /** The Profile refs of the Accounts with these IDs, by Account ID. One Ludo has never seen is left out. */
  findProfileRefs: (accountIds: string[]) => Promise<Map<string, string>>;
  /** The ID of the Account with this Profile ref, or null if no Account has it. */
  findAccountByProfileRef: (profileRef: string) => Promise<string | null>;
  /**
   * The Title the Account shows (ADR-0019): the one its Player picked, while it still holds it and it's still one of
   * Ludo's Titles. Null for none, as every Account shows until its Player picks one.
   */
  findShownTitle: (accountId: string) => Promise<TitleId | null>;
  /** The Titles the Account holds, the first it got first, with those since dropped from the config among them. */
  findHeldTitles: (accountId: string) => Promise<HeldTitle[]>;
  /**
   * Shows the Title on the Account's Profile, in place of any other, or with null shows none. False if the Account
   * doesn't hold the Title, which changes nothing.
   */
  showTitle: (accountId: string, titleId: TitleId | null) => Promise<boolean>;
  /**
   * Gives the Account this Title, from Ludo's owner, unless Ludo has never seen the Account, it already holds the Title,
   * or the Title is `exclusive` and another Account holds it. Of two gives of one Title at the same moment, the second
   * waits for the first.
   */
  giveTitle: (accountId: string, titleId: TitleId, exclusive: boolean, at: Date) => Promise<GiveTitleResult>;
  /**
   * Takes back a Title Ludo's owner gave the Account, and says whether it held it. One from an Achievement is never taken
   * back.
   */
  takeBackTitle: (accountId: string, titleId: TitleId) => Promise<boolean>;
  /**
   * Takes the Cosmetic's price off the Account's Coins and gives it the Cosmetic, as bought, unless it already owns it or
   * has too few Coins. Of two at the same moment, the second sees what the first left.
   */
  buyCosmetic: (accountId: string, cosmeticId: string, price: number, at: Date) => Promise<BuyCosmeticResult>;
  /**
   * Credits the Coins of a pack bought with money, outside the Coin cap, and returns the Account's balance after. A
   * payment is credited only the first time its gateway confirms it, and null is returned for the others, even for two
   * at the same moment.
   */
  creditPurchase: (purchase: Purchase) => Promise<Prize | null>;
  /** The Cosmetics the Account owns, the first it got first, with those since dropped from the config among them. */
  findOwnedCosmetics: (accountId: string) => Promise<OwnedCosmetic[]>;
  /** The Cosmetic the Account has equipped in each Slot, by its id. A Slot left at its default is left out. */
  findEquippedCosmetics: (accountId: string) => Promise<EquippedCosmetics>;
  /**
   * The Avatar and Profile frame the Accounts with these IDs have equipped, by Account ID. One with the default in both is
   * left out.
   */
  findLooks: (accountIds: string[]) => Promise<Map<string, Looks>>;
  /**
   * Equips the Cosmetic in the Slot, in place of any other, or with null goes back to the Slot's default, and returns all
   * the Account has equipped. Null if the Account doesn't own the Cosmetic, which changes nothing.
   */
  equipCosmetic: (accountId: string, slot: Slot, cosmeticId: string | null) => Promise<EquippedCosmetics | null>;
}

/** What giving a Title did: gave it, or why not. */
export type GiveTitleResult = "given" | "notSeen" | "alreadyHeld" | "heldByAnother";

/** A Title an Account holds. */
export interface HeldTitle {
  /** Its id in the config, or the one it had there before it was dropped. */
  titleId: string;
  /** The Achievement it's from; null if Ludo's owner gave it. */
  achievementId: string | null;
  /** When it came, as an ISO 8601 time. */
  at: string;
}

/** A Title an Account holds, as the in-memory store keeps it. */
interface TitleRow {
  accountId: string;
  titleId: TitleId;
  achievementId: AchievementId | null;
  at: Date;
}

/** The in-memory store, which also lists the Accounts it has seen, so a test can check what was kept. */
export interface MemoryAccountStore extends AccountStore {
  /** The IDs of the Accounts seen, in the order they were first seen. */
  seenAccounts: () => string[];
}

export const createMemoryAccountStore = (): MemoryAccountStore => {
  // Each Account seen, and its Profile ref.
  const seen = new Map<string, string>();
  const settings = new Map<string, Partial<Settings>>();
  const ledger: Array<LedgerEntry & { accountId: string }> = [];
  let titles: TitleRow[] = [];
  // The Title each Account shows, by Account ID. One that shows none is left out.
  const shownTitles = new Map<string, TitleId>();
  const cosmetics: Array<OwnedCosmetic & { accountId: string }> = [];
  const equipped = new Map<string, EquippedCosmetics>();

  const entriesOf = (accountId: string) => ledger.filter((entry) => entry.accountId === accountId);
  const holds = (accountId: string, titleId: string) => {
    return titles.some((title) => title.accountId === accountId && title.titleId === titleId);
  };
  const owns = (accountId: string, cosmeticId: string) => {
    return cosmetics.some((cosmetic) => cosmetic.accountId === accountId && cosmetic.cosmeticId === cosmeticId);
  };
  const grantLevelRewards = (accountId: string, economy: EconomyConfig, at: Date) => {
    for (const { level, cosmeticId } of levelRewardsReached(balanceOf(entriesOf(accountId)).xp, economy)) {
      if (owns(accountId, cosmeticId)) continue;
      cosmetics.push({ accountId, cosmeticId, source: "level", level, at: at.toISOString() });
    }
  };

  return {
    markSeen: async (accountId, signUpBonus, economy, at) => {
      if (seen.has(accountId)) return false;
      seen.set(accountId, randomUUID());
      const { coins, xp } = signUpBonus;
      ledger.push({ accountId, coins, xp, source: "signUpBonus", ...noSourceIds, at: at.toISOString() });
      grantLevelRewards(accountId, economy, at);
      return true;
    },
    hasSeen: async (accountId) => seen.has(accountId),
    findSettings: async (accountId) => ({ ...settings.get(accountId) }),
    changeSettings: async (accountId, changed) => {
      const changedSettings = { ...settings.get(accountId), ...changed };
      settings.set(accountId, changedSettings);
      return { ...changedSettings };
    },
    payForGame: async (pay, cap, economy) => {
      const { accountId, gameId, againstHumans, at } = pay;
      const earnedToday = coinsEarnedSince(entriesOf(accountId), cap.since);
      const paid = entriesOf(accountId).find((entry) => entry.gameId === gameId);
      if (paid) return { ...recorded(pay, paid, earnedToday, cap.coins), balance: balanceOf(entriesOf(accountId)) };
      const earnings = capped(pay, earnedToday, cap.coins);
      if (earnings.coins > 0 || earnings.xp > 0) {
        const { coins, xp } = earnings;
        const game = { ...noSourceIds, gameId, againstHumans, at: at.toISOString() };
        ledger.push({ accountId, coins, xp, source: "game", ...game });
      }
      grantLevelRewards(accountId, economy, at);
      return { ...earnings, balance: balanceOf(entriesOf(accountId)) };
    },
    grantAchievements: async (accountId, grants, economy, at) => {
      const earned = achievementsIn(entriesOf(accountId)).map(({ achievementId }) => achievementId);
      const granted = grants.filter(({ achievementId }) => !earned.includes(achievementId));
      for (const { achievementId, coins, xp, titleId } of granted) {
        const achievement = { ...noSourceIds, achievementId, at: at.toISOString() };
        ledger.push({ accountId, coins, xp, source: "achievement", ...achievement });
        if (titleId !== null) titles.push({ accountId, titleId, achievementId, at });
      }
      grantLevelRewards(accountId, economy, at);
      return granted.map(({ achievementId }) => achievementId);
    },
    grantLevelRewards: async (accountId, economy, at) => grantLevelRewards(accountId, economy, at),
    findAchievements: async (accountId) => achievementsIn(entriesOf(accountId)),
    findLedger: async (accountId) => entriesOf(accountId).map(({ accountId: _, ...entry }) => entry),
    findBalance: async (accountId) => balanceOf(entriesOf(accountId)),
    findLeaderboard: async (since, size, viewerAccountId) => {
      const counted = ledger.filter((entry) => countsOnLeaderboard(entry) && new Date(entry.at) >= since);
      const weeks = new Map<string, { weekXp: number; reachedAt: string }>();
      for (const { accountId, xp, at } of counted) {
        const week = weeks.get(accountId) ?? { weekXp: 0, reachedAt: at };
        weeks.set(accountId, { weekXp: week.weekXp + xp, reachedAt: at > week.reachedAt ? at : week.reachedAt });
      }
      // As Postgres orders them, then by Account ID, as Postgres does too, so a tie always comes out in one order.
      const listed = [...weeks]
        .flatMap(([accountId, week]) => {
          const profileRef = seen.get(accountId);
          return week.weekXp > 0 && profileRef !== undefined ? [{ accountId, profileRef, ...week }] : [];
        })
        .sort((one, other) => other.weekXp - one.weekXp ||
          compare(one.reachedAt, other.reachedAt) ||
          compare(one.accountId, other.accountId))
        .map(({ accountId, profileRef, weekXp }, index, all): LeaderboardPlace => {
          const place = all.findIndex((other) => other.weekXp === weekXp) + 1;
          return { accountId, profileRef, place, weekXp, xp: balanceOf(entriesOf(accountId)).xp };
        });
      return {
        top: listed.slice(0, size),
        own: listed.find(({ accountId }) => accountId === viewerAccountId) ?? null,
      };
    },
    hasToppedAWeek: async (accountId, weekStart) => {
      const past = ledger.filter((entry) => countsOnLeaderboard(entry) && new Date(entry.at) < weekStart);
      const weeks = Map.groupBy(past, ({ at }) => Math.ceil((weekStart.getTime() - Date.parse(at)) / weekLength));
      return [...weeks.values()].some((week) => {
        const xpOf = (entries: LedgerEntry[]) => sum(entries.map(({ xp }) => xp));
        const ownXp = xpOf(week.filter((entry) => entry.accountId === accountId));
        const others = Map.groupBy(week, (entry) => entry.accountId);
        return ownXp > 0 && [...others.values()].every((entries) => xpOf(entries) <= ownXp);
      });
    },
    findProfileRefs: async (accountIds) => new Map([...seen].filter(([accountId]) => accountIds.includes(accountId))),
    findAccountByProfileRef: async (profileRef) => {
      return [...seen].find(([, ref]) => ref === profileRef)?.[0] ?? null;
    },
    findShownTitle: async (accountId) => {
      const shown = shownTitles.get(accountId);
      return shown !== undefined && isTitleId(shown) ? shown : null;
    },
    findHeldTitles: async (accountId) => {
      return titles
        .filter((title) => title.accountId === accountId)
        // As Postgres orders them: the first first, then by id, so two given at the same moment always come out in one
        // order.
        .sort((one, other) => one.at.getTime() - other.at.getTime() || compare(one.titleId, other.titleId))
        .map(({ titleId, achievementId, at }) => ({ titleId, achievementId, at: at.toISOString() }));
    },
    showTitle: async (accountId, titleId) => {
      if (titleId !== null && !holds(accountId, titleId)) return false;
      if (titleId === null) shownTitles.delete(accountId);
      else shownTitles.set(accountId, titleId);
      return true;
    },
    giveTitle: async (accountId, titleId, exclusive, at) => {
      if (!seen.has(accountId)) return "notSeen";
      const holders = titles.filter((title) => title.titleId === titleId);
      if (holders.some((title) => title.accountId === accountId)) return "alreadyHeld";
      if (exclusive && holders.length > 0) return "heldByAnother";
      titles.push({ accountId, titleId, achievementId: null, at });
      return "given";
    },
    takeBackTitle: async (accountId, titleId) => {
      const before = titles.length;
      titles = titles.filter((title) => {
        return title.accountId !== accountId || title.titleId !== titleId || title.achievementId !== null;
      });
      const takenBack = titles.length < before;
      // Taken off the Profile too, as Postgres's foreign key does.
      if (takenBack && shownTitles.get(accountId) === titleId) shownTitles.delete(accountId);
      return takenBack;
    },
    buyCosmetic: async (accountId, cosmeticId, price, at) => {
      if (owns(accountId, cosmeticId)) return { result: "alreadyOwned" };
      if (balanceOf(entriesOf(accountId)).coins < price) return { result: "notEnoughCoins" };
      const paidFor = { ...noSourceIds, cosmeticId, at: at.toISOString() };
      ledger.push({ accountId, coins: -price, xp: 0, source: "cosmetic", ...paidFor });
      cosmetics.push({ accountId, cosmeticId, source: "bought", level: null, at: at.toISOString() });
      return { result: "bought", balance: balanceOf(entriesOf(accountId)) };
    },
    creditPurchase: async ({ accountId, gateway, paymentId, packId, coins, at }) => {
      if (ledger.some((entry) => entry.gateway === gateway && entry.paymentId === paymentId)) return null;
      const bought = { ...noSourceIds, gateway, paymentId, packId, at: at.toISOString() };
      ledger.push({ accountId, coins, xp: 0, source: "purchase", ...bought });
      return balanceOf(entriesOf(accountId));
    },
    findOwnedCosmetics: async (accountId) => {
      return cosmetics
        .filter((cosmetic) => cosmetic.accountId === accountId)
        .map(({ accountId: _, ...cosmetic }) => cosmetic)
        // As Postgres orders them.
        .sort((one, other) => compare(one.at, other.at) || compare(one.cosmeticId, other.cosmeticId));
    },
    findEquippedCosmetics: async (accountId) => ({ ...equipped.get(accountId) }),
    findLooks: async (accountIds) => {
      return new Map([...equipped].flatMap(([accountId, { avatar, profileFrame }]): [string, Looks][] => {
        if (!accountIds.includes(accountId) || (avatar === undefined && profileFrame === undefined)) return [];
        return [[accountId, { ...(avatar && { avatar }), ...(profileFrame && { profileFrame }) }]];
      }));
    },
    equipCosmetic: async (accountId, slot, cosmeticId) => {
      const { [slot]: _, ...others } = equipped.get(accountId) ?? {};
      if (cosmeticId !== null && !owns(accountId, cosmeticId)) return null;
      const changed = cosmeticId === null ? others : { ...others, [slot]: cosmeticId };
      equipped.set(accountId, changed);
      return { ...changed };
    },
    seenAccounts: () => [...seen.keys()],
  };
};

/** A ledger entry's ids of where it came from, all empty, for its own source to fill in. */
const noSourceIds = {
  gameId: null,
  againstHumans: null,
  achievementId: null,
  cosmeticId: null,
  gateway: null,
  paymentId: null,
  packId: null,
};

/**
 * Whether the Leaderboard counts the ledger entry: XP from a Game against humans. A Game that paid only Coins isn't
 * counted, so it doesn't make an Account look like it reached its XP later.
 */
const countsOnLeaderboard = ({ source, againstHumans, xp }: LedgerEntry) => {
  return source === "game" && againstHumans === true && xp > 0;
};

/** The Coins earned from Games in these ledger entries since this time. */
const coinsEarnedSince = (entries: LedgerEntry[], since: Date) => {
  return sum(entries.filter((entry) => entry.source === "game" && new Date(entry.at) >= since).map(({ coins }) => coins));
};

/** The Achievements in these ledger entries, the latest recorded first. */
const achievementsIn = (entries: LedgerEntry[]): EarnedAchievement[] => {
  return entries.flatMap(({ achievementId, at }) => (achievementId === null ? [] : [{ achievementId, at }])).reverse();
};

/** The Coin balance and XP these ledger entries add up to. */
const balanceOf = (entries: LedgerEntry[]): Prize => {
  return { coins: sum(entries.map(({ coins }) => coins)), xp: sum(entries.map(({ xp }) => xp)) };
};

export const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

/**
 * What a Game already paid came to, from what was recorded for it, `paid`, and what its pay before the cap was, with
 * `earnedToday` Coins earned from Games that day, its own included.
 */
export const recorded = (prize: Prize, paid: Prize, earnedToday: number, cap: number): EarningsBeforeBalance => {
  const { coins, xp } = paid;
  return { coins, xp, coinsHeldBack: prize.coins - coins, coinCapLeft: Math.max(0, cap - earnedToday) };
};

/**
 * What a Game's pay comes to once its Coins are stopped at the cap, with `earnedToday` Coins already earned from Games
 * that day.
 */
export const capped = (prize: Prize, earnedToday: number, cap: number): EarningsBeforeBalance => {
  const room = Math.max(0, cap - earnedToday);
  const coins = Math.min(prize.coins, room);
  return { coins, xp: prize.xp, coinsHeldBack: prize.coins - coins, coinCapLeft: room - coins };
};
