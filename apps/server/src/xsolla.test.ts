import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";

import { economyConfig, type EconomyConfig } from "@ludo/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMemoryAccountStore, type AccountStore } from "./account-store.js";
import { devSettingsOff } from "./dev-settings.js";
import { createGameServer, type GameServer } from "./server.js";
import { localSessionCookieName } from "./sessions.js";
import type { CallXsolla, XsollaSettings } from "./xsolla.js";

const webOrigin = "http://localhost:8083";
const xsolla: XsollaSettings = { projectId: "325103", apiKey: "test-key" };
const sku = "test-item";

const webhookSecret = "test-webhook-secret";
const noon = "2026-12-08T06:30:00.000Z";

// The packs the test catalog sells, and its SKUs for them.
const economy: EconomyConfig = {
  ...economyConfig,
  levelRewards: {},
  packs: { coins1000: { name: "1000 Coins", coins: 1000 }, supporterPack: { name: "Supporter Pack", coins: 2000 } },
};
const coinsSku = "4de848e8-b26a-48d4-9dfb-884bb476e6e3";
const supporterSku = "bb522477-e8a2-4582-8e12-f76fe953f5ba";

let server: GameServer | undefined;
let accounts: AccountStore;

beforeEach(async () => {
  accounts = createMemoryAccountStore();
  await accounts.markSeen("luna-id", { coins: 100, xp: 0 }, economy, new Date(noon));
});

afterEach(async () => {
  await server?.io.close();
  server = undefined;
});

interface XsollaCall {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/**
 * A server with Luna's Session, whose calls to Xsolla answer with a token, or fail, and are kept to be checked, and which
 * checks Xsolla's webhooks with the test secret, unless it's given none.
 */
const startServer = async (
  settings: XsollaSettings | null = xsolla,
  xsollaStatus = 201,
  secret: string | null = webhookSecret,
) => {
  const calls: XsollaCall[] = [];
  const callXsolla: CallXsolla = async (url, init) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(JSON.stringify(xsollaStatus === 201 ? { token: "pay-token", order_id: 1 } : { errorCode: 4001 }), {
      status: xsollaStatus,
    });
  };
  server = createGameServer({
    port: 0,
    webOrigins: [webOrigin],
    webAppUrl: `${webOrigin}/ludo`,
    databaseUrl: null,
    sessionCookieName: localSessionCookieName,
    devSettings: devSettingsOff,
    xsolla: settings,
    xsollaWebhookSecret: secret,
  }, {
    checkSession: async (token) => (token === "luna-session" ? { accountId: "luna-id", name: "Luna" } : undefined),
    callXsolla,
    accounts,
    economy,
    now: () => new Date(noon),
  });
  await new Promise<void>((resolve) => server?.httpServer.listen(0, resolve));
  const { port } = server.httpServer.address() as AddressInfo;
  const askForToken = (body: unknown, headers: Record<string, string> = {}) => fetch(`http://localhost:${port}/payments/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: webOrigin, ...headers },
    body: JSON.stringify(body),
  });
  /** Sends Xsolla's webhook, signed with the test secret, as Xsolla signs it, unless it's given another signature. */
  const sendWebhook = (body: unknown, signature?: string) => {
    const raw = JSON.stringify(body);
    return fetch(`http://localhost:${port}/payments/xsolla/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Signature ${signature ?? createHash("sha1").update(raw + webhookSecret).digest("hex")}`,
      },
      body: raw,
    });
  };
  return { calls, askForToken, sendWebhook, port };
};

const signedIn = { cookie: `${localSessionCookieName}=luna-session.signature` };

