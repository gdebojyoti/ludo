# One coin, earned against humans, with a daily cap

Ludo has no ads, so it's paid for by cosmetics, host perks and the supporter pack, all bought with one currency: coins. Coins are bought with money or earned by playing, so everything in the store can be earned, and buying only gets it sooner. Nothing in the store is left to chance. Coins and XP are Ludo's own, not shared with the other games on the site, even though the account is (ADR-0014).

Only an account earns, never a guest. A finished game pays each account in it by its standing: the winner the most and the last the least, if anything, with players who tie each paid for the higher place they share. In One Kill Win only the winner is paid. A player who leaves earns nothing, and a game that ends by forfeit before a minimum number of rounds, set for each game mode, pays no one (ADR-0017). A guest can claim the game they just finished by creating an account from its result screen, but not by signing in to an account they already have, and not once they leave that screen.

An account gets a sign-up bonus of coins and XP, once, the first time it comes to Ludo, whether it was created here or in another game. Each game on the site pays its own. A claim doesn't pay the game's own coins and XP: it makes the sign-up bonus bigger, by an extra set above what any one game pays, so a claim always gives more than the game would have, and nothing about the game is kept or worked out again once the guest signs up. The web app says the account was created from the result screen of a game the player didn't leave, and the server takes its word: the most a lie gains is the extra, once per account, and coins can't move between accounts. The claimed game doesn't count towards the account's stats, rivals or leaderboard.

What keeps this from being farmed:

- **Coins only from games against humans.** A game pays coins only if at least one other player joined through the web app, guest or account. With only AI players as opponents, it pays no coins and half the XP. The server can tell how a player joined, but not whether a human is behind it, so a script driving the web app's events counts as human; the cap is what limits that.
- **A daily cap on earned coins**, reset at 00:00 IST. Coins bought that day don't count towards it, and don't change it, and nor does the sign-up bonus.
- **No coins from levels.** XP has no cap and can be earned against AI players, so levels give cosmetics and unlocks, never coins. Achievements are earned once each, so any coins they give are outside the cap.
- **The leaderboard counts XP from games against humans only**, reset weekly at Wednesday 00:00 IST. XP from games against AI players still counts towards levels, and so towards what levels unlock.

Every amount, price, threshold and cap is in one config in `@ludo/shared`, so the server, which awards and charges coins, and the web app, which shows them, never disagree, and each can be tuned in one place.

## Considered Options

- **Two currencies, one bought and one earned:** lets some items be bought only with money, but is harder for players to follow, and we want everything earnable.
- **Coins against AI players, limited by the cap:** simpler, but would make the cheapest way to earn a game with no other person in it.
- **A claim paying the claimed game's own coins and XP:** exact, but the server has to work the guest's earnings out again when they sign up, and apply the cap to them, for a few coins. A bigger sign-up bonus always gives more, with less to get right.
- **Coins and XP shared across the site's games, as the account is:** decided against before any money was in it. Each game keeps its own coins, XP and sign-up bonus, and only the account is shared.

## Consequences

- Each coin and each point of XP is recorded with where it came from (the game, and whether it was against humans, a purchase, an achievement), so the leaderboard, refunds and support can all be worked out from the record.
- A finished game records how each of its players joined, which the stored game doesn't today.
- A chargeback after coins are spent can leave a balance below zero. While it's below a set threshold, such as -100, everything bought with coins is switched off at once, by one check of the balance rather than a flag on each thing: a cosmetic isn't drawn on any player's screen, and a host perk can't be used. What came from levels, achievements or the supporter pack stays on. What the player has equipped stays equipped, so it all comes back as soon as the balance is above the threshold again.
- A chargeback of the supporter pack itself is the one exception: it ends the player's supporter status and takes away the pack's badge and frame for good, whatever the balance, and its coins come off the balance like any other.
