import { expect, test, type Page } from "@playwright/test";

/** Opens the Start screen, and returns the Player name it says this browser will play as. */
const openStartScreen = async (page: Page) => {
  await page.goto("/ludo");
  // The name has no role or label of its own, only this text before it.
  const playerName = page.getByText("You'll play as").locator("+ *");
  await expect(playerName).toBeVisible();
  return playerName.innerText();
};

test("a Host creates a Game, and a second Player joins it with the Game code", async ({ page: host, browser }) => {
  // A second browser, as far as Ludo can tell: it has its own cookies and storage.
  const joinerContext = await browser.newContext();
  const joiner = await joinerContext.newPage();
  const hostName = await openStartScreen(host);
  const joinerName = await openStartScreen(joiner);

  await host.getByRole("button", { name: "Create a game" }).click();
  await host.getByRole("dialog", { name: "Choose a mode" }).getByRole("button", { name: "Create game" }).click();
  const gameCode = (await host.getByRole("img", { name: "Game code" }).innerText()).replace(/\s/g, "");
  expect(gameCode).toMatch(/^\d{6}$/);
  await expect(host.getByText("You can start the game once someone joins.")).toBeVisible();

  await joiner.getByLabel("Join with a game code").fill(gameCode);
  await joiner.getByRole("button", { name: "Join", exact: true }).click();

  // Each sees both Players, themselves first.
  const openPlaces = ["Waiting for a player…", "Waiting for a player…"];
  await expect(joiner.getByRole("listitem")).toContainText([joinerName, hostName, ...openPlaces]);
  await expect(host.getByRole("listitem")).toContainText([hostName, joinerName, ...openPlaces]);
  // Only the Host can start it.
  await expect(host.getByRole("button", { name: "Start with 2 players" })).toBeEnabled();
  await expect(joiner.getByText(`Waiting for ${hostName} to start`)).toBeVisible();

  await joinerContext.close();
});
