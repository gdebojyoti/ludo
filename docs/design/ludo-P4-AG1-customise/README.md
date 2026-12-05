# Ludo: P4 and AG1 (exported artboards)

Exported from the "Ludo: new screens" design canvas on 2026-12-05. Heritage theme, phone only, 370 px wide.

| File | Artboard | Size |
|---|---|---|
| `P4-profile-edit-look-mode.dc.html` | P4 · Profile · Edit look mode (on) | 370 × 1580 (full length) |
| `AG1-customise-avatar-picker.dc.html` | AG1 · Customise · Loadout, Avatar picker open | 370 × 844 |

## How they connect

- **P4** is your own Profile with "Edit look" mode switched on. A "Done" button sits at the top. Your Avatar and Title have dashed outlines to show they're tappable. Below the header is an "EDITING YOUR LOOK" list with one row per Slot (Title, Avatar, Profile frame, Token finish, Theme), each showing what's equipped. The rest of the Profile (Stats, Achievements, Rivals, Sign out, tab bar) is unchanged.
- In normal mode the Profile looks like P, plus an "Edit look" button. That state isn't drawn.
- Tapping a Slot (or the Avatar or Title) opens that Slot's picker. **AG1** is the Avatar picker: a "Trying on" preview at the top, "YOURS" (owned items, tap to wear) and "MORE TO GET" (each with its condition: a Coin price, a Level, or an achievement), and a buy button for the item being tried on ("Buy Leaf for 300 Coins").
- Only AG1's Avatar picker is designed. The pickers for the other Slots would follow the same pattern.

## Reading the files

- The markup inside `<x-dc>` is plain HTML with inline styles, plus a `<helmet><style>` block for shared classes. Neither file uses template loops or conditions; everything is static.
- `<script src="./support.js">` loads the design tool's runtime. It isn't included, and the screens don't need it to be understood.
- Icons and the placeholder Cosmetics (moon, sun, leaf, star and crown Avatars, the frames, the Token finishes) are inline SVG or CSS, so they're inside the HTML files.
- `/_blob/43e36bac26a919e52da9ee8ad6d30cc7` is the Hexagon Coin, included here as `coin-hexagon.svg`.
- Fonts: Marcellus (display) and Figtree (interface), from Google Fonts.
- All names, amounts, Levels and achievement names are examples or placeholders.
