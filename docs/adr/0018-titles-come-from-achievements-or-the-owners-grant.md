# Titles come from Achievements or the owner's grant

An Account gets a Title in one of two ways only: by earning an Achievement that gives one, or by Ludo's owner giving it, such as "El Presidente". Anything that should give a Title by itself, such as topping the weekly Leaderboard or winning five Games in a row, is an Achievement with a Title, so the server has one way of awarding them and every earned Title says what earned it. Titles, Achievements and their rewards are Ludo's own, like Coins and XP: only the Account is shared with the other games on the site (ADR-0014).

## Achievements

- **Each is earned once,** and never repeats or is taken away. It gives XP, and can give Coins, a Cosmetic or a Title too. Its Coins and XP are recorded in the ledger as from that Achievement (ADR-0012): its Coins are outside the Coin cap, and its XP counts towards Levels but not the Leaderboard, which counts only Games against humans.
- **Topping the weekly Leaderboard is one,** earned the first time an Account finishes a week first, or tied first, with a Title. Topping it again earns nothing more. As the server can sleep through the weekly reset, it closes every week that has ended since the last one it closed when it next runs, so no week is missed.
- **Only Games that count earn them** (ADR-0017), so none is earned against only AI Players or in a Game won by forfeit too soon.
- **Streaks are kept for each Game mode** that has them turned on in the config, never across Game modes. Each win adds one, a loss or Leaving ends it, and a Game that doesn't count is skipped.
- **An Achievement is earned when its Game ends,** after the Game's result is kept, as its condition reads the kept Games, and the Player is told then. A Player who reaches 100 Captures on the first Turn of a Game earns that Achievement when the Game ends, not at the Capture: a restart loses every Game in play (ADR-0004), which then pays nothing, so it mustn't have promised anything.
- **Every condition is worked out from what's kept:** the Games that count and the ledger. So when an Achievement is added, a backfill awards it to every Account that already meets it, from Games played before it existed. Running the backfill again awards nothing twice, so it's also how one missed when a result couldn't be kept is caught up. A backfilled Achievement is dated the day the backfill ran, as Steam's are. An Achievement whose condition needs something not kept, such as three Captures in one Turn, needs that kept first, and can be met only by Games played after.

## Titles

- **A Title isn't a Cosmetic.** It can't be bought, so the negative-balance threshold never switches one off.
- **A Profile shows one Title,** the newest the Account holds, until Accounts can pick theirs, as they'll pick a Profile frame from those they own.
- **An earned Title is never taken back.** A given Title can be.
- **A given Title can be exclusive:** held by one Account at a time, and free to give to another once taken back. Others can be given to as many Accounts as the owner likes.
- **The owner gives and takes back Titles with a script** run against the database, which refuses a Title that isn't defined, one an Achievement gives, and an exclusive one already held. Who holds a Title is kept only in the database, never in the repo, which is public.
- **Achievements and Titles are defined in their own config in `@ludo/shared`,** beside the economy config, with their names, conditions' values and rewards. The database refers to each by an id, so an id is never renamed or used again: a Title or Achievement that's dropped is retired instead.

## Considered Options

- **A Title for every week's Leaderboard winner, or one held only until the next week's:** rejected, as Achievements are earned once. Things earned more than once, such as Destiny 2's triumphs and seals, would be a separate feature, and could be a third way to get a Title.
- **Awarding an Achievement at the moment its condition is met:** rejected, as totals are kept only when a Game ends, and a Game the server loses would have promised a reward that never came.
- **Dating a backfilled Achievement by the Game that met it:** rejected, for the day it was actually awarded.
- **Titles defined in the database, so a new one needs no deploy:** rejected, as new Titles are rare, and a config is reviewed and type-checked, so a reward can't name a Title that doesn't exist.
- **An admin screen for giving Titles:** rejected for a script, as there are only a few to give.

## Consequences

- #77's Title for last week's winner, each week, is replaced by this Achievement, and #81's list goes in its own config rather than the economy config.
- The ledger gets an Achievement as a source, with each Achievement paid once per Account.
