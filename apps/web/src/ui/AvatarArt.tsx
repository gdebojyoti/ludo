import { useId, type ReactNode } from "react";

interface Props {
  /** The Avatar's id in the economy config, one with art (see `hasAvatarArt`). */
  cosmeticId: string;
  className?: string;
}

// PLACEHOLDER: the art of the placeholder Avatars in the economy config, from the Locker's design
// (docs/design/ludo-P4-AG1-customise), until the Cosmetics research settles the catalogue (#63). Owl and Fox were named
// before they had any art, so they're drawn as a moon and a leaf. Each is drawn on a 24px grid, given the id of a mask
// it can use.
const shapes: Record<string, (maskId: string) => ReactNode> = {
  placeholderOwl: () => <path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.4 6.4 0 0 0 10.1 10.1Z" fill="currentColor" />,
  // The leaf's vein is cut out of it, so the avatar's colour shows through.
  placeholderFox: (maskId) => (
    <>
      <mask id={maskId}>
        <path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14Z" fill="white" />
        <path d="M6 18 14 10" stroke="black" strokeWidth="1.6" strokeLinecap="round" />
      </mask>
      <rect width="24" height="24" fill="currentColor" mask={`url(#${maskId})`} />
    </>
  ),
  placeholderSun: () => (
    <>
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <path
        d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  placeholderStar: () => (
    <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor" />
  ),
  placeholderCrown: () => <path d="M3.5 8l4.5 4 4-6 4 6 4.5-4-2 10h-13z" fill="currentColor" />,
};

/** Whether the Avatar has art to draw: one with none, such as one dropped since, shows the Player's initial. */
export const hasAvatarArt = (cosmeticId: string) => Object.hasOwn(shapes, cosmeticId);

// An Avatar's art, in the colour of the text on the avatar, as the initial it replaces is. Decorative: the Player name
// is always shown beside it.
export default function AvatarArt({ cosmeticId, className = "size-1/2" }: Props) {
  const maskId = useId();
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      {shapes[cosmeticId]?.(maskId)}
    </svg>
  );
}
