import type { ReactNode } from "react";

interface Props {
  /** The Token finish's id in the economy config; nothing is drawn for one with no art, such as one dropped since. */
  cosmeticId: string;
}

// PLACEHOLDER: the art of the placeholder Token finishes in the economy config, after the Dots finish in the Locker's
// design (docs/design/ludo-P4-AG1-customise), until the Cosmetics research settles the catalogue (#63). Each is drawn
// on a 24px grid, the whole of the Token inside its border, in a colour that reads on the Seat's (ADR-0011), and kept
// bold, so it still shows on the smallest Tokens, in a stack or at Home.
const patterns: Record<string, ReactNode> = {
  placeholderGlitter: (
    <g fill="currentColor" opacity="0.85">
      <path d="M8 3.2 9 6.6l3.4 1-3.4 1L8 12l-1-3.4-3.4-1 3.4-1z" />
      <path d="M17 11.5l.8 2.6 2.6.8-2.6.8-.8 2.6-.8-2.6-2.6-.8 2.6-.8z" />
      <circle cx="16.5" cy="5.5" r="1.7" />
      <circle cx="6.5" cy="17" r="1.9" />
      <circle cx="12.5" cy="19.5" r="1.3" />
      <circle cx="20.5" cy="8.5" r="1.1" />
    </g>
  ),
  placeholderStripes: (
    <g fill="currentColor" opacity="0.5" transform="rotate(-45 12 12)">
      <rect x="-4" y="2" width="32" height="3.6" />
      <rect x="-4" y="10.2" width="32" height="3.6" />
      <rect x="-4" y="18.4" width="32" height="3.6" />
    </g>
  ),
};

/** Whether the Token finish is drawn: false for one with no art, such as one dropped since, leaving Tokens plain. */
export const hasFinishArt = (cosmeticId: string) => Object.hasOwn(patterns, cosmeticId);

// A Token finish, laid over the Token's Seat colour, under its inner ring, in the colour of the text on the Seat's
// colour, as the Token (Token.tsx) sets it. Decorative.
export default function TokenFinish({ cosmeticId }: Props) {
  return hasFinishArt(cosmeticId) && (
    <svg className="ludo-token-finish" viewBox="0 0 24 24" aria-hidden>{patterns[cosmeticId]}</svg>
  );
}
