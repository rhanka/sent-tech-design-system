# Games theme

`@sentropic/design-system-theme-games` overlays the Games palette, type and
motion values on a design system base theme. Keep your base theme active and
load its stylesheet first. Here is the setup with Sent Tech:

```css
@import "@sentropic/design-system-themes/css/sent-tech.css";
@import "@sentropic/design-system-theme-games/css/games.css";
@import "@sentropic/design-system-theme-games/css/fonts.css";
@import "@sentropic/design-system-theme-games/css/long-name.css";
```

```html
<html data-st-theme="sent-tech" data-theme="games" data-age="11-14" data-color-mode="dark">
```

Move `data-theme="games"` to a section to limit the overlay to that section.
Set `data-age="11-14"` on the Games element for teen. Omit it for house.
Set `data-color-mode="light"` on that element for day or `"dark"` for evening.
Without its own mode, a Games section follows the device preference even when
the page has an explicit mode. Set the section's mode to match the page when
you want them to follow the same toggle.

Spacing and other roles outside the overlay come from the base theme.
Control, menu and dropdown roles can stay light in an evening section on a day
page. The Games mode sets the native color scheme for controls and scrollbars.
Match the base theme mode to the Games mode for legibility. With different
modes, danger button text has a contrast ratio of 3.40:1 to 3.63:1, below the
4.5:1 minimum. Teen by day is 4.46:1 even when both modes are light, as in
the published Games.

The optional `fonts.css` loads local French and English subsets of Caprasimo
(house display) and Gabarito 700 (teen display and labels). Both fonts ship
with their SIL Open Font License 1.1.

With the optional `long-name.css`, add `st-game-name-container` to the card and
`st-game-name` to its title. Give the card a width set by its parent layout or
an explicit width. Set `--g-letters` to the number of visible characters,
including spaces. The title uses `138cqi` divided by that count, about 41 px
for 12 letters in a 360 px container. At the 1 rem minimum it can break a word
to fit. Let the card grow vertically to show the full name.

```html
<article class="st-game-name-container" style="inline-size: min(100%, 18rem)">
  <h2 class="st-game-name" style="--g-letters: 12">Kaleidoscope</h2>
</article>
```

Apply the 420 ms spring only under `@media (prefers-reduced-motion: no-preference)`.
Use an immediate state change for reduced motion.

```ts
import { gamesHouseSpring, gamesValues } from "@sentropic/design-system-theme-games";

const teenEvening = gamesValues.teen.evening;
```

The TypeScript export contains overlay custom-property maps for all four
combinations. Use a base `TenantTheme` with `ThemeProvider` or `compileTheme`.
The CSS uses `gamesHouseSpring` for both ages when the browser supports
`linear()` easing.

## Source

The value baseline is the Games stylesheet at `6211e17e` (version 0.2.188).
Card and tag roles use the literals in the pinned stylesheet. Teen inherits
the corresponding house feedback and data values.

Run `npm run build`, `npm run check` and `npm test` in the workspace.
Run `npm run build:css` after changing the values. The parity test uses a
snapshot of the source declarations and verifies its SHA-256. Set
`GAMES_SOURCE_REPO` to a read-only source checkout to verify the snapshot
against the full pinned stylesheet.
