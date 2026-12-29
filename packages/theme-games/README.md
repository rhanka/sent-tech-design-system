# Games theme

`@sentropic/design-system-theme-games` provides the Games palette, type and
motion values for house and teen, each in day and evening modes.

```css
@import "@sentropic/design-system-theme-games/css/games.css";
@import "@sentropic/design-system-theme-games/css/fonts.css";
@import "@sentropic/design-system-theme-games/css/long-name.css";
```

Scope the values with `data-st-theme="games"` or `data-theme="games"` on
`<html>` or a section. Set `data-age="11-14"` on the same element for teen.
Set `data-color-mode="light"` for day or `data-color-mode="dark"` for evening.
Omit the color mode to follow the device preference.

```html
<section data-st-theme="games" data-age="11-14" data-color-mode="dark">
  <h2 class="st-game-name" style="--g-letters: 19">The midnight garden</h2>
</section>
```

Import `games.css` alone for the values. The separate `fonts.css` loads local
French and English subsets of Caprasimo (house display) and Gabarito 700 (teen
display and labels). Both fonts ship with their SIL Open Font License 1.1.

For the optional `st-game-name` class, set `--g-letters` to the number of visible
characters in the name, including spaces. The font size decreases as the count
increases, down to 1 rem. The name wraps when it needs more room. Let the
containing element grow vertically so the full name stays visible.

```ts
import { gamesHouseSpring, gamesValues } from "@sentropic/design-system-theme-games";

const teenEvening = gamesValues.teen.evening;
```

The TypeScript export contains complete custom-property maps for all four
combinations. The CSS uses `gamesHouseSpring` for house when the browser
supports `linear()` easing.

## Source and differences

The value baseline is the Games stylesheet at `6211e17e` (version 0.2.188).
Teen first appeared in `85a31b46`. Card and tag roles use the literals in the
pinned stylesheet. The teen combinations retain the corresponding house
feedback and data values where the source inherits them.

| Combination | Property | Source | Package | Reason |
| --- | --- | --- | --- | --- |
| House day | `--st-semantic-text-inverse` | `#fffaf0` | `#2c1a0f` | Requested inverse text |
| House day | `--st-semantic-surface-inverse` | `#2c1a0f` | `#fffaf0` | Maintain contrast with inverse text |
| Teen day and evening | `--st-semantic-game-motion-easing` | Inherits the house spring | `cubic-bezier(.2, .8, .2, 1)` | Requested distinct curve with no overshoot |

Run `npm run build`, `npm run check` and `npm test` in the workspace.
Run `npm run build:css` after changing the values. The parity test uses a
snapshot of the source declarations. To also verify the snapshot against a
read-only source checkout, set `GAMES_SOURCE_REPO` to the checkout path when
running the tests.
