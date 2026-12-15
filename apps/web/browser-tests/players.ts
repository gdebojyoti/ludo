import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

// Refuses to play Ludo's sounds, which WebKit would play out loud on the machine running the tests, even with no window.
// Ludo plays on silently, as it does when a browser refuses.
const silence = (context: BrowserContext) => context.addInitScript(() => {
  HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("Silenced in tests", "NotAllowedError"));
});

/**
 * Playwright's `test`, without Ludo's sounds, and with a page for a second Player, `joiner`, beside its own `page`.
 * It's in a second browser, as far as Ludo can tell, with its own cookies and storage.
 */
export const test = base.extend<{ joiner: Page }>({
  context: async ({ context }, use) => {
    await silence(context);
    await use(context);
  },
  joiner: async ({ browser }, use) => {
    const context = await browser.newContext();
    await silence(context);
    await use(await context.newPage());
    await context.close();
  },
});

/** Opens the Start screen, and returns the Player name it says this browser will play as. */
export const openStartScreen = async (page: Page) => {
  await page.goto("/ludo");
  // The name has no role or label of its own, only this text before it.
  const playerName = page.getByText("You'll play as").locator("+ *");
  await expect(playerName).toBeVisible();
  return playerName.innerText();
};

/** Creates a Classic Game from the Start screen, and returns its Game code once the Lobby shows it. */
export const createGame = async (host: Page) => {
  await host.getByRole("button", { name: "Create a game" }).click();
  await host.getByRole("dialog", { name: "Choose a mode" }).getByRole("button", { name: "Create game" }).click();
  return (await host.getByRole("img", { name: "Game code" }).innerText()).replace(/\s/g, "");
};

/** Joins a Game from the Start screen with its Game code. */
export const joinGame = async (joiner: Page, gameCode: string) => {
  await joiner.getByLabel("Join with a game code").fill(gameCode);
  await joiner.getByRole("button", { name: "Join", exact: true }).click();
};
