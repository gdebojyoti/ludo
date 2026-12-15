import { defineConfig, devices } from "@playwright/test";

// The browser tests (docs/browser-tests.md). Playwright starts a web app and a server of their own, on ports that
// `npm run dev` doesn't use, so both can run at once, and stops them after.
const webPort = 8093;
const serverPort = 4013;
const webOrigin = `http://localhost:${webPort}`;
const serverUrl = `http://localhost:${serverPort}`;

export default defineConfig({
  testDir: "browser-tests",
  fullyParallel: true,
  // More at once slow each other down, and finish no sooner.
  workers: 4,
  // A test left as `test.only` by mistake fails the run, which would otherwise skip the rest and pass.
  forbidOnly: true,
  reporter: "list",
  use: {
    baseURL: webOrigin,
    // Without the themes' animations, such as Christmas's snow, which WebKit draws slowly enough here to time out a test.
    contextOptions: { reducedMotion: "reduce" },
    // What happened in a test that failed, step by step, with the page at each: `npx playwright show-trace <file>`.
    trace: "retain-on-failure",
  },
  // Chrome's engine and Safari's, each at a phone's size and at 1280px, where the desktop layout starts.
  projects: [
    { name: "chromium-phone", use: devices["Pixel 7"] },
    { name: "chromium-desktop", use: devices["Desktop Chrome"] },
    { name: "webkit-phone", use: devices["iPhone 15"] },
    { name: "webkit-desktop", use: devices["Desktop Safari"] },
  ],
  webServer: [
    {
      // Not `npm run dev`, which reads the developer's `.env`: without one, everything is kept in memory.
      command: "node --import tsx src/index.ts",
      cwd: "../server",
      url: `${serverUrl}/health`,
      env: {
        NODE_ENV: "",
        PORT: String(serverPort),
        WEB_ORIGIN: webOrigin,
        WEB_APP_URL: `${webOrigin}/ludo`,
        DATABASE_URL: "",
      },
    },
    {
      // Pages don't reload when a file changes, which would fail a test halfway through.
      command: `npx webpack serve --mode development --port ${webPort} --no-hot --no-live-reload`,
      url: `${webOrigin}/ludo`,
      timeout: 120_000,
      // These win over the developer's `.env`. Every Player is a Guest, so nothing is at ACCOUNTS_URL.
      env: { SERVER_URL: serverUrl, ACCOUNTS_URL: "http://localhost:8094", XSOLLA_PROJECT_ID: "" },
    },
  ],
});
