import { House, Swords, Trophy, type LucideIcon } from "lucide-react";
import type { profileMessages } from "./messages";

// PLACEHOLDER: the parts of a signed-in Player's Profile that don't exist yet, made up, to see how they look: their
// Supporter badge, Profile frame, Achievements and Locker. Their Player name, Title, Level, XP, stats, Rivals and
// record are real, and not here. Each part goes once it exists.

/**
 * Whether a signed-in Player's Profile shows the made-up parts below. Set by hand: false leaves them out, as Players
 * should see it until they're real.
 */
export const showPlaceholderProfile = false;

/**
 * One of the placeholder Achievements, named in `profileMessages.placeholderAchievements` until #65 settles the list:
 * an earned one with its icon, or one still locked.
 */
export type Achievement = { id: keyof typeof profileMessages.placeholderAchievements } & (
  | { earned: true; icon: LucideIcon }
  | { earned: false }
);

/** The made-up parts that both the Profile and a Player's sheet show of a signed-in Player. */
export interface PlaceholderProfile {
  supporter: boolean;
  /** The first few Achievements, earned or not. */
  achievements: Achievement[];
  achievementsEarned: number;
  achievementsTotal: number;
}

const achievements: Achievement[] = [
  { id: "firstWin", earned: true, icon: Trophy },
  { id: "allFourHome", earned: true, icon: House },
  { id: "tenCaptures", earned: true, icon: Swords },
  { id: "threeInARow", earned: false },
];

/** Another signed-in Player's made-up parts, as their sheet shows them. */
export const placeholderOtherProfile: PlaceholderProfile = {
  supporter: true,
  achievements,
  achievementsEarned: 9,
  achievementsTotal: 30,
};

/** The viewer's own made-up parts, as the Profile and their own sheet show them, with what's in their Locker. */
export const placeholderProfile = {
  supporter: true,
  achievements,
  achievementsEarned: 7,
  achievementsTotal: 30,
  cosmetics: 12,
} satisfies PlaceholderProfile & Record<string, unknown>;
