import { randomUUID } from "node:crypto";

import { economyConfig } from "@ludo/shared";
import { describe, expect, it } from "vitest";

import { createMemoryAccountStore } from "./account-store.js";
import { grantTitle } from "./title-grants.js";

const now = new Date("2026-12-04T10:00:00.000Z");

/** The in-memory Account store, with these Accounts seen. */
const storeWith = async (...accountIds: string[]) => {
  const accounts = createMemoryAccountStore();
  for (const accountId of accountIds) await accounts.markSeen(accountId, { coins: 0, xp: 0 }, economyConfig, now);
  return accounts;
};

describe("giving a Title from the command line (ADR-0019)", () => {
  it("gives the Account the Title, which it holds, but doesn't show until its Player picks it", async () => {
    const luna = randomUUID();
    const accounts = await storeWith(luna);

    expect(await grantTitle(accounts, ["give", luna, "elPresidente"], now)).toMatchObject({ ok: true });
    expect(await accounts.findHeldTitles(luna)).toEqual([
      { titleId: "elPresidente", achievementId: null, at: now.toISOString() },
    ]);
    expect(await accounts.findShownTitle(luna)).toBeNull();
  });

  it("refuses an exclusive Title another Account holds, until it's taken back from them", async () => {
    const [luna, ginny] = [randomUUID(), randomUUID()];
    const accounts = await storeWith(luna, ginny);
    await grantTitle(accounts, ["give", luna, "firstLady"], now);

    expect(await grantTitle(accounts, ["give", ginny, "firstLady"], now)).toEqual({
      ok: false,
      message: "First Lady is exclusive, and another Account holds it: take it back from them first.",
    });
    expect(await grantTitle(accounts, ["takeBack", luna, "firstLady"], now)).toMatchObject({ ok: true });
    expect(await grantTitle(accounts, ["give", ginny, "firstLady"], now)).toMatchObject({ ok: true });
  });

  it("refuses an Account Ludo has never seen, and a Title the Account already holds", async () => {
    const luna = randomUUID();
    const accounts = await storeWith(luna);
    await grantTitle(accounts, ["give", luna, "elPresidente"], now);

    expect(await grantTitle(accounts, ["give", randomUUID(), "elPresidente"], now)).toMatchObject({ ok: false });
    expect(await grantTitle(accounts, ["give", luna, "elPresidente"], now)).toEqual({
      ok: false,
      message: `Account ${luna} already holds El Presidente.`,
    });
  });

  it("refuses a Title that isn't one of Ludo's, something that isn't an Account ID, or a missing argument", async () => {
    const luna = randomUUID();
    const accounts = await storeWith(luna);

    for (const args of [["give", luna, "headGirl"], ["give", "luna", "elPresidente"], ["give", luna], ["crown"]]) {
      const outcome = await grantTitle(accounts, args, now);
      expect(outcome.ok).toBe(false);
      expect(outcome.message).toContain("Usage:");
    }
    expect(await accounts.findHeldTitles(luna)).toEqual([]);
  });

  it("refuses a Title an Achievement gives", async () => {
    const luna = randomUUID();
    const accounts = await storeWith(luna);

    expect(await grantTitle(accounts, ["give", luna, "weeklyChampion"], now)).toEqual({
      ok: false,
      message: "Weekly Champion comes only from its Achievement, so it can't be given.",
    });
    expect(await accounts.findHeldTitles(luna)).toEqual([]);
  });

  it("refuses to take back a Title the Account doesn't hold", async () => {
    const luna = randomUUID();

    expect(await grantTitle(await storeWith(luna), ["takeBack", luna, "elPresidente"], now)).toMatchObject({ ok: false });
  });
});
