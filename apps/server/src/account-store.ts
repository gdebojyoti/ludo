// What Ludo keeps of each Account it has seen: that it has seen it, its settings, and its ledger of Coins and XP. The
// Account itself belongs to `accounts` (ADR-0014), and Ludo knows it by its ID. Like the result store, it's an interface,
// with an in-memory version for the server tests, so they don't need a database.
import { randomUUID } from "node:crypto";

import { isTitleId, type Earnings, type Prize, type Settings, type TitleId } from "@ludo/shared";

import { compare } from "./game-results.js";

/**
 * One change to an Account's Coins or XP, never edited once it's recorded, saying where it came from (ADR-0012). The
 * Coin balance is the sum of the Coins in them all.
 */
export interface LedgerEntry {
  coins: number;
  xp: number;
  source: "signUpBonus" | "game";
  /** The ID of the Game it was earned in; null for anything but a Game. */
  gameId: string | null;
  /** Whether that Game was against humans; null for anything but a Game. */
  againstHumans: boolean | null;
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

export interface AccountStore {
  /**
   * Records that Ludo has seen the Account, and says whether this is the first time, wherever the Account was created.
   * The first time, it records the Sign-up bonus with it, so it's given once. Of two calls at the same moment for an
   * Account not yet seen, only one says it's the first.
   */
  markSeen: (accountId: string, signUpBonus: Prize, at: Date) => Promise<boolean>;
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
  payForGame: (pay: GamePay, cap: CoinCap) => Promise<Earnings>;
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
  /** The ID of the Account with this Profile ref, or null if no Account has it. */
  findAccountByProfileRef: (profileRef: string) => Promise<string | null>;
  /**
   * The Title the Account shows (ADR-0019): for now, the newest it holds that's still one of Ludo's Titles. Null if it
   * holds none.
   */
  findShownTitle: (accountId: string) => Promise<TitleId | null>;
  /**
   * Gives the Account this Title, from Ludo's owner, unless Ludo has never seen the Account, it already holds the Title,
   * or the Title is `exclusive` and another Account holds it. Of two gives of one Title at the same moment, the second
   * waits for the first.
   */
  giveTitle: (accountId: string, titleId: TitleId, exclusive: boolean, at: Date) => Promise<GiveTitleResult>;
  /** Takes back a Title Ludo's owner gave the Account, and says whether it held it. */
  takeBackTitle: (accountId: string, titleId: TitleId) => Promise<boolean>;
}

/** What giving a Title did: gave it, or why not. */
export type GiveTitleResult = "given" | "notSeen" | "alreadyHeld" | "heldByAnother";

/** A Title an Account holds, and when it was given. */
interface HeldTitle {
  accountId: string;
  titleId: TitleId;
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
  let titles: HeldTitle[] = [];

  const entriesOf = (accountId: string) => ledger.filter((entry) => entry.accountId === accountId);

  return {
    markSeen: async (accountId, signUpBonus, at) => {
      if (seen.has(accountId)) return false;
      seen.set(accountId, randomUUID());
      const { coins, xp } = signUpBonus;
      const bonus = { coins, xp, gameId: null, againstHumans: null, at: at.toISOString() };
      ledger.push({ accountId, source: "signUpBonus", ...bonus });
      return true;
    },
    findSettings: async (accountId) => ({ ...settings.get(accountId) }),
    changeSettings: async (accountId, changed) => {
      const changedSettings = { ...settings.get(accountId), ...changed };
      settings.set(accountId, changedSettings);
      return { ...changedSettings };
    },
    payForGame: async (pay, cap) => {
      const { accountId, gameId, againstHumans, at } = pay;
      const earnedToday = coinsEarnedSince(entriesOf(accountId), cap.since);
      const paid = entriesOf(accountId).find((entry) => entry.gameId === gameId);
      if (paid) return { ...recorded(pay, paid, earnedToday, cap.coins), balance: balanceOf(entriesOf(accountId)) };
      const earnings = capped(pay, earnedToday, cap.coins);
      if (earnings.coins > 0 || earnings.xp > 0) {
        const { coins, xp } = earnings;
        ledger.push({ accountId, coins, xp, source: "game", gameId, againstHumans, at: at.toISOString() });
      }
      return { ...earnings, balance: balanceOf(entriesOf(accountId)) };
    },
    findLedger: async (accountId) => entriesOf(accountId).map(({ accountId: _, ...entry }) => entry),
    findBalance: async (accountId) => balanceOf(entriesOf(accountId)),
    findLeaderboard: async (since, size, viewerAccountId) => {
      // Only rows with XP, so a Game that paid only Coins doesn't make an Account look like it reached its XP later.
      const counted = ledger.filter(({ source, againstHumans, xp, at }) => {
        return source === "game" && againstHumans && xp > 0 && new Date(at) >= since;
      });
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
    findAccountByProfileRef: async (profileRef) => {
      return [...seen].find(([, ref]) => ref === profileRef)?.[0] ?? null;
    },
    findShownTitle: async (accountId) => {
      // As Postgres orders them: the newest first, then by id, so two given at the same moment always come out in one
      // order.
      const held = titles
        .filter((title) => title.accountId === accountId && isTitleId(title.titleId))
        .sort((one, other) => other.at.getTime() - one.at.getTime() || compare(one.titleId, other.titleId));
      return held[0]?.titleId ?? null;
    },
    giveTitle: async (accountId, titleId, exclusive, at) => {
      if (!seen.has(accountId)) return "notSeen";
      const holders = titles.filter((title) => title.titleId === titleId);
      if (holders.some((title) => title.accountId === accountId)) return "alreadyHeld";
      if (exclusive && holders.length > 0) return "heldByAnother";
      titles.push({ accountId, titleId, at });
      return "given";
    },
    takeBackTitle: async (accountId, titleId) => {
      const before = titles.length;
      titles = titles.filter((title) => title.accountId !== accountId || title.titleId !== titleId);
      return titles.length < before;
    },
    seenAccounts: () => [...seen.keys()],
  };
};

/** The Coins earned from Games in these ledger entries since this time. */
const coinsEarnedSince = (entries: LedgerEntry[], since: Date) => {
  return sum(entries.filter((entry) => entry.source === "game" && new Date(entry.at) >= since).map(({ coins }) => coins));
};

/** The Coin balance and XP these ledger entries add up to. */
const balanceOf = (entries: LedgerEntry[]): Prize => {
  return { coins: sum(entries.map(({ coins }) => coins)), xp: sum(entries.map(({ xp }) => xp)) };
};

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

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
