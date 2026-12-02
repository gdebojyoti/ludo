# Levels on a quadratic curve, with rewards granted by reconciling

An Account's Level comes from all the XP it has, on a quadratic curve: reaching Level L takes `base × (L − 1) + growth × (L − 1)²` XP in all, from Level 1 at no XP. `base` and `growth` are in the economy config, 100 and 5 to start, and are tuned there against what Games pay. So each Level takes `2 × growth` XP more than the one before: from Level L to the next takes `base + growth × (2L − 1)`, 105 XP from Level 1 and 595 from Level 50. The Level is worked out in whole numbers, so an Account with exactly a Level's XP is at that Level, and one with a point less is at the one before.

This replaces a flat 200 XP for every Level, and was switched before any Level gave a reward. On the new curve, every Account with less than 4,000 XP is at the same Level or higher.

Level rewards are Cosmetics only. The config's type for a Level's rewards can't hold Coins (ADR-0012), or anything but Cosmetics. A Cosmetic that can be earned is never sold, so an Account never owns a Level's reward as one bought with Coins, which a chargeback would switch off (ADR-0012). A Host perk gated by a Level (#80) isn't a reward: creating a Game with it checks the Host's Level then, so nothing is recorded.

Rewards are stored, and granted by reconciling:

- **Each Cosmetic an Account owns records how it came** (#74). One from a Level records which Level.
- **The server grants an Account every reward of every Level up to its own that it doesn't own yet**, in the same database transaction as each payment of XP, and again when the Account connects. Granting what's already owned does nothing.
- **So nothing needs backfilling.** An Account already past a Level when that Level gets a reward, in this change or a later edit to the config, is granted it the next time it plays or connects, and so is one whose grant failed.
- **What's granted stays.** If a change to the curve or the config lowers an Account's Level, or takes a reward away from a Level, the Account keeps what it was granted.

The snapshot of an ended Game doesn't report a Level-up or what it gave. It already says how much XP the Game paid and the Account's new total, and the web app has the same config, so it works out the Levels reached and their rewards itself. Telling the Player what they've received is its own problem, shared with achievements and Titles, and is left for later.

## Considered Options

- **A flat amount of XP for every Level:** what Ludo had. Every Level costs the same, so a high Level says no more about a Player than a low one.
- **An exponential curve:** each Level costs a set fraction more than the last, which soon needs more XP than anyone will earn, so a few dozen Levels is the most it can hold.
- **Working out at read time what an Account owns from its Level, with nothing stored:** nothing to grant or backfill, but a change to the curve or the config would take rewards away, and a reward couldn't record how it came, which chargebacks need (ADR-0012).
- **Reporting a Level-up, and what it gave, in the ended Game's snapshot:** exact about what the server granted, but repeats what the web app can work out, while telling the Player is left for later.

## Consequences

- Achievements and Titles can be granted the same way, but only from what Ludo has kept. Finished Games' results are stored, so an achievement like winning 10 Games can be granted to Accounts that won them before it existed. What happened during a Game isn't stored, so one like Capturing 3 Tokens in a Turn can't.
- The web app and the server deploy separately, so for a while after the config changes they can disagree about an Account's Level.
