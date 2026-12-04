// How Ludo's owner gives an Account a Title, or takes one back (ADR-0019), from the command line, against the database
// that DATABASE_URL names:
//
//   npm run give-title -w @ludo/server -- <account-id> <title-id>
//   npm run take-back-title -w @ludo/server -- <account-id> <title-id>
//
// The Account ID is found by the Account's email in `accounts`' own tables, which Ludo's role can't read. Who holds a
// Title is kept only in the database, never in the repo, which is public.
import { isTitleFromAchievement, isTitleId, titleConfig } from "@ludo/shared";

import type { AccountStore } from "./account-store.js";
import { createPool } from "./database.js";
import { createPostgresAccountStore } from "./postgres-account-store.js";

/** Whether the command did what it was asked, and what to tell the owner. */
export interface TitleGrantOutcome {
  ok: boolean;
  message: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Titles Ludo's owner can give: not those that come from Achievements. */
const titlesToGive = Object.keys(titleConfig).filter((titleId) => isTitleId(titleId) && !isTitleFromAchievement(titleId));

const usage = [
  "Usage:",
  "  npm run give-title -w @ludo/server -- <account-id> <title-id>",
  "  npm run take-back-title -w @ludo/server -- <account-id> <title-id>",
  `Titles: ${titlesToGive.join(", ")}`,
].join("\n");

/**
 * Gives the Account the Title, or takes it back, as `action` says, by the Account's ID and the Title's id in the
 * config. Refuses a Title that isn't in the config or comes from an Achievement, an Account Ludo has never seen, a Title
 * it already holds, and an exclusive Title another Account holds.
 */
export const grantTitle = async (
  accounts: AccountStore,
  [action, accountId, titleId]: string[],
  now: Date,
): Promise<TitleGrantOutcome> => {
  if ((action !== "give" && action !== "takeBack") || !accountId || !titleId) return { ok: false, message: usage };
  if (!uuidPattern.test(accountId)) return { ok: false, message: `${accountId} isn't an Account ID.\n${usage}` };
  if (!isTitleId(titleId)) return { ok: false, message: `${titleId} isn't one of Ludo's Titles.\n${usage}` };
  const { name, exclusive } = titleConfig[titleId];
  if (action === "takeBack") {
    const taken = await accounts.takeBackTitle(accountId, titleId);
    return taken
      ? { ok: true, message: `Took ${name} back from Account ${accountId}.` }
      : { ok: false, message: `Account ${accountId} doesn't hold ${name}, as a Title given to it.` };
  }
  if (isTitleFromAchievement(titleId)) {
    return { ok: false, message: `${name} comes only from its Achievement, so it can't be given.` };
  }
  switch (await accounts.giveTitle(accountId, titleId, exclusive, now)) {
    case "given":
      return {
        ok: true,
        message: `Gave Account ${accountId} ${name}. Its Profile shows it now, and its Games from its next visit.`,
      };
    case "notSeen":
      return { ok: false, message: `Ludo has never seen Account ${accountId}: it has to sign in to Ludo once first.` };
    case "alreadyHeld":
      return { ok: false, message: `Account ${accountId} already holds ${name}.` };
    case "heldByAnother":
      return { ok: false, message: `${name} is exclusive, and another Account holds it: take it back from them first.` };
  }
};

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL must be set to give or take back a Title: see docs/local-database.md");
  const pool = createPool(databaseUrl);
  try {
    const { ok, message } = await grantTitle(createPostgresAccountStore(pool), process.argv.slice(2), new Date());
    console.log(message);
    process.exitCode = ok ? 0 : 1;
  } finally {
    await pool.end();
  }
}
