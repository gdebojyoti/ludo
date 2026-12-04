// Cosmetics: what the config says of each one, and the Slots they're equipped in. The catalogue is in the economy config,
// as each has its price there (ADR-0012). A Title isn't a Cosmetic (ADR-0019).

/** The Slots an Account equips a Cosmetic in, one at a time. */
export const slots = ["tokenFinish", "avatar", "profileFrame", "theme"] as const;

export type Slot = (typeof slots)[number];

/** A Cosmetic, as the config defines it. */
export interface CosmeticConfig {
  /** What every Player is shown, as it's written. */
  name: string;
  /** Where it's equipped. */
  slot: Slot;
  /** What it costs, in Coins; null for one that can only be earned, which is never sold (ADR-0017). */
  price: number | null;
}

/** The Cosmetic an Account has equipped in each Slot, by its id. A Slot left at its default is left out. */
export type EquippedCosmetics = Partial<Record<Slot, string>>;

/** The equipped Cosmetics every Player sees: all but a Theme, which only ever changes its own Player's screen. */
export type ShownCosmetics = Omit<EquippedCosmetics, "theme">;

/** Whether the value is one of the Slots. */
export const isSlot = (value: unknown): value is Slot => slots.some((slot) => slot === value);
