import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClientToServerEvents, ServerToClientEvents } from "@ludo/shared";
import { createGameServer, type GameServer } from "./server.js";
import { localSessionCookieName } from "./sessions.js";
import { devSettingsOff } from "./dev-settings.js";

const webOrigin = "http://localhost:8083";
const hostAppOrigin = "https://tablehop.games";

let server: GameServer;
let url: string;

beforeEach(async () => {
  const webOrigins = [webOrigin, hostAppOrigin];
  server = createGameServer({
    port: 0,
    webOrigins,
    webAppUrl: `${webOrigin}/ludo`,
    databaseUrl: null,
    sessionCookieName: localSessionCookieName,
    devSettings: devSettingsOff,
  });
  await new Promise<void>((resolve) => server.httpServer.listen(0, resolve));
  const { port } = server.httpServer.address() as AddressInfo;
  url = `http://localhost:${port}`;
});

afterEach(async () => {
  await server.io.close();
});

describe("createGameServer", () => {
  it("answers the health check", async () => {
    const response = await fetch(`${url}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("answers a ping from a connected web app", async () => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(url, {
      extraHeaders: { origin: webOrigin },
    });

    try {
      const reply = await new Promise((resolve) => socket.emit("ping", resolve));
      expect(reply).toBe("pong");
    } finally {
      socket.disconnect();
    }
  });

  it("lets only the listed web addresses call it from a browser", async () => {
    const handshake = (origin: string) => fetch(`${url}/socket.io/?EIO=4&transport=polling`, {
      headers: { origin },
    });

    const fromWebApp = await handshake(webOrigin);
    const fromHostApp = await handshake(hostAppOrigin);
    const fromElsewhere = await handshake("https://example.com");

    expect(fromWebApp.headers.get("access-control-allow-origin")).toBe(webOrigin);
    // The web app sends the player ID cookie, so the browser must be allowed to send credentials.
    expect(fromWebApp.headers.get("access-control-allow-credentials")).toBe("true");
    expect(fromHostApp.headers.get("access-control-allow-origin")).toBe(hostAppOrigin);
    expect(fromElsewhere.headers.get("access-control-allow-origin")).not.toBe("https://example.com");
  });
});
