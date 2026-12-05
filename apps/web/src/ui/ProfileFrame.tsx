import type { ReactNode } from "react";

interface Props {
  /** The Profile frame's id in the economy config; nothing is drawn for one with no art, such as one dropped since. */
  cosmeticId: string;
}

// PLACEHOLDER: the art of the placeholder Profile frames in the economy config, rings like the Locker's design's
// (docs/design/ludo-P4-AG1-customise), until the Cosmetics research settles the catalogue (#63). Vines was named before
// it had any art, so it's drawn as the design's double ring. Each is drawn on a 48px grid, around an avatar about four
// fifths of its width.
const rings: Record<string, ReactNode> = {
  placeholderVines: (
    <>
      <circle cx="24" cy="24" r="22.6" fill="none" stroke="#8e97a3" strokeWidth="1.4" />
      <circle cx="24" cy="24" r="20" fill="none" stroke="#8e97a3" strokeWidth="1.4" />
    </>
  ),
  placeholderDots: (
    <circle
      cx="24"
      cy="24"
      r="22"
      fill="none"
      stroke="#8e97a3"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeDasharray="0.01 5.76"
    />
  ),
  placeholderLaurels: (
    <>
      <circle cx="24" cy="24" r="22.4" fill="none" stroke="#c9952e" strokeWidth="2.2" />
      <circle cx="24" cy="24" r="19.8" fill="none" stroke="#e8b54a" strokeWidth="0.9" />
    </>
  ),
};

// A Profile frame, laid over the edge of the avatar it frames, filling the box they share. Decorative.
export default function ProfileFrame({ cosmeticId }: Props) {
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 48 48" aria-hidden>
      {rings[cosmeticId]}
    </svg>
  );
}
