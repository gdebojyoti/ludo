// Xsolla, the payment gateway for now (ADR-0021), in its sandbox: a signed-in Player asks for a payment token for an
// item in Xsolla's catalog, and the web app opens Xsolla's sandbox payment UI with it. The pack is credited only once
// Xsolla's signed webhook says the order was paid, never from the address Xsolla sends the Player back to.
//
// The API key is enough to make payment tokens for the project, and the webhook secret to forge a paid order, so neither
// is ever logged or sent to the browser.
import { createHash, timingSafeEqual } from "node:crypto";

import express, { type Express, type Request, type Response } from "express";

import type { Payments } from "./payments.js";
import { sessionTokenIn, type CheckSession } from "./sessions.js";

/** Ludo's project on Xsolla, and the API key made for it on Xsolla's dashboard. */
export interface XsollaSettings {
  projectId: string;
  apiKey: string;
}

/** Xsolla's settings if both are set, otherwise null, and the token endpoint answers that payments are off. */
export const readXsollaSettings = (env: NodeJS.ProcessEnv): XsollaSettings | null => {
  const projectId = env.XSOLLA_PROJECT_ID?.trim();
  const apiKey = env.XSOLLA_API_KEY?.trim();
  return projectId && apiKey ? { projectId, apiKey } : null;
};

/**
 * The secret Xsolla signs its webhooks with (Project settings > Webhooks) if it's set, otherwise null, and the webhooks
 * are refused. Read apart from the API key, as the webhooks stay on even when Xsolla starts no new purchases.
 */
export const readXsollaWebhookSecret = (env: NodeJS.ProcessEnv): string | null => {
  return env.XSOLLA_WEBHOOK_SECRET?.trim() || null;
};

/** The id in the economy config of the pack each of the Xsolla catalog's SKUs is. */
const packIdsBySku: Record<string, string> = {
  "4de848e8-b26a-48d4-9dfb-884bb476e6e3": "coins1000",
  "bb522477-e8a2-4582-8e12-f76fe953f5ba": "supporterPack",
};

/** Makes the call to Xsolla. Tests replace it, so they never reach Xsolla. */
export type CallXsolla = typeof fetch;

interface Options {
  webOrigins: string[];
  webAppUrl: string;
  sessionCookieName: string;
  checkSession: CheckSession | undefined;
  xsolla: XsollaSettings | null;
  callXsolla: CallXsolla;
}

/** What the browser is sent: the token to open Xsolla's payment UI with, or why there isn't one. */
export type PaymentTokenReply = { token: string } | { error: "notSignedIn" | "paymentsOff" | "badRequest" | "xsollaFailed" };

// What Xsolla's SKUs are made of, so the browser can't put anything else into the request.
const skuPattern = /^[\w.-]{1,255}$/;

