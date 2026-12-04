// Checks the Achievements Ludo has, so a change to the config can't break a rule ADR-0019 set.
import { describe, expect, it } from "vitest";

import type { AchievementConfig } from "../achievements.js";
import { achievementConfig } from "./achievements.js";
import { titleConfig } from "./titles.js";

const achievements: Array<[string, AchievementConfig]> = Object.entries(achievementConfig);

describe("the Achievements config", () => {
  it.each(achievements)("names %s with something to show, with no spaces around it", (_, { name }) => {
    expect(name.trim()).toBe(name);
    expect(name).not.toBe("");
  });

  it("gives each a name of its own", () => {
    expect(new Set(achievements.map(([, { name }]) => name)).size).toBe(achievements.length);
  });

  it.each(achievements)("gives some XP, and whole numbers of Coins and XP: %s", (_, { reward: { coins, xp } }) => {
    expect(Number.isInteger(coins) && coins >= 0).toBe(true);
    expect(Number.isInteger(xp) && xp > 0).toBe(true);
  });

  it("gives each Title from one Achievement at most, and none that's exclusive", () => {
    const titles = achievements.flatMap(([, { title }]) => title ?? []);

    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.filter((title) => titleConfig[title].exclusive)).toEqual([]);
  });
});
