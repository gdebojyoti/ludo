import yellowFrame from "../cosmetics/avatar frames/backgrounds.gallery/mls_yellowframe.png";
import neonFrame from "../cosmetics/avatar frames/backgrounds.gallery/neon_sakura_hime.png";
import neonBreakoutFrame from "../cosmetics/avatar frames/backgrounds.gallery/neon_breakout.png";

interface Props {
  /** The Profile frame's id in the economy config; nothing is drawn for one with no art, such as one dropped since. */
  cosmeticId: string;
}

// PLACEHOLDER: the art of the placeholder Profile frames in the economy config, test frames (#113) until the Cosmetics
// research settles the catalogue (#63).
const images: Record<string, string> = {
  placeholderYellowFrame: yellowFrame,
  placeholderNeonFrame: neonFrame,
  placeholderNeonBreakoutFrame: neonBreakoutFrame,
};

/** The art of the Profile frame with this id, or undefined for none, or one with no art, such as one dropped since. */
const imageOf = (cosmeticId: string | null | undefined) => {
  return cosmeticId && Object.hasOwn(images, cosmeticId) ? images[cosmeticId] : undefined;
};

/**
 * Classes for an avatar in this Profile frame, added to its own: square, with no border, nine tenths of the box it shares
 * with the frame, so the frame covers its edges. None for no frame, or one with no art, so the avatar stays round.
 */
export const framedAvatarLook = (cosmeticId: string | null | undefined) => {
  return imageOf(cosmeticId) ? "size-[90%]! rounded-none! border-none!" : "";
};

// A Profile frame, laid over the edge of the avatar it frames, filling the box they share. Decorative.
export default function ProfileFrame({ cosmeticId }: Props) {
  const image = imageOf(cosmeticId);
  return image && <img src={image} alt="" className="pointer-events-none absolute inset-0 size-full" />;
}