export const handleXsollaPayments = (app: Express, options: Options) => {
  const { webOrigins, webAppUrl, sessionCookieName, checkSession, xsolla, callXsolla } = options;

  // The web app is on another origin, and sends the session cookie, so the browser asks first whether it may (CORS),
  // as Socket.IO's own CORS setting answers for its connections.
  app.use("/payments", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && webOrigins.includes(origin)) {
      res.set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST",
        Vary: "Origin",
      });
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.post("/payments/token", express.json(), async (req, res) => {
    const reply = (status: number, body: PaymentTokenReply) => res.status(status).json(body);
    if (!xsolla) return reply(503, { error: "paymentsOff" });

    const token = sessionTokenIn(req.headers.cookie, sessionCookieName);
    const account = token && checkSession ? await checkSession(token) : undefined;
    if (!account) return reply(401, { error: "notSignedIn" });

    const sku: unknown = req.body?.sku;
    if (typeof sku !== "string" || !skuPattern.test(sku)) return reply(400, { error: "badRequest" });

    // Xsolla works out the currency from the Player's country, or from their IP address if it isn't given. It sees the
    // server's address, not the Player's, so it's passed on. It takes only a public IPv4 address, which a Player playing
    // against a local server doesn't have, so there the country is India's, which the Player can change in the UI.
    const ip = playerIpOf(req);
    const response = await callXsolla(`https://store.xsolla.com/api/v3/project/${xsolla.projectId}/admin/payment/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${xsolla.projectId}:${xsolla.apiKey}`).toString("base64")}`,
        "Content-Type": "application/json",
        ...(ip && { "X-User-Ip": ip }),
      },
      body: JSON.stringify({
        sandbox: true,
        user: {
          id: { value: account.accountId },
          name: { value: account.name },
          ...(!ip && { country: { value: "IN", allow_modify: true } }),
        },
        purchase: { items: [{ sku, quantity: 1 }] },
        settings: { return_url: webAppUrl },
      }),
    }).catch(() => undefined);

    if (!response?.ok) {
      // Xsolla's reasons, such as an unknown SKU, are worth seeing while trying it, and never hold the API key.
      console.error(`Xsolla refused a payment token: ${response?.status ?? "no answer"} ${await response?.text()}`);
      return reply(502, { error: "xsollaFailed" });
    }
    const { token: paymentToken } = (await response.json()) as { token: string };
    return reply(200, { token: paymentToken });
  });
};

/**
 * Xsolla's webhooks, each signed with the webhook secret: whether an Account it's asked about exists, and that an order
 * was paid, which credits its pack. They're answered whether or not Xsolla starts new purchases, so a purchase started
 * before a switch to another gateway is still credited (ADR-0021).
 *
 * Xsolla takes a 204 as done, and a 400 as refused for good, which it shows in its dashboard. Any other answer it sends
 * again later, for up to 12 hours, so a paid order Ludo can't credit yet, such as while the database is down or the
 * secret isn't set, is answered with a 500, and credited once whatever's wrong is put right.
 */
export const handleXsollaWebhooks = (app: Express, webhookSecret: string | null, payments: Payments) => {
  // Kept as the bytes that came, as the signature is of those, not of the JSON they parse to.
  app.post("/payments/xsolla/webhook", express.raw({ type: () => true }), async (req, res) => {
    // Each webhook is logged with how it was answered and why, so what Xsolla sent can be seen in the server's logs in
    // production. Never with the signature or the secret, or the Player's email.
    const log = (type: string, answer: string) => console.log(`Xsolla's ${type} webhook: ${answer}`);

    if (!webhookSecret) {
      console.error("Xsolla sent a webhook, but XSOLLA_WEBHOOK_SECRET isn't set to check it with: answered 500");
      return res.sendStatus(500);
    }
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!isSignedBy(webhookSecret, body, req.headers.authorization)) {
      log("unchecked", `refused, INVALID_SIGNATURE (${signatureShape(req.headers.authorization)}, ${body.length} bytes)`);
      return refuse(res, "INVALID_SIGNATURE");
    }
    const notification = asObject(parseJson(body.toString("utf8")));
    if (!notification) {
      log("unreadable", `refused, INVALID_PARAMETER (not a JSON object, ${body.length} bytes)`);
      return refuse(res, "INVALID_PARAMETER");
    }
    const type = asText(notification.notification_type) ?? "untyped";

    if (type === "user_validation") {
      const accountId = asText(asObject(notification.user)?.id);
      if (accountId && await payments.accountExists(accountId)) {
        log(type, `answered 204, Account ${accountId} exists`);
        return res.sendStatus(204);
      }
      log(type, `refused, INVALID_USER (Account ${accountId ?? "missing"}; ${shapeOf(notification)})`);
      return refuse(res, "INVALID_USER");
    }

    if (type === "order_paid") {
      const accountId = asText(asObject(notification.user)?.external_id);
      const paymentId = asText(asObject(notification.order)?.invoice_id);
      // An order lists what a bundle holds, such as the Coin currency in a Coin pack, as items of its own, beside the
      // bundle. Ludo's payment tokens are each for one item, so the one item that's one of Ludo's packs is what's
      // credited, and the rest is what it holds.
      const items = Array.isArray(notification.items) ? notification.items.map(asObject) : [];
      const skus = items.map((item) => asText(item?.sku) ?? "missing");
      const packItems = items.filter((item) => Object.hasOwn(packIdsBySku, asText(item?.sku) ?? ""));
      const [item] = packItems;
      const sku = asText(item?.sku);
      // A whole number, which Xsolla may send as text.
      const quantity = Number(asText(item?.quantity));
      const order = `order ${paymentId ?? "with no invoice_id"}, Account ${accountId ?? "missing"}, SKUs ${skus.join(",")}`;
      if (!accountId || !paymentId || packItems.length > 1 || (sku && (!Number.isInteger(quantity) || quantity < 1))) {
        log(type, `refused, INVALID_PARAMETER (${order}, ${packItems.length} packs; ${shapeOf(notification)})`);
        return refuse(res, "INVALID_PARAMETER");
      }
      const packId = sku === undefined ? undefined : packIdsBySku[sku];
      const result = packId
        ? await payments.credit({ gateway: "xsolla", paymentId, accountId, packId, quantity })
        : "unknownPack";
      if (result === "unknownPack" || result === "unknownAccount") {
        // Sent again later, so it's credited once the SKU is added, or the Account seen.
        console.error(`Can't credit Xsolla's paid ${order} yet: ${result}, answered 500`);
        return res.sendStatus(500);
      }
      log(type, `answered 204, ${result} (${order}, pack ${packId})`);
      return res.sendStatus(204);
    }

    // Such as `payment`, which `order_paid` repeats, and `refund`, which nothing is taken back for yet.
    log(type, "answered 204, nothing to do");
    return res.sendStatus(204);
  });
};

