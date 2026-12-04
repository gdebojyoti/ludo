// The Titles Ludo has (ADR-0019), by the id the database keeps for each Account that holds one. An id is never renamed
// or used again, as the database would still have it: a Title that's dropped is retired instead. Each of these is given
// by Ludo's owner, with `npm run give-title -w @ludo/server`. The Titles Achievements give come with them (#81).
import type { TitleConfig } from "../titles.js";

export const titleConfig = {
  elPresidente: { name: "El Presidente", exclusive: true },
  firstLady: { name: "First Lady", exclusive: true },
} as const satisfies Record<string, TitleConfig>;
