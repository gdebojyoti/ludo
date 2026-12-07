// Packs bought with money (ADR-0021), whichever payment gateway took the payment: each gateway's module checks its own
// confirmations, and hands the payments it has checked to these, which know nothing of the gateway but its name.
import type { EconomyConfig } from "@ludo/shared";

import type { AccountStore } from "./account-store.js";
import type { Clock } from "./game-service.js";
import type { GameNotifier } from "./game-notifier.js";

/** A payment a gateway has checked was made, for a pack, by an Account. */
export interface ConfirmedPayment {
  /** The gateway's name, such as `xsolla`, which the ledger keeps with the payment. */
  gateway: string;
  /** The gateway's own ID for the payment. */
  paymentId: string;
  accountId: string;
  packId: string;
  quantity: number;
}

/** What crediting a payment did: credited it, found it already credited, or why it can't be. */
export type CreditResult = "credited" | "alreadyCredited" | "unknownPack" | "unknownAccount";

export const createPayments = (accounts: AccountStore, notifier: GameNotifier, economy: EconomyConfig, now: Clock) => {
  /** Whether an Account the gateway asks about is one Ludo has seen, and so can be credited. */
  const accountExists = (accountId: string) => accounts.hasSeen(accountId);

  /**
   * Credits the pack's Coins to the Account, once for each payment however often its gateway confirms it, and sends every
   * tab signed in to the Account its new balance.
   */
  const credit = async (payment: ConfirmedPayment): Promise<CreditResult> => {
    const { gateway, paymentId, accountId, packId, quantity } = payment;
    const pack = Object.hasOwn(economy.packs, packId) ? economy.packs[packId] : undefined;
    if (!pack) return "unknownPack";
    if (!await accounts.hasSeen(accountId)) return "unknownAccount";
    const coins = pack.coins * quantity;
    const balance = await accounts.creditPurchase({ accountId, gateway, paymentId, packId, coins, at: now() });
    if (!balance) return "alreadyCredited";
    notifier.publishBalance(accountId, balance);
    return "credited";
  };

  return { accountExists, credit };
};

export type Payments = ReturnType<typeof createPayments>;
