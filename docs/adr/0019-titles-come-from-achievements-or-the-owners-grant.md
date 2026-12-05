# Titles come from Achievements or the owner's grant

An Account gets a Title in one of two ways only: by earning an Achievement that gives one, or by Ludo's owner giving it, such as "El Presidente". Anything that should give a Title by itself, such as topping the weekly Leaderboard or winning five Games in a row, is an Achievement with a Title, so the server has one way of awarding them and every earned Title says what earned it. Titles, Achievements and their rewards are Ludo's own, like Coins and XP: only the Account is shared with the other games on the site (ADR-0014).

## Achievements

- **Each is earned once,** and never repeats or is taken away. It gives XP, and can give Coins, a Cosmetic or a Title too. Its Coins and XP are recorded in the ledger as from that Achievement (ADR-0012): its Coins are outside the Coin cap, and its XP counts towards Levels but not the Leaderboard, which counts only Games against humans.
- **Topping the weekly Leaderboard is one,** earned the first time an Account finishes a week first, or tied first, with a Title. Topping it again earns nothing more. Every past week can be worked out from the ledger, so, like any other, it's granted when the Account next plays or connects after its week ends, even if the server slept through the reset.
- **Only Games that count earn them** (ADR-0018), so none is earned against only AI Players or in a Game won by forfeit too soon.
- **Streaks are kept for each Game mode** that has them turned on in the config, never across Game modes. Each win adds one, a loss or Leaving ends it, and a Game that doesn't count is skipped, except that Leaving it still ends the Streak (ADR-0018).
- **An Achievement is earned when its Game ends,** after the Game's result is kept, as its condition reads the kept Games, and the Player is told then. A Player who reaches 100 Captures on the first Turn of a Game earns that Achievement when the Game ends, not at the Capture: a restart loses every Game in play (ADR-0004), which then pays nothing, so it mustn't have promised anything.
- **Achievements are granted by reconciling, as Level rewards are (ADR-0017):** the server grants an Account every Achievement whose condition it meets and that it hasn't earned yet, for each Account in a Game once that Game's result is kept, and again when the Account connects. Granting one already earned does nothing. It's checked after the result is kept rather than with the payment of XP, as Level rewards are, because a Game's result is kept apart from its payment, so the payment may come first.
- **So nothing needs backfilling.** Every condition is worked out from what's kept: the Games that count and the ledger. An Account that already meets an Achievement when it's added, from Games played before it existed, is granted it the next time it plays or connects, and so is one whose grant failed, or whose Game's result couldn't be kept at first. It's dated the day it's granted, as Steam's are. An Achievement whose condition needs something not kept, such as three Captures in one Turn, needs that kept first, and can be met only by Games played after.

## Titles

- **A Title isn't a Cosmetic.** It can't be bought, so the negative-balance threshold never switches one off.
- **A Profile shows one Title, or none: the one its Player picks** in the Locker from those the Account holds, as they pick a Profile frame from those they own. Nothing is ever picked for them, so an Account shows no Title until its Player picks one, and a Title earned or given later never takes the place of their pick. A given Title that's taken back is taken off the Profile too.
- **Titles show on Profiles only,** the Player's own and the sheet others see, never on Player cards, where the Player name needs the room.
- **An earned Title is never taken back.** A given Title can be.
- **A given Title can be exclusive:** held by one Account at a time, and free to give to another once taken back. Others can be given to as many Accounts as the owner likes.
- **The owner gives and takes back Titles with a script** run against the database, which refuses a Title that isn't defined, one an Achievement gives, and an exclusive one already held. Who holds a Title is kept only in the database, never in the repo, which is public.
- **Achievements and Titles are defined in their own config in `@ludo/shared`,** beside the economy config, with their names, conditions' values and rewards. The database refers to each by an id, so an id is never renamed or used again: a Title or Achievement that's dropped is retired instead.

## Considered Options

- **A Title for every week's Leaderboard winner, or one held only until the next week's:** rejected, as Achievements are earned once. Things earned more than once, such as Destiny 2's triumphs and seals, would be a separate feature, and could be a third way to get a Title.
- **Awarding an Achievement at the moment its condition is met:** rejected, as totals are kept only when a Game ends, and a Game the server loses would have promised a reward that never came.
- **A backfill script, run whenever an Achievement is added:** rejected for reconciling, the way Level rewards are granted (ADR-0017), which catches up a missed grant too, with no script to remember to run.
- **Dating an Achievement granted late by the Game that met it:** rejected, for the day it was actually granted.
- **Titles defined in the database, so a new one needs no deploy:** rejected, as new Titles are rare, and a config is reviewed and type-checked, so a reward can't name a Title that doesn't exist.
- **An admin screen for giving Titles:** rejected for a script, as there are only a few to give.
- **Showing the newest Title held,** as Ludo did before Titles could be picked: rejected, as each new Title would replace the Player's own pick, and nothing is equipped for a Player but by them.

## Consequences

- #77's Title for last week's winner, each week, is replaced by this Achievement, and #81's list goes in its own config rather than the economy config.
- The ledger gets an Achievement as a source, with each Achievement paid once per Account.
