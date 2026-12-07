import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { devSettingsOff } from "./dev-settings.js";
import { createGameServer, type GameServer } from "./server.js";
import { localSessionCookieName } from "./sessions.js";
import type { CallXsolla, XsollaSettings } from "./xsolla.js";

const webOrigin = "http://localhost:8083";
const xsolla: XsollaSettings = { projectId: "325103", apiKey: "test-key" };
const sku = "test-item";

let server: GameServer | undefined;

afterEach(async () => {
  await server?.io.close();
  server = undefined;
});

interface XsollaCall {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A server with Luna's Session, whose calls to Xsolla answer with a token, or fail, and are kept to be checked. */
const startServer = async (settings: XsollaSettings | null = xsolla, xsollaStatus = 201) => {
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
  }, {
    checkSession: async (token) => (token === "luna-session" ? { accountId: "luna-id", name: "Luna" } : undefined),
    callXsolla,
  });
  await new Promise<void>((resolve) => server?.httpServer.listen(0, resolve));
  const { port } = server.httpServer.address() as AddressInfo;
  const askForToken = (body: unknown, headers: Record<string, string> = {}) => fetch(`http://localhost:${port}/payments/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: webOrigin, ...headers },
    body: JSON.stringify(body),
  });
  return { calls, askForToken, port };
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
