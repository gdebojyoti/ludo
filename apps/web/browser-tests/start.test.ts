import { expect, test } from "@playwright/test";

test("the Start screen shows once the server has answered", async ({ page }) => {
  await page.goto("/ludo");

  await expect(page.getByRole("heading", { name: "Ludo" })).toBeVisible();
  // Hidden until the server says that the Player isn't in a Game.
  await expect(page.getByRole("button", { name: "Create a game" })).toBeEnabled();
  await expect(page.getByLabel("Join with a game code")).toBeEditable();
});
