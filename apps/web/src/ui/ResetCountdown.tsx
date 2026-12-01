import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { economyConfig, weekEndsAt } from "@ludo/shared";
import { leaderboardMessages } from "./messages";

// How often it's worked out again: often enough for the minutes to count down on time.
const tick = 15_000;

// How long until the Leaderboard resets, at the economy config's weekly reset, on the right of the list's heading, in
// its colour.
export default function ResetCountdown() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), tick);
    return () => clearInterval(timer);
  }, []);

  const untilReset = weekEndsAt(now, economyConfig.weeklyReset).getTime() - now.getTime();
  return (
    <p className="m-0 flex items-center gap-1 text-xs text-ludo-on-page-muted">
      <Timer size={14} aria-hidden />
      {leaderboardMessages.resetsIn(untilReset)}
    </p>
  );
}
