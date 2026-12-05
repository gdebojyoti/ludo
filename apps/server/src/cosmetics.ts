// Cosmetics: what each Account owns and has equipped, bought with Coins from the economy config's catalogue, or given by
// its Level (ADR-0017). With them in the Locker, the Titles it holds, and the one it shows (ADR-0019).
import {
  isTitleId,
  slots,
  type Acknowledgement,
  type CosmeticConfig,
  type EconomyConfig,
  type EquippedCosmetics,
  type LockerSnapshot,
  type ShownCosmetics,
  type Slot,
} from "@ludo/shared";

import type { AccountStore, Looks } from "./account-store.js";
import type { GameNotifier } from "./game-notifier.js";
import { createQueue, type Clock } from "./game-service.js";

export const createCosmetics = (
  accounts: AccountStore,
  notifier: GameNotifier,
  economy: EconomyConfig,
  now: Clock,
) => {
  const { cosmetics: catalogue } = economy;
  // What each Account that has connected has equipped, by Account ID, so a snapshot can be made without waiting for the
  // database, and always has the latest.
  const equippedBy = new Map<string, EquippedCosmetics>();

  /** The Cosmetic with this id, or undefined if there's none, or it has been dropped from the catalogue. */
  const findCosmetic = (cosmeticId: string): CosmeticConfig | undefined => {
    return Object.hasOwn(catalogue, cosmeticId) ? catalogue[cosmeticId] : undefined;
  };

  /**
   * Reads what the Account has equipped, as it connects. If it can't be read, such as while the database is down, that's
   * logged, and the Account still plays, shown with what was last known, or none.
   */
  const load = async (accountId: string): Promise<void> => {
    const known = equippedBy.get(accountId);
    try {
      const equipped = await accounts.findEquippedCosmetics(accountId);
      // Left as it is if the Account equipped something meanwhile, which may be newer than what was read.
      if (equippedBy.get(accountId) === known) equippedBy.set(accountId, equipped);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`What Account ${accountId} has equipped couldn't be read:`, reason);
    }
  };

  /**
   * Grants the Account, as it connects, every Level reward it has reached and doesn't own yet, such as one added to the
   * config since it was last paid. If that fails, such as while the database is down, it's logged, and they're granted the
   * next time.
   */
  const grantLevelRewards = async (accountId: string): Promise<void> => {
    try {
      await accounts.grantLevelRewards(accountId, economy, now());
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`The Level rewards of Account ${accountId} couldn't be granted:`, reason);
    }
  };

  /** What's equipped, without any Cosmetic since dropped from the catalogue. */
  const inCatalogue = (equipped: EquippedCosmetics): EquippedCosmetics => {
    return Object.fromEntries(Object.entries(equipped).filter(([, cosmeticId]) => findCosmetic(cosmeticId)));
  };

  /** What every Player sees of what's equipped. */
  const shownOf = (equipped: EquippedCosmetics): ShownCosmetics => {
    const { theme: _, ...shown } = inCatalogue(equipped);
    return shown;
  };

  /** What every Player sees the Account has equipped: none for a Guest or an AI Player, who has no Account. */
  const shownBy = (accountId: string | null): ShownCosmetics => {
    return accountId === null ? {} : shownOf(equippedBy.get(accountId) ?? {});
  };

  /** The same, but read from the store, for an Account that may not have connected since the server started. */
  const findShownBy = async (accountId: string): Promise<ShownCosmetics> => {
    return shownOf(await accounts.findEquippedCosmetics(accountId));
  };

  /**
   * The Avatar and Profile frame the Accounts with these IDs have equipped, by Account ID, read from the store as
   * `findShownBy` does, without any since dropped from the catalogue. One left with neither is left out, as in the store.
   */
  const findLooks = async (accountIds: string[]): Promise<Map<string, Looks>> => {
    const looks = await accounts.findLooks(accountIds);
    return new Map([...looks].flatMap(([accountId, equipped]): [string, Looks][] => {
      const kept = inCatalogue(equipped);
      return Object.keys(kept).length > 0 ? [[accountId, kept]] : [];
    }));
  };

  /** The Theme the Account has equipped, only for its own Player, or null for none. */
  const themeOf = (accountId: string): string | null => {
    return inCatalogue(equippedBy.get(accountId) ?? {}).theme ?? null;
  };

  /** The Cosmetics the Account owns, and has equipped, and the Titles it holds, and shows. */
  const lockerOf = async (accountId: string): Promise<LockerSnapshot> => {
    const [cosmetics, equipped, titles, shownTitle] = await Promise.all([
      accounts.findOwnedCosmetics(accountId),
      accounts.findEquippedCosmetics(accountId),
      accounts.findHeldTitles(accountId),
      accounts.findShownTitle(accountId),
    ]);
    const ownedIn = (slot: Slot) => cosmetics
      .filter(({ cosmeticId }) => findCosmetic(cosmeticId)?.slot === slot)
      .map(({ cosmeticId, level }) => ({ cosmeticId, level }));
    const owned = Object.fromEntries(slots.map((slot) => [slot, ownedIn(slot)])) as LockerSnapshot["owned"];
    // Leaves out any Title since dropped from the config, which can no longer be shown.
    const held = titles.flatMap(({ titleId, achievementId }) => (isTitleId(titleId) ? [{ titleId, achievementId }] : []));
    return { owned, equipped: inCatalogue(equipped), titles: held, shownTitle };
  };

  /** Shows the Title on the Account's Profile (ADR-0019), or with null shows none. */
  const showTitle = async (accountId: string, titleId: string | null): Promise<Acknowledgement> => {
    if (titleId !== null && !isTitleId(titleId)) return { ok: false, reason: "titleNotHeld" };
    return await accounts.showTitle(accountId, titleId) ? { ok: true } : { ok: false, reason: "titleNotHeld" };
  };

  /** Buys the Cosmetic with the Account's Coins, and sends every tab signed in to the Account its new balance. */
  const buy = async (accountId: string, cosmeticId: string): Promise<Acknowledgement> => {
    const price = findCosmetic(cosmeticId)?.price ?? null;
    if (price === null) return { ok: false, reason: "cosmeticNotForSale" };
    const purchase = await accounts.buyCosmetic(accountId, cosmeticId, price, now());
    if (purchase.result === "alreadyOwned") return { ok: false, reason: "cosmeticAlreadyOwned" };
    if (purchase.result === "notEnoughCoins") return { ok: false, reason: "notEnoughCoins" };
    notifier.publishBalance(accountId, purchase.balance);
    return { ok: true };
  };

  /**
   * Equips the Cosmetic in the Slot, or with null goes back to the Slot's default. Run one at a time, so of two at the same
   * moment, the one shown is the one kept.
   */
  const equip = createQueue()(async (
    accountId: string,
    slot: Slot,
    cosmeticId: string | null,
  ): Promise<Acknowledgement> => {
    if (cosmeticId !== null && findCosmetic(cosmeticId)?.slot !== slot) return { ok: false, reason: "cosmeticNotOwned" };
    const equipped = await accounts.equipCosmetic(accountId, slot, cosmeticId);
    if (!equipped) return { ok: false, reason: "cosmeticNotOwned" };
    equippedBy.set(accountId, equipped);
    return { ok: true };
  });

  return { load, grantLevelRewards, shownBy, findShownBy, findLooks, themeOf, lockerOf, buy, equip, showTitle };
};

export type Cosmetics = ReturnType<typeof createCosmetics>;
