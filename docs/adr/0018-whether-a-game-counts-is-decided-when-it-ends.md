# Whether a Game counts is decided when it ends, and kept

Stats, the record against Rivals, Streaks and Achievements (ADR-0019) are all worked out from the Games an Account has finished, and they must agree on which Games those are. So when a Game ends and its result is kept, the server decides once whether it counts, and keeps that with the result. Everything that reads past Games reads that decision, and never works it out again from the config as it is now. So tuning a value later, such as the minimum number of Rounds, changes only the Games that end after it.

A Game counts unless one of these is true:

- **It was won by forfeit too soon:** every other Player Left before its Game mode's minimum number of Rounds. Such a Game also pays no one (ADR-0012).
- **It had only AI Players as opponents:** fewer than two Players joined it through the web app, as a Guest or an Account. Such a Game still pays half the XP towards Levels, and no Coins (ADR-0012), but counts for nothing else.

A Game that doesn't count leaves no mark, but for ending the Streaks of those who Left it: it's not in any stats or record against a Rival, it adds to no Streak, and it earns no Achievement. A Game is judged once, at its end, the same way for everyone in it. If A Leaves early but B and C play on to the end, the Game counts, and A's Leave counts against A. If B Leaves too, before the minimum, C wins by forfeit too soon, and nothing about that Game counts for any of the three, except that A's and B's Streaks have ended. C's is as it was.

**Leaving ends a Streak there and then**, whatever becomes of the Game: whether it goes on without the Player, counts, ends too soon to, or is lost to a restart. So each Leave is kept as it happens, with its time, rather than read from the Game's result, which isn't kept until the Game ends. Only Leaving a Game against only AI Players ends no Streak, as winning one adds to none.

The minimum applies only to a Game won by forfeit. A Game won by play counts however short it is, such as a One Kill Win won by a Capture on its third Turn. The minimum is counted in Rounds, not Turns, and set for each Game mode beside what it pays: a Game mode with short Games needs a lower one, and 10 Turns are 5 each for 2 Players but 2 or 3 each for 4. The Rounds are the winner's own Turns, as each Player still in has one Turn a Round, and the winner of a forfeit is the one who stayed. A Round can't be counted from the order of play, as the Player who went first may be one who Left.

This follows the rule the ledger already keeps (ADR-0012): what happened, and what was decided about it, is kept once and never changed, and every total is worked out from it. The Coin balance is the sum of the ledger's rows, and Captures, Games won and Streaks are worked out from the Games that count, so a total can never fall out of step with the Games it comes from.

## Considered Options

- **Working out whether a Game counts each time it's read, from the config:** rejected, as changing the minimum would quietly change every Player's past stats, Streaks and Rival records.
- **Keeping running totals, such as Captures or the current Streak, on each Account:** rejected. A total kept beside its facts can drift from them, such as a Game counted twice or missed when a save failed, and would need its own repair. If working totals out ever gets slow, a summary can be kept then, rebuilt from the facts.
- **The minimum in Turns, for every Game mode:** rejected, as it means less the more Players there are, and a Game mode with short Games would lose many genuine forfeits.
- **A minimum for every Game, not only forfeits:** rejected, as a quick win by play is a real win.
- **No minimum:** rejected, as the quickest way to earn Coins, XP, a place on the Leaderboard and Achievements would be to start a Game and have the other side Leave, which one person can do alone with two browsers.
- **Leaving ending a Streak only when the Game does, if it counts:** what Ludo first had. A Player could Leave a Game that went on without them, and win their Streak's last Game before it ended, or have it end a Streak they'd started since.
- **Only the first to Leave losing their Streak:** kinder to a Player whose opponent spoiled the Game, but harder to explain, and Ludo is mostly played with friends.

## Consequences

- Games kept before this decision are each given their decision once, by the migration that adds it. Their Rounds weren't recorded, so they're judged by the rule they were paid by, their total Turns against the minimum in Turns.
- Stats and the record against Rivals leave out the Games that don't count, including those already kept, so some Profiles' numbers go down when this is built.
- A Player who Leaves because an opponent has gone Away for good loses their Streak, as a Turn has no time limit.
- Leaves weren't kept before this, so a Game Left before then ends a Streak as it ends, if it counts.
- A rule worked out from the facts, rather than a value decided per Game, still applies to the past when it changes. If a Streak rule changes, a Streak in progress is worked out again under the new rule, but an Achievement already earned is kept and never changes.
