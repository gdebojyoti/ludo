interface Props {
  /** The Title's name, as the server sends it. */
  title: string;
  /** Its size and colour, which differ with where it's shown. */
  className?: string;
}

// A Player's Title (ADR-0019), in small bold spaced capitals, as the Profile shows it under the Player name.
export default function PlayerTitle({ title, className = "" }: Props) {
  return <span className={`font-bold tracking-[0.12em] uppercase ${className}`}>{title}</span>;
}
