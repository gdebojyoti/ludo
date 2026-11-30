# Ludo: Result screens (exported artboards)

Exported from the "Result screen" section of the "Ludo: new screens" design canvas on 2026-12-01. Heritage theme, phone only, each 370 × 844.

| Letter | File | Screen |
|---|---|---|
| I | `I-result-account.dc.html` | Result · Account (you came 2nd) |
| J | `J-result-guest.dc.html` | Result · Guest (the "You'd have earned" sign-in offer) |
| K | `K-result-account-level-up.dc.html` | Result · Account · Level-up |
| L | `L-result-coin-cap-reached.dc.html` | Result · Coin cap reached |
| M | `M-result-only-ai-opponents.dc.html` | Result · Only AI opponents |
| N | `N-result-ended-early.dc.html` | Result · Ended early (forfeit, nothing paid) |
| O | `O-result-one-kill-win.dc.html` | Result · One Kill Win |

All amounts, names and Levels are examples.

## Reading these files

- Each file is one screen. The markup inside `<x-dc>` is plain HTML with inline styles, plus a `<helmet><style>` block for shared classes.
- `<script src="./support.js">` loads the design tool's runtime. It isn't included, and the screens don't need it to be understood.
- The standings list uses the design tool's template syntax. `<sc-for list="{{rows}}" as="r">` repeats a row for each Player, `{{r.name}}` and similar fill in values, and `<sc-if value="{{...}}">` shows markup only when the value is true. The row data (place, Seat, name, the line under the name, Coins and XP) is in `renderVals()` in the `<script type="text/x-dc">` block at the bottom of each file.
- Your own row gets the `row me` class: an ivory outline, a brighter fill, and your name and "You" in bold light gold.
- `/_blob/43e36bac26a919e52da9ee8ad6d30cc7` is the Hexagon Coin, included here as `coin-hexagon.svg`.
- Fonts: Marcellus (display) and Figtree (interface), from Google Fonts.
- The "Sign in with Google" button in J is a placeholder. The real button should follow Google's branding rules, and its dashed "G" box marks where Google's logo goes.
