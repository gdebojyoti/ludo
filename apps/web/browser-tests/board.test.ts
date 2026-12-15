import { expect, type Page } from "@playwright/test";
import { createGame, joinGame, openStartScreen, test } from "./players";

/** Whose Turn the Board says it is. */
const turnOn = (page: Page) => page.getByText(/^(Your|Opponent's) turn$/);

/** Checks that the Board shows the viewer's Tokens and their opponent's, all still in their Yards. */
const expectNewBoard = async (page: Page, opponentName: string) => {
  await expect(page.getByRole("img", { name: "Your yard: 4 tokens" })).toBeVisible();
  await expect(page.getByRole("img", { name: `${opponentName}'s yard: 4 tokens` })).toBeVisible();
};

/** Starts a Game between two Players, and returns their Player names. */
const startGame = async (host: Page, joiner: Page) => {
  const hostName = await openStartScreen(host);
  const joinerName = await openStartScreen(joiner);
  await joinGame(joiner, await createGame(host));
  await host.getByRole("button", { name: "Start with 2 players" }).click();
  return { hostName, joinerName };
};

test("the Host starts the Game, and both Players see the Board", async ({ page: host, joiner }) => {
  const { hostName, joinerName } = await startGame(host, joiner);

  await expectNewBoard(host, joinerName);
  await expectNewBoard(joiner, hostName);

  // Who goes first is picked at random, but it's one of them, and only they can Roll.
  const hostGoesFirst = await turnOn(host).innerText() === "Your turn";
  const [first, second] = hostGoesFirst ? [host, joiner] : [joiner, host];
  await expect(turnOn(first)).toHaveText("Your turn");
  await expect(first.getByRole("button", { name: "Roll", exact: true })).toBeEnabled();
  await expect(turnOn(second)).toHaveText("Opponent's turn");
  await expect(second.getByRole("button", { name: "Roll", exact: true })).toBeHidden();
});

test("a Player who reloads the page is back in their Game", async ({ page: host, joiner }) => {
  const { hostName } = await startGame(host, joiner);
  await expectNewBoard(joiner, hostName);
  const turn = await turnOn(joiner).innerText();

  await joiner.reload();

  await expectNewBoard(joiner, hostName);
  await expect(turnOn(joiner)).toHaveText(turn);
});
