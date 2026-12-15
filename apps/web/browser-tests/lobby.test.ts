import { expect, type Page } from "@playwright/test";
import { createGame, joinGame, openStartScreen, test } from "./players";

const openPlaces = ["Waiting for a player…", "Waiting for a player…"];

/** Shares the Join link from the Lobby, and returns the link the phone's share sheet would be given. */
const shareJoinLink = async (host: Page) => {
  const [joinLink] = await Promise.all([
    // In place of the share sheet, which a test can't use, and which not every browser has.
    host.evaluate(() => new Promise<string | undefined>((resolve) => {
      Object.defineProperty(navigator, "share", { value: async ({ url }: ShareData) => resolve(url) });
    })),
    host.getByRole("button", { name: "Share join link" }).click(),
  ]);
  return joinLink ?? "";
};

test("a Host creates a Game, and a second Player joins it with the Game code", async ({ page: host, joiner }) => {
  const hostName = await openStartScreen(host);
  const joinerName = await openStartScreen(joiner);

  const gameCode = await createGame(host);
  expect(gameCode).toMatch(/^\d{6}$/);
  await expect(host.getByText("You can start the game once someone joins.")).toBeVisible();

  await joinGame(joiner, gameCode);

  // Each sees both Players, themselves first.
  await expect(joiner.getByRole("listitem")).toContainText([joinerName, hostName, ...openPlaces]);
  await expect(host.getByRole("listitem")).toContainText([hostName, joinerName, ...openPlaces]);
  // Only the Host can start it.
  await expect(host.getByRole("button", { name: "Start with 2 players" })).toBeEnabled();
  await expect(joiner.getByText(`Waiting for ${hostName} to start`)).toBeVisible();
});

test("a Join link takes a Player who has never opened Ludo straight to the Lobby", async ({ page: host, joiner }) => {
  const hostName = await openStartScreen(host);
  const gameCode = await createGame(host);
  const joinLink = await shareJoinLink(host);
  expect(joinLink).toContain(`/ludo?join=${gameCode}`);

  await joiner.goto(joinLink);

  await expect(joiner.getByRole("listitem")).toContainText(["You", hostName, ...openPlaces]);
  await expect(host.getByRole("button", { name: "Start with 2 players" })).toBeEnabled();
  // Used once, so reloading the page doesn't try to join again.
  await expect(joiner).toHaveURL("/ludo");
});
