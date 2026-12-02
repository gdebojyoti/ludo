interface Props {
  /** Its width and height, in pixels. */
  size: number;
}

// The XP icon, a silver square lettered XP, from the design (docs/design/ludo-J-result-guest). Artwork, as the Coin is,
// so not from Lucide, and the same in every theme. Its edge, rim and lettering grow with it, from the design's 22px.
export default function XpIcon({ size }: Props) {
  return (
    <span
      role="img"
      aria-label="XP"
      className="box-border flex flex-none items-center justify-center"
      style={{
        width: size,
        height: size,
        border: `${size * 0.073}px solid #262b31`,
        boxShadow: `inset 0 0 0 ${size * 0.068}px #7d8894`,
        background: "#cbd3dc",
        color: "#2c323a",
        font: `800 ${size * 0.41}px / 1 Figtree, sans-serif`,
        letterSpacing: "0.02em",
      }}
    >
      XP
    </span>
  );
}
