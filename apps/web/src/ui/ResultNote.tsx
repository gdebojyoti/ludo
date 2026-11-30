import { BadgeInfo } from "lucide-react";

// Why the viewer earned what they did, on the Result screen, when it's less than their Standing pays against people:
// the Coin cap held some back, every opponent was an AI Player, the Game ended too early, or One Kill Win paid only its
// winner Coins.
export default function ResultNote({ note }: { note: string }) {
  return (
    <p
      className="m-0 flex items-start gap-2.5 rounded-xl border border-dashed border-ludo-on-page/28 bg-ludo-on-page/6
        px-3 py-2.5 text-[13px] leading-[1.45] text-ludo-on-page-muted"
    >
      <BadgeInfo className="mt-px size-[18px] flex-none text-ludo-accent-light" aria-hidden />
      <span>{note}</span>
    </p>
  );
}
