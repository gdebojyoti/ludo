import { describe, expect, it } from "vitest";
import { readConfig } from "./config.js";
import { devSettingsOff } from "./dev-settings.js";

describe("readConfig", () => {
  it("uses local development defaults when nothing is set", () => {
    expect(readConfig({})).toEqual({
      port: 4003,
      webOrigins: ["http://localhost:8083"],
      webAppUrl: "http://localhost:8083/ludo",
      databaseUrl: null,
      sessionCookieName: "tablehop.session_token",
      devSettings: devSettingsOff,
      xsolla: null,
      xsollaWebhookSecret: null,
    });
  });

  it("reads the port, web address and web app's address from the environment", () => {
    expect(readConfig({
      PORT: "10000",
      WEB_ORIGIN: "https://tablehop.games",
      WEB_APP_URL: "https://tablehop.games/ludo",
    })).toEqual({
      port: 10000,
      webOrigins: ["https://tablehop.games"],
      webAppUrl: "https://tablehop.games/ludo",
      databaseUrl: null,
      sessionCookieName: "tablehop.session_token",
      devSettings: devSettingsOff,
      xsolla: null,
      xsollaWebhookSecret: null,
    });
  });

  it("reads Xsolla's webhook secret apart from its API key, so its webhooks stay on without it", () => {
    expect(readConfig({ XSOLLA_WEBHOOK_SECRET: " secret " })).toMatchObject({
      xsolla: null,
      xsollaWebhookSecret: "secret",
    });
  });

  it("reads several web addresses separated by commas", () => {
    expect(readConfig({ WEB_ORIGIN: "https://tablehop.games, https://www.tablehop.games," }).webOrigins)
      .toEqual(["https://tablehop.games", "https://www.tablehop.games"]);
  });

  it("rejects a port that is not a whole number", () => {
    expect(() => readConfig({ PORT: "abc" })).toThrow('PORT must be a port number, got "abc"');
  });

  it("drops a trailing slash from the web app's address", () => {
    expect(readConfig({ WEB_APP_URL: "https://tablehop.games/ludo/" }).webAppUrl).toBe("https://tablehop.games/ludo");
  });

  it("refuses to start on Render without the web app's address, so Players are never sent to localhost", () => {
    expect(() => readConfig({ RENDER: "true", DATABASE_URL: "postgres://ludo@neon.example/neondb" }))
      .toThrow("WEB_APP_URL must be set on Render");
  });

  it("reads the database's connection string", () => {
    expect(readConfig({ DATABASE_URL: " postgres://ludo:secret@localhost:5432/accounts " }).databaseUrl)
      .toBe("postgres://ludo:secret@localhost:5432/accounts");
  });

  it("reads the production session cookie on Render, where accounts sets it on tablehop.games", () => {
    const onRender = { RENDER: "true", WEB_APP_URL: "https://tablehop.games/ludo", DATABASE_URL: "postgres://ludo@neon" };

    expect(readConfig(onRender).sessionCookieName).toBe("__Secure-tablehop.session_token");
  });

  it("refuses to start on Render without the database, so no finished Game's result is lost", () => {
    expect(() => readConfig({ RENDER: "true", WEB_APP_URL: "https://tablehop.games/ludo" }))
      .toThrow("DATABASE_URL must be set on Render");
  });

  describe("the development settings", () => {
    const accountId = "3f1c9a52-7d4e-4b8a-9e21-5c6d7e8f9a0b";
    const devEnv = {
      DEV_PAY_DELAY_MS: "5000",
      DEV_FAILING_ACCOUNT_ID: ` ${accountId} `,
      DEV_CLOCK_START: "2026-11-30T18:28:00Z",
    };

    it("reads a delay before paying, an Account whose pay fails, and when the server's clock starts", () => {
      expect(readConfig(devEnv).devSettings).toEqual({
        payDelay: 5000,
        failingAccountId: accountId,
        clockStart: new Date("2026-11-30T18:28:00Z"),
      });
    });

    it("are all off on Render, whatever the environment says", () => {
      const onRender = {
        RENDER: "true", WEB_APP_URL: "https://tablehop.games/ludo", DATABASE_URL: "postgres://ludo@neon", ...devEnv,
      };

      expect(readConfig(onRender).devSettings).toEqual(devSettingsOff);
    });

    it("rejects a delay that isn't a whole number of milliseconds", () => {
      expect(() => readConfig({ DEV_PAY_DELAY_MS: "2s" }))
        .toThrow('DEV_PAY_DELAY_MS must be a whole number of milliseconds, got "2s"');
    });

    it("rejects a clock start that isn't a time", () => {
      expect(() => readConfig({ DEV_CLOCK_START: "midnight" }))
        .toThrow('DEV_CLOCK_START must be a time, such as 2026-11-30T18:28:00Z, got "midnight"');
    });
  });
});
