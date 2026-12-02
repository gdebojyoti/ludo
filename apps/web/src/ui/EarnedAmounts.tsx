import type { Prize } from "@ludo/shared";
import Coin from "./Coin";
import { resultMessages } from "./messages";
import XpIcon from "./XpIcon";

interface Props {
  earned: Prize;
  /** On a light card, rather than on the page. */
  onCard?: boolean;
}

// The Coins and XP the viewer earned from a Game, or would have, large, on the Result screen. Coins only when there
// are some, as a Game against only AI Players and One Kill Win's other Players pay none, and the same for XP.
export default function EarnedAmounts({ earned: { coins, xp }, onCard = false }: Props) {
  if (coins === 0 && xp === 0) {
    return <p className="m-0 font-ludo-display text-2xl leading-tight">{resultMessages.nothingEarned}</p>;
  }
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-[22px] gap-y-1 font-ludo-display text-[28px] leading-tight">
      {coins > 0 && (
        <span className="inline-flex items-center gap-[5px]">
          <Coin size={26} />
          {resultMessages.coinsEarned(coins)}
          <span className="sr-only">{` ${resultMessages.coinsLabel}`}</span>
        </span>
      )}
      {xp > 0 && (
        <span className={`inline-flex items-center gap-[5px] ${onCard ? "" : "text-ludo-accent-light"}`}>
          <XpIcon size={22} />
          {resultMessages.xpEarned(xp)}
        </span>
      )}
    </p>
  );
}
