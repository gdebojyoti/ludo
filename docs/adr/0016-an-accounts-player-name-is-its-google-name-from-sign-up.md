# An Account's Player name is its Google name from sign-up

A signed-in Player's Player name is their Account's Google name, as `accounts` copied it from Google when the Account was created (ADR-0014). It's the only name an Account has: Games, Profiles, Rivals and the weekly Leaderboard all show it, and the Account can't change it, swap it for a generated name or hide it. Names picked at random, and picked again on request, are for Guests only. So Ludo keeps no names of its own for Accounts, and needs no prices for changing one and no way to keep typed names acceptable (#64).

- **Real names are public.** A Google name is usually a real name, and anyone who opens the Leaderboard or a Profile can read it, Guests included. This is accepted. Whether children may sign in is for #68 to decide.
- **A later change to the Google name isn't picked up.** Ludo reads the name from `accounts`, never from Google, and `accounts` copies it only when the Account is created, as Better Auth's `overrideUserInfoOnSignIn` is left off. Turning it on would change the name in every TableHop game, and only at the Player's next sign-in through Google, which a Session that renews itself can put off for months.
- **One name everywhere.** If Accounts can ever change their Player name, it stays one name for every place it's shown.
- **The name shows in the same Game.** A Guest who signs in during a Game is shown by the Account's name in that Game from then on.

Two Google names don't fit, and are kept as they are:

- **Too long:** a Google name longer than the longest Player name, 30 characters, is cut to 30.
- **Blank:** in Games and in its own Header, the Account goes by the name its browser has, the Guest's random one. On the Leaderboard, in a Profile opened from it and among Rivals, it's shown as "Unnamed player".

## Considered Options

- **Letting an Account pick a random name or type its own, perhaps for Coins or from a Level:** left for later. Paying for a name change is listed among the ideas in #116.
- **A separate name for the Leaderboard and Profiles, to keep a real name out of public view:** rejected, as a Player would be known by two names.
