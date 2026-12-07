// Xsolla, the payment gateway for now (ADR-0021), in its sandbox: a signed-in Player asks for a payment token for an
// item in Xsolla's catalog, and the web app opens Xsolla's sandbox payment UI with it. Nothing is credited yet: that
// waits for Xsolla's signed webhook.
//
// The API key is enough to make payment tokens for the project, so it's never logged or sent to the browser.
import express, { type Express, type Request } from "express";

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
 * The Player's IPv4 address, if it's a public one: as Render's proxy says it saw it, first in `X-Forwarded-For`, and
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
