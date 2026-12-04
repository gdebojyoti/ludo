// Checks the Titles Ludo has, so a change to the config can't give one a name nobody can read.
import { describe, expect, it } from "vitest";

import { titleConfig } from "./titles.js";

describe("the Titles config", () => {
  it.each(Object.entries(titleConfig))("names %s with something to show, with no spaces around it", (_, { name }) => {
    expect(name.trim()).toBe(name);
    expect(name).not.toBe("");
  });
});
