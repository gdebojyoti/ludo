import yellowFrame from "../cosmetics/avatar frames/backgrounds.gallery/mls_yellowframe.png";
import christmasFrame from "../cosmetics/avatar frames/backgrounds.gallery/wot_christmas.png";
import neonFrame from "../cosmetics/avatar frames/backgrounds.gallery/neon_sakura_hime.png";
import neonBreakoutFrame from "../cosmetics/avatar frames/backgrounds.gallery/neon_breakout.png";

interface Props {
  /** The Profile frame's id in the economy config; nothing is drawn for one with no art, such as one dropped since. */
  cosmeticId: string;
}

/** A Profile frame's art, and how much bigger or smaller to draw it than its box, for art whose hole doesn't fit the
 * avatar: 1.1 is a tenth bigger, from its centre. 1 when left out. */
interface FrameArt {
  image: string;
  scale?: number;
}

// PLACEHOLDER: the art of the placeholder Profile frames in the economy config, test frames (#113) until the Cosmetics
// research settles the catalogue (#63). Art drawn to one template, with the same hole, would need no scale.
const frames: Record<string, FrameArt> = {
  placeholderYellowFrame: { image: yellowFrame },
  placeholderWotChristmasFrame: { image: christmasFrame, scale: 1.1 },
  placeholderNeonFrame: { image: neonFrame, scale: 1.1 },
  placeholderNeonBreakoutFrame: { image: neonBreakoutFrame },
};

/** The art of the Profile frame with this id, or undefined for none, or one with no art, such as one dropped since. */
const artOf = (cosmeticId: string | null | undefined) => {
  return cosmeticId && Object.hasOwn(frames, cosmeticId) ? frames[cosmeticId] : undefined;
};

/** Whether the Profile frame with this id is drawn: false for none, or one with no art, such as one dropped since. */
export const hasFrameArt = (cosmeticId: string | null | undefined) => artOf(cosmeticId) !== undefined;

// A Profile frame, filling the box it's laid in, at its scale: FramedAvatar.tsx lays it over an avatar's edges.
// Decorative.
export default function ProfileFrame({ cosmeticId }: Props) {
  const art = artOf(cosmeticId);
  return art && (
    <img
      src={art.image}
      alt=""
      className="pointer-events-none absolute inset-0 size-full"
      style={art.scale === undefined ? undefined : { scale: art.scale }}
    />
  );
}
