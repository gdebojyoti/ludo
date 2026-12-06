import type { CSSProperties } from "react";
import { seatView } from "./seatView";
import TokenFinish from "./TokenFinish";

/** How a Seat's Tokens look to the viewer: the colour their screen gives the Seat, and its Player's Token finish. */
export interface TokenLook {
  colour: string;
  /** The colour of text on the Seat's colour, which its Token finish is drawn in, so it reads on every Seat's. */
  finishColour: string;
  /** The Token finish's id in the economy config; left out for none. */
  finish?: string;
}

/**
 * How the Tokens of the Seat this many Seats clockwise from the viewer's look to them, with this Token finish, or none:
 * 0 for their own, which they always see in their own Seat's colour (ADR-0006).
 */
export const tokenLook = (seatsFromViewer: number, finish: string | null | undefined): TokenLook => {
  const { colour, textColour } = seatView(seatsFromViewer);
  return { colour, finishColour: textColour, ...(finish && { finish }) };
};

interface Props {
  look: TokenLook;
  /** Any of ludo.css's Token classes beside `ludo-token`, and sizes outside the Board. */
  className?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean;
}

// A Token: its Seat's colour, fully opaque, with its Player's Token finish laid over it (ADR-0011), under its inner
// ring.
export default function Token({ look, className = "", style, ...props }: Props) {
  return (
    <span
      className={`ludo-token ${className}`}
      style={{ ...style, backgroundColor: look.colour, color: look.finishColour }}
      {...props}
    >
      {look.finish && <TokenFinish cosmeticId={look.finish} />}
    </span>
  );
}