describe("POST /payments/token", () => {
  it("gets a sandbox payment token from Xsolla for a signed-in Player, passing on their IP address", async () => {
    const { calls, askForToken } = await startServer();

    const response = await askForToken({ sku }, { ...signedIn, "x-forwarded-for": "203.0.113.7, 10.0.0.1" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: "pay-token" });
    expect(response.headers.get("access-control-allow-origin")).toBe(webOrigin);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe("https://store.xsolla.com/api/v3/project/325103/admin/payment/token");
    expect(call?.headers.Authorization).toBe(`Basic ${Buffer.from("325103:test-key").toString("base64")}`);
    expect(call?.headers["X-User-Ip"]).toBe("203.0.113.7");
    expect(call?.body).toEqual({
      sandbox: true,
      user: { id: { value: "luna-id" }, name: { value: "Luna" } },
      purchase: { items: [{ sku, quantity: 1 }] },
      settings: { return_url: `${webOrigin}/ludo` },
    });
  });

  it("gives the country instead when the Player has no public IPv4 address, as against a local server", async () => {
    const { calls, askForToken } = await startServer();

    await askForToken({ sku }, signedIn);

    expect(calls[0]?.headers["X-User-Ip"]).toBeUndefined();
    expect(calls[0]?.body.user).toMatchObject({ country: { value: "IN", allow_modify: true } });
  });

  it("refuses a Guest, and a Session that isn't one, without calling Xsolla", async () => {
    const { calls, askForToken } = await startServer();

    const guest = await askForToken({ sku });
    const forged = await askForToken({ sku }, { cookie: `${localSessionCookieName}=made-up.signature` });

    expect(guest.status).toBe(401);
    expect(await guest.json()).toEqual({ error: "notSignedIn" });
    expect(forged.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("refuses a SKU Xsolla couldn't have", async () => {
    const { calls, askForToken } = await startServer();

    const response = await askForToken({ sku: "a sku/with?things" }, signedIn);

    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("says payments are off when Xsolla isn't set up", async () => {
    const { askForToken } = await startServer(null);

    const response = await askForToken({ sku }, signedIn);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "paymentsOff" });
  });

  it("says Xsolla failed when it refuses", async () => {
    const { askForToken } = await startServer(xsolla, 422);

    const response = await askForToken({ sku }, signedIn);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "xsollaFailed" });
  });

  it("lets the web app's browser ask first whether it may send the session cookie", async () => {
    const { port } = await startServer();

    const response = await fetch(`http://localhost:${port}/payments/token`, {
      method: "OPTIONS",
      headers: { origin: webOrigin, "access-control-request-method": "POST" },
    });

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  });
});

/** Xsolla's webhook saying an order was paid for: one of the item, in the sandbox, by the Account. */
const orderPaid = (sku: string, invoiceId = "1001", accountId = "luna-id") => ({
  notification_type: "order_paid",
  items: [{ sku, type: "bundle", is_pre_order: false, quantity: 1, amount: "99", promotions: [], custom_attributes: {} }],
  order: {
    id: 51,
    mode: "sandbox",
    currency_type: "real",
    currency: "INR",
    amount: "99",
    status: "paid",
    platform: "xsolla",
    comment: null,
    invoice_id: invoiceId,
    promotions: [],
    coupons: [],
  },
  user: { external_id: accountId, email: "luna@example.com" },
  custom_parameters: {},
});

/** The Account's purchases in its ledger. */
const purchasesOf = async (accountId: string) => {
  return (await accounts.findLedger(accountId)).filter((entry) => entry.source === "purchase");
};

describe("POST /payments/xsolla/webhook", () => {
  it("says an Account Ludo has seen is valid, and one it hasn't isn't", async () => {
    const { sendWebhook } = await startServer();

    const valid = await sendWebhook({ notification_type: "user_validation", user: { id: "luna-id" } });
    const invalid = await sendWebhook({ notification_type: "user_validation", user: { id: "made-up-id" } });

    expect(valid.status).toBe(204);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: { code: "INVALID_USER", message: "Invalid user" } });
  });

  it("credits a paid order's Coins, recorded with the gateway's name and Xsolla's payment ID", async () => {
    const { sendWebhook } = await startServer();

    const response = await sendWebhook(orderPaid(coinsSku, "1001"));

    expect(response.status).toBe(204);
    expect(await purchasesOf("luna-id")).toEqual([expect.objectContaining({
      coins: 1000,
      xp: 0,
      gateway: "xsolla",
      paymentId: "1001",
      packId: "coins1000",
      at: noon,
    })]);
    expect(await accounts.findBalance("luna-id")).toEqual({ coins: 1100, xp: 0 });
  });

  it("credits a bundle once, leaving out the items it holds, which the order lists beside it", async () => {
    const { sendWebhook } = await startServer();
    const order = orderPaid(coinsSku, "1006");
    // As Xsolla's sandbox sent it: the Coin currency the bundle holds, first.
    const coin = { sku: "40a510d0-a627-4c2a-be20-df3bf0718837", type: "virtual_currency", quantity: 1000, amount: "0" };

    const response = await sendWebhook({ ...order, items: [coin, ...order.items] });

    expect(response.status).toBe(204);
    expect(await purchasesOf("luna-id")).toEqual([expect.objectContaining({ coins: 1000, packId: "coins1000" })]);
  });

  it("credits an order whose quantity Xsolla sends as text", async () => {
    const { sendWebhook } = await startServer();
    const order = orderPaid(coinsSku, "1005");

    const response = await sendWebhook({ ...order, items: order.items.map((item) => ({ ...item, quantity: "1" })) });

    expect(response.status).toBe(204);
    expect(await purchasesOf("luna-id")).toEqual([expect.objectContaining({ coins: 1000, paymentId: "1005" })]);
  });

  it("credits the Supporter pack's Coins", async () => {
    const { sendWebhook } = await startServer();

    await sendWebhook(orderPaid(supporterSku, "1002"));

    expect(await purchasesOf("luna-id")).toEqual([expect.objectContaining({ coins: 2000, packId: "supporterPack" })]);
  });

  it("credits an order once when it arrives twice, saying both times that it's done", async () => {
    const { sendWebhook } = await startServer();

    const first = await sendWebhook(orderPaid(coinsSku, "1001"));
    const second = await sendWebhook(orderPaid(coinsSku, "1001"));

    expect([first.status, second.status]).toEqual([204, 204]);
    expect(await purchasesOf("luna-id")).toHaveLength(1);
  });

  it("credits nothing for a forged webhook, or one with no signature", async () => {
    const { port, sendWebhook } = await startServer();

    const forged = await sendWebhook(orderPaid(coinsSku), "0".repeat(40));
    const unsigned = await fetch(`http://localhost:${port}/payments/xsolla/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderPaid(coinsSku)),
    });

    expect(forged.status).toBe(400);
    expect(await forged.json()).toEqual({ error: { code: "INVALID_SIGNATURE", message: "Invalid signature" } });
    expect(unsigned.status).toBe(400);
    expect(await purchasesOf("luna-id")).toEqual([]);
  });

  it("credits nothing yet for an item Ludo doesn't sell, or an Account it hasn't seen, so Xsolla sends it again", async () => {
    const { sendWebhook } = await startServer();

    const unknownItem = await sendWebhook(orderPaid("some-other-sku"));
    const unknownAccount = await sendWebhook(orderPaid(coinsSku, "1003", "ginny-id"));
    await accounts.markSeen("ginny-id", { coins: 0, xp: 0 }, economy, new Date(noon));
    const sentAgain = await sendWebhook(orderPaid(coinsSku, "1003", "ginny-id"));

    expect(unknownItem.status).toBe(500);
    expect(unknownAccount.status).toBe(500);
    expect(await purchasesOf("luna-id")).toEqual([]);
    expect(sentAgain.status).toBe(204);
    expect(await purchasesOf("ginny-id")).toHaveLength(1);
  });

  it("refuses for good a signed order that isn't one Ludo's payment tokens make", async () => {
    const { sendWebhook } = await startServer();
    const order = orderPaid(coinsSku);

    const response = await sendWebhook({ ...order, items: [...order.items, ...order.items] });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "INVALID_PARAMETER", message: "Invalid parameter" } });
    expect(await purchasesOf("luna-id")).toEqual([]);
  });

  it("credits nothing while it has no secret to check with, so Xsolla sends it again", async () => {
    const { sendWebhook } = await startServer(xsolla, 201, null);

    const response = await sendWebhook(orderPaid(coinsSku));

    expect(response.status).toBe(500);
    expect(await purchasesOf("luna-id")).toEqual([]);
  });

  it("acknowledges the webhooks it has nothing to do for", async () => {
    const { sendWebhook } = await startServer();

    const response = await sendWebhook({ notification_type: "payment", transaction: { id: 1001 } });

    expect(response.status).toBe(204);
  });

  it("stays on while Xsolla doesn't start new purchases (ADR-0021)", async () => {
    const { sendWebhook } = await startServer(null);

    const response = await sendWebhook(orderPaid(coinsSku, "1004"));

    expect(response.status).toBe(204);
    expect(await purchasesOf("luna-id")).toHaveLength(1);
  });
});
