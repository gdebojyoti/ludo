// Publishes every change to a Game, and every new balance a Game pays an Account, so the socket layer can pass them on
// to the Game's Players and the Account's tabs.
import type { Prize } from "@ludo/shared";

import type { Game } from "./game-store.js";

/**
 * A change to a Game, with the Player who just Left it if they're no longer in it, so they can be told too, and the
 * player IDs of the Players it's for, if it's for only some of those in it.
 */
type GameListener = (game: Game, leaverId?: string, recipients?: string[]) => void;

/** An Account's Coin balance and all its XP, once a Game has paid it. */
type BalanceListener = (accountId: string, balance: Prize) => void;

export const createGameNotifier = () => {
  let listeners: GameListener[] = [];
  let balanceListeners: BalanceListener[] = [];

  const publish = (game: Game, leaverId?: string, recipients?: string[]) => {
    listeners.forEach((listener) => listener(game, leaverId, recipients));
  };

  /** Calls the listener with every Game published from now on, until the function it returns is called. */
  const subscribe = (listener: GameListener) => {
    // A new list each time, so a listener that unsubscribes while a change is being published can't skip another.
    listeners = [...listeners, listener];
    return () => {
      listeners = listeners.filter((other) => other !== listener);
    };
  };

  const publishBalance = (accountId: string, balance: Prize) => {
    balanceListeners.forEach((listener) => listener(accountId, balance));
  };

  /** Calls the listener with every balance published from now on, until the function it returns is called. */
  const subscribeBalances = (listener: BalanceListener) => {
    balanceListeners = [...balanceListeners, listener];
    return () => {
      balanceListeners = balanceListeners.filter((other) => other !== listener);
    };
  };

  return { publish, subscribe, publishBalance, subscribeBalances };
};

export type GameNotifier = ReturnType<typeof createGameNotifier>;
