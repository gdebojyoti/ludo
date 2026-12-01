import Coin from "./Coin";
import { profileMessages } from "./messages";

interface Props {
  /** The Account's Coin balance; nothing is shown until the server has sent it, or if it couldn't read it. */
  coins: number | undefined;
}

// The Player's Coins, beside the Profile's title.
export default function CoinBalance({ coins }: Props) {
  if (coins === undefined) return null;
  return (
    <span
      className="inline-flex h-9 items-center gap-2 rounded-full bg-ludo-on-page/8 pr-3.5 pl-[9px] text-[15px] font-bold
        shadow-[inset_0_0_0_1px_var(--color-ludo-row-line)]"
    >
      <Coin />
      <span aria-hidden>{coins.toLocaleString("en")}</span>
      <span className="sr-only">{profileMessages.coins(coins)}</span>
    </span>
  );
}
