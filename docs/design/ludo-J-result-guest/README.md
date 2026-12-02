# Ludo: J · Result · Guest (exported artboard)

Exported from the "Result screen" section of the "Ludo: new screens" design canvas on 2026-12-02. Heritage theme, phone only, 370 × 844.

## What's in this version

- **"You'd have earned" box:** each amount is its icon followed by the value (the Coin, then "+40"; the XP icon, then "+120"), with a 5 px gap.
- **Standings:** the line under each name is Figtree 12 px regular, tan. On your own row it's light gold. Luna Diggory shows "Host".
- **Winnings in the standings:** Figtree 12 px regular, white. Coins read "+60" followed by the Coin icon (3 px gap), with the XP on the line below.
- **XP icon (trial):** only Hermione Weasley's row uses the XP icon ("+150" followed by the icon). The other rows still read "+150 XP" as text. The XP icon itself is still being decided.

## The XP icon (silver square, trial)

It's built from HTML and CSS, not an image file, so it's inside `J-result-guest.dc.html`:

- A square with sharp corners, 22 × 22 px in the earnings box and 12 × 12 px in the standings.
- Layers: dark edge `#262B31` (1.6 px at 22 px), rim `#7D8894` (1.5 px), face `#CBD3DC`, and "XP" lettering `#2C323A` in Figtree 800 (9 px at 22 px).
- In the standings it's scaled down to a 0.9 px edge, a 0.8 px rim and 5 px lettering, which is likely too small to read as letters.

## Reading the file

- The markup inside `<x-dc>` is plain HTML with inline styles, plus a `<helmet><style>` block for shared classes.
- `<script src="./support.js">` loads the design tool's runtime. It isn't included, and the screen doesn't need it to be understood.
- The standings use the design tool's template syntax. `<sc-for list="{{rows}}" as="r">` repeats a row per Player, `{{r.name}}` and similar fill in values, and `<sc-if value="{{...}}">` shows markup only when the value is true. The row data is in `renderVals()` in the `<script type="text/x-dc">` block at the bottom.
- `/_blob/43e36bac26a919e52da9ee8ad6d30cc7` is the Hexagon Coin, included here as `coin-hexagon.svg`.
- Fonts: Marcellus (display) and Figtree (interface), from Google Fonts.
- The "Sign in with Google" button is a placeholder. The real button should follow Google's branding rules, and its dashed "G" box marks where Google's logo goes.
- All amounts and names are examples.
