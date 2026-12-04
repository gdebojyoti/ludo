// The Titles Ludo has (ADR-0019), by the id the database keeps for each Account that holds one. An id is never renamed
// or used again, as the database would still have it: a Title that's dropped is retired instead.
import type { TitleConfig } from "../titles.js";

export const titleConfig = {
  // Given by Ludo's owner, with `npm run give-title -w @ludo/server`.
  elPresidente: { name: "El Presidente", exclusive: true },
  firstLady: { name: "First Lady", exclusive: true },
  // From the Achievements that name them, in `achievements.ts`.
  ludoLegend: { name: "Ludo Legend", exclusive: false },
  oldHand: { name: "Old Hand", exclusive: false },
  theHunter: { name: "The Hunter", exclusive: false },
  unstoppable: { name: "Unstoppable", exclusive: false },
  nemesis: { name: "Nemesis", exclusive: false },
  weeklyChampion: { name: "Weekly Champion", exclusive: false },
} as const satisfies Record<string, TitleConfig>;
