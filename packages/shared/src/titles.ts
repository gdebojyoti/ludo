// Titles (ADR-0019): what the config says of each one, and how to tell its ids. The Titles Ludo has are in
// `config/titles.ts`.
import { titleConfig } from "./config/titles.js";

/** A Title, as the config defines it. */
export interface TitleConfig {
  /** What every Player is shown, as it's written, on Profiles and Player cards. */
  name: string;
  /** Whether only one Account can hold it at a time. */
  exclusive: boolean;
}

/** The id of one of Ludo's Titles, which the database keeps for each Account that holds it. */
export type TitleId = keyof typeof titleConfig;

/** Whether this is the id of one of Ludo's Titles. */
export const isTitleId = (value: string): value is TitleId => Object.hasOwn(titleConfig, value);
