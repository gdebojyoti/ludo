import { devSettingsOff, readDevSettings, type DevSettings } from "./dev-settings.js";
import { localSessionCookieName, productionSessionCookieName } from "./sessions.js";
import { readXsollaSettings, readXsollaWebhookSecret, type XsollaSettings } from "./xsolla.js";

export interface Config {
  /** Port the server listens on. */
  port: number;
  /** Addresses of the web app: the only origins allowed to call the server. */
  webOrigins: string[];
  /** Where a Player plays Ludo in a browser, which an AI Player sends them to, with no trailing slash. */
  webAppUrl: string;
  /**
   * The connection string of the Postgres database every TableHop game shares, where finished Games' results and the
   * Accounts Ludo has seen are kept, and Players' Sessions are checked. Null only outside production, where they're then
   * kept in memory, for as long as the server runs, and every Player is a Guest.
   */
  databaseUrl: string | null;
  /**
   * The name of the cookie that carries a Player's Session, set by `accounts`: its production name in production, and
   * its local name elsewhere.
   */
  sessionCookieName: string;
  /** Settings that cause the earnings' edge cases on demand against a local server: all off in production. */
  devSettings: DevSettings;
  /** Ludo's project on Xsolla, the payment gateway (ADR-0021): null, and payments off, unless it's set. */
  xsolla?: XsollaSettings | null;
  /** The secret Xsolla signs its webhooks with: null, and its webhooks refused, unless it's set. */
  xsollaWebhookSecret?: string | null;
}

export const readConfig = (env: NodeJS.ProcessEnv): Config => {
  const production = env.NODE_ENV === "production";
  return {
    port: readPort(env.PORT ?? "4003"),
    webOrigins: readOrigins(env.WEB_ORIGIN ?? "http://localhost:8083"),
    webAppUrl: readWebAppUrl(env, production),
    databaseUrl: readDatabaseUrl(env, production),
    sessionCookieName: production ? productionSessionCookieName : localSessionCookieName,
    devSettings: production ? devSettingsOff : readDevSettings(env),
    xsolla: readXsollaSettings(env),
    xsollaWebhookSecret: readXsollaWebhookSecret(env),
  };
};

const readPort = (value: string): number => {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be a port number, got "${value}"`);
  }
  return port;
};

const readOrigins = (value: string): string[] => {
  return value.split(",").map((origin) => origin.trim()).filter(Boolean);
};

// In production, which NODE_ENV=production marks, a missing WEB_APP_URL would quietly send Players to localhost, so
// the server refuses to start, and the deploy fails, instead.
const readWebAppUrl = (env: NodeJS.ProcessEnv, production: boolean): string => {
  const value = env.WEB_APP_URL?.trim().replace(/\/+$/, "");
  if (!value && production) {
    throw new Error("WEB_APP_URL must be set in production, to the address of the web app Players play on");
  }
  return value || "http://localhost:8083/ludo";
};

// In production, a missing DATABASE_URL would quietly keep every finished Game's result in memory, lost on the next
// restart, so the server refuses to start there too.
const readDatabaseUrl = (env: NodeJS.ProcessEnv, production: boolean): string | null => {
  const value = env.DATABASE_URL?.trim();
  if (!value && production) {
    throw new Error("DATABASE_URL must be set in production, to the connection string of Ludo's role on Neon");
  }
  return value || null;
};
