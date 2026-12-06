# Themes are settings, not Cosmetics

A theme, such as Christmas or Heritage, is only ever a setting that every Player can choose for free, in Settings. It's never a Cosmetic: no theme is sold or given, and none is shown in the Locker. The four Slots spec #57 started with are now three: Token finish, Avatar and Profile frame.

## Consequences

- The Theme Slot, its placeholder Cosmetic (Placeholder Midnight), and the equipped Theme sent on the Account are gone. Choosing a theme in Settings only changes the setting.
- An Account that equipped or bought the placeholder Theme before it was dropped still has the rows in the database. The server ignores them, as it ignores anything equipped in a Slot that no longer exists, so no migration was needed. The database keeps a Slot as plain text, so if themes are sold again, the Slot can be added back with no migration either.

## Considered Options

- **Themes as Cosmetics that only their owner sees,** as spec #57 planned: dropped while building #131, as no longer a planned feature.
