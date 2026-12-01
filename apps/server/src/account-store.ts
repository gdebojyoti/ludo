// What Ludo keeps of each Account it has seen: that it has seen it, its settings, and its ledger of Coins and XP. The
// Account itself belongs to `accounts` (ADR-0014), and Ludo knows it by its ID. Like the result store, it's an interface,
// with an in-memory version for the server tests, so they don't need a database.
import type { Earnings, Prize, Settings } from "@ludo/shared";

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
}

/** The in-memory store, which also lists the Accounts it has seen, so a test can check what was kept. */
export interface MemoryAccountStore extends AccountStore {
  /** The IDs of the Accounts seen, in the order they were first seen. */
  seenAccounts: () => string[];
}

export const createMemoryAccountStore = (): MemoryAccountStore => {
  const seen = new Set<string>();
  const settings = new Map<string, Partial<Settings>>();
  const ledger: Array<LedgerEntry & { accountId: string }> = [];

  const entriesOf = (accountId: string) => ledger.filter((entry) => entry.accountId === accountId);

  return {
    markSeen: async (accountId, signUpBonus, at) => {
      if (seen.has(accountId)) return false;
      seen.add(accountId);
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
    seenAccounts: () => [...seen],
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