/** What the `Authorization` header looked like, without the signature in it, to tell a missing one from a wrong one. */
const signatureShape = (authorization: string | undefined) => {
  if (authorization === undefined) return "no Authorization header";
  const [scheme = "", value = ""] = authorization.split(" ");
  return `Authorization "${scheme} <${value.length} characters>"`;
};

/**
 * The names of the fields in a webhook, and in its `user`, `order` and first item, never their values, which hold the
 * Player's email, to show what Xsolla sent when it isn't what Ludo reads.
 */
const shapeOf = (notification: Record<string, unknown>) => {
  const keysOf = (value: unknown) => Object.keys(asObject(value) ?? {}).join(",");
  const [item] = Array.isArray(notification.items) ? notification.items : [];
  return `fields ${keysOf(notification)}; user ${keysOf(notification.user)}; order ${keysOf(notification.order)}; ` +
    `item ${keysOf(item)}`;
};

/** Whether the signature in Xsolla's `Authorization` header is the SHA-1 of the body with the secret after it. */
const isSignedBy = (secret: string, body: Buffer, authorization: string | undefined): boolean => {
  const given = Buffer.from(authorization?.match(/^Signature ([0-9a-f]{40})$/i)?.[1]?.toLowerCase() ?? "", "utf8");
  const expected = Buffer.from(createHash("sha1").update(body).update(secret).digest("hex"), "utf8");
  // Compared in a time that doesn't depend on how much of it is right, so it can't be guessed a character at a time.
  return given.length === expected.length && timingSafeEqual(given, expected);
};

/** The reasons Xsolla knows a webhook can be refused for, each with the message it shows with it. */
const refusals = {
  INVALID_SIGNATURE: "Invalid signature",
  INVALID_PARAMETER: "Invalid parameter",
  INVALID_USER: "Invalid user",
};

/** Refuses the webhook for good, saying why. */
const refuse = (res: Response, code: keyof typeof refusals) => {
  return res.status(400).json({ error: { code, message: refusals[code] } });
};

/** What the JSON text holds, or undefined if it isn't JSON. */
const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The value as an object of named values, or undefined if it isn't one. */
const asObject = (value: unknown): Record<string, unknown> | undefined => {
  const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
  return isObject ? value as Record<string, unknown> : undefined;
};

/** The value as a string, a number turned into one, as Xsolla sends some IDs as either, or undefined. */
const asText = (value: unknown): string | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" && value !== "" ? value : undefined;
};

/**
 * The Player's IPv4 address, if it's a public one: as the host's proxy says it saw it, first in `X-Forwarded-For`, and
 * otherwise as the connection came in.
 */
const playerIpOf = (req: Request): string | undefined => {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  const ip = (first || req.socket.remoteAddress)?.replace(/^::ffff:/, "");
  return ip && isPublicIpv4(ip) ? ip : undefined;
};

const isPublicIpv4 = (ip: string): boolean => {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a = 0, b = 0] = parts;
  return !(a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127));
};
