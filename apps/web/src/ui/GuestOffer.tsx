import type { Prize } from "@ludo/shared";
import EarnedAmounts from "./EarnedAmounts";
import { resultMessages } from "./messages";
import SignIn from "./SignIn";

interface Props {
  /** The Guest's Standing. */
  standing: number;
  /** What an Account would have earned in the Guest's place. */
  payout: Prize;
}

// For a Guest, on the Result screen of a Game that would have paid an Account in their place: what they'd have
// earned, and the offer to create an Account to claim it (ADR-0012).
export default function GuestOffer({ standing, payout }: Props) {
  return (
    <section className="flex flex-col gap-3 rounded-[18px] bg-ludo-card px-[18px] py-4 text-ludo-ink">
      <div className="flex items-baseline justify-between text-xs text-ludo-ink-muted">
        <h2 className="m-0 text-xs font-bold tracking-[0.12em] uppercase">{resultMessages.youWouldHaveEarned}</h2>
        <span>{resultMessages.place(standing)}</span>
      </div>
      <EarnedAmounts earned={payout} onCard />
      <p className="m-0 text-sm leading-[1.45] text-ludo-ink-muted">{resultMessages.claim}</p>
      <SignIn onCard pitch={resultMessages.claimFinePrint} claimGame />
    </section>
  );
}
