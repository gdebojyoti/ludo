// Development settings (#105): each causes one of the earnings' edge cases on demand against a local server, so the
// Result screen can be tried in it. They're read only off Render, so production never has any of them on, whatever its
// environment says.
import type { AccountStore } from "./account-store.js";
import type { Clock } from "./game-service.js";

export interface DevSettings {
  /**
   * How long, in milliseconds, each try to pay an Account for a won Game waits before it starts, so the Result screen
   * shows its earnings being worked out; 0 for none. From `DEV_PAY_DELAY_MS`.
   */
  payDelay: number;
  /**
   * The ID of the Account whose every try to be paid fails, as when the database is down, while the others are paid; null
   * for none. From `DEV_FAILING_ACCOUNT_ID`.
   */
  failingAccountId: string | null;
  /**
   * The time the server's clock reads as it starts, running on from there, so a Game can end either side of the Coin
   * cap's reset without waiting for it; null for the real time. From `DEV_CLOCK_START`.
   */
  clockStart: Date | null;
}

/** Every development setting off, as on Render. */
export const devSettingsOff: DevSettings = { payDelay: 0, failingAccountId: null, clockStart: null };

/** The development settings in the environment, or all of them off on Render. */
export const readDevSettings = (env: NodeJS.ProcessEnv): DevSettings => {
  if (env.RENDER !== undefined) return devSettingsOff;
  return {
    payDelay: readPayDelay(env.DEV_PAY_DELAY_MS?.trim() || "0"),
    failingAccountId: env.DEV_FAILING_ACCOUNT_ID?.trim() || null,
    clockStart: readClockStart(env.DEV_CLOCK_START?.trim() || null),
  };
};

const readPayDelay = (value: string): number => {
  const delay = Number(value);
  if (!Number.isInteger(delay) || delay < 0) {
    throw new Error(`DEV_PAY_DELAY_MS must be a whole number of milliseconds, got "${value}"`);
  }
  return delay;
};

const readClockStart = (value: string | null): Date | null => {
  if (value === null) return null;
  const start = new Date(value);
  if (Number.isNaN(start.getTime())) {
    throw new Error(`DEV_CLOCK_START must be a time, such as 2026-11-30T18:28:00Z, got "${value}"`);
  }
  return start;
};

/** What each development setting that's on does, to say as the server starts, so none is left on unnoticed. */
export const describeDevSettings = ({ payDelay, failingAccountId, clockStart }: DevSettings): string[] => {
  return [
    ...(payDelay > 0 ? [`each try to pay an Account waits ${payDelay} ms first`] : []),
    ...(failingAccountId ? [`every try to pay Account ${failingAccountId} fails`] : []),
    ...(clockStart ? [`the clock started at ${clockStart.toISOString()}`] : []),
  ];
};

/** The Account store, with each try to pay an Account delayed, or failed for one Account, as the settings say. */
export const withDevPay = (accounts: AccountStore, { payDelay, failingAccountId }: DevSettings): AccountStore => {
  if (payDelay === 0 && failingAccountId === null) return accounts;
  return {
    ...accounts,
    payForGame: async (gamePay, ...others) => {
      await new Promise((resolve) => setTimeout(resolve, payDelay));
      if (gamePay.accountId === failingAccountId) throw new Error("DEV_FAILING_ACCOUNT_ID says this Account's pay fails");
      return accounts.payForGame(gamePay, ...others);
    },
  };
};

/** The clock, set to read `clockStart` now and run on from there, or as it is without one. */
export const withDevClock = (clock: Clock, { clockStart }: DevSettings): Clock => {
  if (!clockStart) return clock;
  const ahead = clockStart.getTime() - clock().getTime();
  return () => new Date(clock().getTime() + ahead);
};
