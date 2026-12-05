import {
  achievementConfig,
  economyConfig,
  isTitleId,
  titleConfig,
  type AchievementConfig,
  type LockerSnapshot,
} from "@ludo/shared";

// What the Locker (#86) shows: the Profile's "Customise your look", with a row for each part of the Player's look they
// can change, and a sheet for each row, listing what they have, and the first few of what they could get.

/** The parts of a Player's look they can change: their Title (ADR-0019), and the Cosmetics in two Slots. */
export const lockerParts = ["title", "avatar", "profileFrame"] as const;

export type LockerPart = (typeof lockerParts)[number];

/** How many of what the Player doesn't have yet each part's sheet lists. None for Profile frames, for now. */
const moreToGetCount: Record<LockerPart, number> = { title: 3, avatar: 3, profileFrame: 0 };

/** Where something the Player has came from, said under its name. */
export type Origin =
  | { type: "default" }
  | { type: "bought" }
  | { type: "level"; level: number }
  | { type: "achievement" }
  | { type: "given" };

/** What gets something the Player doesn't have yet, said under its name. */
export type Unlock =
  | { type: "price"; price: number }
  | { type: "level"; level: number }
  | { type: "achievement"; achievement: AchievementConfig };

/** Something the Player has: by its id in its config, or null for the part's default, which they always have. */
export interface OwnedItem {
  id: string | null;
  origin: Origin;
}

/** Something the Player doesn't have yet, by its id in its config. */
export interface ItemToGet {
  id: string;
  unlock: Unlock;
}

/** The name of a Title or Cosmetic by its id, as its config gives it; undefined for one dropped since. */
export const nameOf = (part: LockerPart, id: string): string | undefined => {
  if (part === "title") return isTitleId(id) ? titleConfig[id].name : undefined;
  return Object.hasOwn(economyConfig.cosmetics, id) ? economyConfig.cosmetics[id]?.name : undefined;
};

/** What the Player wears for the part: its id, or null for the default. */
export const wornIn = (part: LockerPart, locker: LockerSnapshot): string | null => {
  return part === "title" ? locker.shownTitle : locker.equipped[part] ?? null;
};

/** The Locker as it is once the Player wears this for the part, as the server keeps it. */
export const wearing = (part: LockerPart, id: string | null, locker: LockerSnapshot): LockerSnapshot => {
  if (part === "title") return { ...locker, shownTitle: id !== null && isTitleId(id) ? id : null };
  const { [part]: _, ...others } = locker.equipped;
  return { ...locker, equipped: id === null ? others : { ...others, [part]: id } };
};

/** What the Player has for the part: its default first, then the rest, the first they got first. */
export const ownedIn = (part: LockerPart, locker: LockerSnapshot): OwnedItem[] => {
  const owned = part === "title"
    ? locker.titles.map(({ titleId, achievementId }): OwnedItem => ({
      id: titleId,
      origin: { type: achievementId === null ? "given" : "achievement" },
    }))
    : locker.owned[part].map(({ cosmeticId, level }): OwnedItem => ({
      id: cosmeticId,
      origin: level === null ? { type: "bought" } : { type: "level", level },
    }));
  return [{ id: null, origin: { type: "default" } }, ...owned];
};

/** The Level whose reward the Cosmetic is, if it's one. */
const levelGiving = (cosmeticId: string): number | undefined => {
  const level = Object.entries(economyConfig.levelRewards).find(([, rewards]) => rewards.includes(cosmeticId))?.[0];
  return level === undefined ? undefined : Number(level);
};

/**
 * The first few of what the Player doesn't have yet for the part, in their config's order: Titles an Achievement gives,
 * never one only Ludo's owner gives, and Cosmetics for sale, or a Level's reward.
 */
export const toGetIn = (part: LockerPart, locker: LockerSnapshot): ItemToGet[] => {
  const toGet = part === "title"
    ? Object.values(achievementConfig).flatMap((achievement: AchievementConfig): ItemToGet[] => {
      const { title } = achievement;
      if (title === undefined || locker.titles.some(({ titleId }) => titleId === title)) return [];
      return [{ id: title, unlock: { type: "achievement", achievement } }];
    })
    : Object.entries(economyConfig.cosmetics).flatMap(([cosmeticId, { slot, price }]): ItemToGet[] => {
      if (slot !== part || locker.owned[part].some((owned) => owned.cosmeticId === cosmeticId)) return [];
      if (price !== null) return [{ id: cosmeticId, unlock: { type: "price", price } }];
      const level = levelGiving(cosmeticId);
      return level === undefined ? [] : [{ id: cosmeticId, unlock: { type: "level", level } }];
    });
  return toGet.slice(0, moreToGetCount[part]);
};
