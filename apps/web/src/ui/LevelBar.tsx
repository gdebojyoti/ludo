import type { LevelProgress } from "@ludo/shared";
import { useEffect, useState } from "react";
import { resultMessages } from "./messages";
import XpIcon from "./XpIcon";

// The viewer's Level on the Result screen, and how far they are towards the next. The bar fills from empty to where it
// is, easing out, however many Levels the Game raised, unless the Player prefers less motion.
export default function LevelBar({ level, xpIntoLevel, xpForNextLevel }: LevelProgress) {
  const [filled, setFilled] = useState(false);

  // Two frames on, so the empty bar is drawn first, for it to slide from.
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setFilled(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="flex flex-col gap-[7px]">
      <div className="flex justify-between text-xs text-ludo-on-page-muted">
        <span>{resultMessages.level(level)}</span>
        <span className="inline-flex items-center gap-[3px]">
          {resultMessages.levelXp(xpIntoLevel, xpForNextLevel)}
          <XpIcon size={12} />
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded bg-ludo-on-page/14"
        role="img"
        aria-label={resultMessages.levelXpLabel(xpIntoLevel, xpForNextLevel, level)}
      >
        <div
          className="h-full rounded bg-ludo-accent-light transition-[width] duration-1000 ease-out
            motion-reduce:transition-none"
          style={{ width: `${filled ? (xpIntoLevel / xpForNextLevel) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}
