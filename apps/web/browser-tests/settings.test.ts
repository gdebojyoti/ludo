import { expect } from "@playwright/test";
import { test } from "./players";

test("Settings opens, and a setting can be changed", async ({ page }) => {
  await page.goto("/ludo");

  // A tab on phones, and a button that opens a dialog on desktop.
  await page.getByRole("button", { name: "Settings" }).click();

  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  const automaticMove = page.getByRole("switch", { name: "Automatic move" });
  await expect(automaticMove).not.toBeChecked();
  await automaticMove.click();
  await expect(automaticMove).toBeChecked();
});
