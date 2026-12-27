# LevelMap

Ship an accessible DOM component in Preact first, then Svelte with the same contract. Show one chapter at a time, with a heading, progress summary, numbered tiles, a reward row and chapter controls. The host owns difficulty, saved progress, level generation and gameplay, including the after-victory bar.

## Props

| Prop | Contract |
| --- | --- |
| `chapter` | One-based `number`, localized `title` and localized `summaryLabel` for the progress summary. Chapters hold 15 levels in ascending order, with a shorter final chapter for finite games. |
| `chapterCount` | Positive integer for finite games, `null` for endless level sequences. |
| `scoring` | `stars` or `tiered`. In star mode show the sum of the displayed chapter's stars out of three times its actual level count. In tiered mode show the chapter's passed count out of its actual level count. |
| `levels` | Ordered entries with stable `id`, one-based game-wide `number`, `status` (`passed`, `open` or `locked`) and localized `accessibleName`. In star mode each entry supplies an integer `stars` from 0 to 3, with 0 for open and locked entries. Completion is explicit in `status`, including a passed level with 0 stars. |
| `currentLevelId` | ID of the game's preselected level, or `null` if none. A current level can be outside the displayed chapter during browsing. |
| `rewards` | Ordered entries with stable `id`, `earned`, a localized `accessibleName` and a game-supplied noninteractive DOM object or DS icon. One per complete group of three levels within the chapter. |
| `labels` | Game-supplied FR/EN strings for chapter navigation, Previous, Next and optional Back. The game also localizes the title, summary and individual level and reward names. Visible Button labels are at most 15 characters, for example `Retour` / `Back`. Icon-only chapter controls take full accessible names such as `Chapitre précédent` / `Previous chapter`. |

The host preselects the level in progress, else the first open unbeaten level, and initially shows its chapter. It remembers difficulty and chapter. Once a finite game is cleared, reopen the remembered chapter with replay available. The benchmark unlock policy keeps all passed levels and the first three unbeaten levels playable, preserves prior unlocks and never gates chapter browsing on stars. Publish the chapter, levels and rewards together when a chapter changes.

## States

| State | Display | Behavior |
| --- | --- | --- |
| Passed | Number and filled/empty stars in star mode. Use a check for a zero-star pass and for every tiered pass. Tiered tiles have no stars. | Activates replay. |
| Current | Persistent accent and visible marker. Keep the tile's open or passed indicators, including any stars or check. | Playable. Expose `aria-current="step"`. At most one per map. |
| Open | Number and three empty stars in star mode, number alone in tiered mode. | Activates the level. |
| Locked | Number and lock icon. | Native disabled tile. Its name identifies the level and locked state. |
| Reward earned / unearned | One game-specific object for each trio, with a check for earned and an outlined or muted treatment for unearned. | Read-only. Its name identifies the object, level range and earned state. |
| Chapter boundaries | Keep both arrow controls visible. Previous is disabled on chapter 1. Next is disabled on the last finite chapter and stays enabled in endless mode. | No wrap. A disabled control emits no event. |
| Keyboard focus | `:focus-visible` ring independent of the current marker. Both cues can appear on the same tile. | Moving focus never changes the current level. |

## Events and keyboard

- `onLevelActivate(levelId)` fires once per click, tap, Enter or Space on a playable tile. The host starts or replays the requested board. Use direct tile activation from Tiles and the compact tile layout from the preferred reference.
- `onChapterChange(targetChapter)` requests a one-based adjacent chapter. Navigation takes effect when the host supplies the new chapter. Browsing never changes the current level or starts a board.
- Optional `onBack()` shows a DS Button and handles Escape from within a dismissible map. The host closes the map and restores focus to its opener.
- Use a named section with a real chapter heading, an ordered list of level buttons, a read-only reward list and a named navigation region. The game supplies localized level names with the level number, state and star score when applicable. Expose the summary and reward names once. Hide decorative icons and the tile's visual Rating from assistive technology.
- Tab and Shift+Tab follow DOM order through playable tiles, chapter controls and Back. Rewards, ratings and disabled controls add no tab stops. Within the tile list, arrows move focus along the visual row or column, skipping locked tiles. Home and End focus the first or last playable tile in the chapter. At an edge keep focus in place. No wrapping or chapter changes from tile keys.
- On keyboard entry to an opened map, focus the current tile when present, otherwise the chapter heading. Keep the current tile in view when opening the map. After a user-requested chapter load, focus the new heading and expose its summary there. If that chapter has only locked tiles, Tab reaches the navigation controls.

## Components and layout

- Use `Grid` for the ordered list layout, clickable `Tile` for native level buttons, `Rating` in compact read-only mode with three whole stars, `PaginationNav` for chapter navigation, `Button` for Back and `Icon` for state and navigation glyphs. Keep the ordered list semantics and use a single control per playable tile.
- The existing `PaginationNav` assumes a finite count and renders numbered links or buttons. Add a shared previous/next-only mode with an optional end and game-supplied labels. The existing read-only `Rating` has a block root and exceeds a phone tile's content width. Reuse it through a compact inline presentation valid inside a button. Carry the DS contracts into Preact where native equivalents are needed, then match them in Svelte.

| Size | Layout |
| --- | --- |
| Regular / desktop | Center the map in a bounded column. Place heading and summary above five columns by three rows, then one reward row of up to five objects and the chapter controls. |
| Phone, 360 CSS px wide | Keep five columns by three rows with compact tile padding, 16 px side gutters and gaps of up to 8 px. Keep all three stars within a tile and the reward row and controls within the viewport width. Allow the heading to wrap. |
| Low landscape, 320–400 CSS px high | Use the same grid with reduced vertical gaps and compact tiles. Place heading and summary beside the grid when width permits. Keep the reward row below the tiles and the controls in a bottom row inside the safe area. Fit a full chapter and all controls in the standard viewport. |

All interactive targets are at least 44 × 44 CSS px. Account for safe-area insets. At increased text size or extreme container constraints, use visible document scrolling and keep the chapter controls and Back docked within reach. Reserve space for the dock so it cannot cover tiles or focus. Avoid horizontal overflow and nested or clipped button scrolling.

## Theme tokens

| Use | Existing DS tokens |
| --- | --- |
| Map and tiles | `--st-semantic-surface-default`, `--st-component-card-background`, `--st-component-card-border`, `--st-component-card-radius`, `--st-semantic-text-primary`. |
| Current and focus | `--st-semantic-action-primary` and `--st-semantic-action-primaryText` for the current tile, `--st-component-control-focusRing` for focus. Preserve a visible ring around the accented tile. |
| Stars, rewards and locked tiles | `--st-semantic-feedback-warning` for filled stars, `--st-semantic-feedback-success` for earned cues, `--st-semantic-text-muted` and `--st-semantic-surface-subtle` for subdued cues. Keep shapes and text legible across themes. |
| Density and controls | `--st-spacing-*`, shared DS type scale and native Button and `--st-component-paginationNav-*` tokens. Theme the reward artwork through its game-supplied foreground where applicable. |

## Benchmark alignment and conflicts

- `RULE.md` §8 requires continuation once a generator exists and permits an all-cleared state until then. The agreed finite-last requirement can support that fallback or a permanently finite game. The DS supports both finite and endless navigation. Games must confirm any permanent finite exception to §8. The endless variant here means generated chapters for a level game. §10 leaves existing score and endless games alone.
- `RULE.md` §2 expressly allows checks instead of stars. The agreed chapter star total has no source in a tiered game, so this spec uses the preferred reference's passed-level count there. Confirm with Games if the star total was intended to apply to tiered games too.
- `RULE.md` §§2–3 call for the current level in view and for remembering the chapter. When those point to different chapters on open, this spec gives the preselected level priority and leaves the remembered browsing position in host state.
- The Tiles canvas opens through three levels after the highest win and renders a marker for an incomplete final trio that cannot be earned. Follow the benchmark's first-three-unbeaten rule for new integrations, preserve old unlocks, and show rewards for complete trios only. The docked after-victory bar in §5 is a separate game surface.

## Expected tests

- Shared Preact and Svelte contract tests cover all tile states, 0–3 stars including a zero-star pass, tiered checks and count, a partial final chapter and earned/unearned game-specific rewards. Verify the progress denominator and one reward per complete trio.
- Test play and replay, inert locked tiles, first/middle/last and single-chapter boundaries, and finite-to-generated chapter transitions. Verify no wrap, no chapter star gate and no activation from focus or chapter navigation. In game integration test sparse wins, preserved unlocks, saved difficulty, initial selection and reopening a cleared game.
- Test Tab and Shift+Tab, arrow/Home/End movement, Enter and Space, focus after chapter changes, Escape and opener restoration. Check the accessible tree and screen-reader output in FR and EN for unique names, progress, current and disabled states. Test label lengths and native button semantics.
- Check desktop, 360 px portrait and 568 × 320, 640 × 360 and 740 × 400 landscape in light, dark and forced colors. Verify the chapter fits at standard text size, 44 px targets, no clipped stars or controls, safe areas, text enlargement and simultaneous current and focus cues.

## Sources

- Owner-preferred reference for compact numbered tiles, checks and completion count. [61c0b9eb-image.jpg](/home/antoinefa/.claude/uploads/580f403f-3078-4ca1-84d8-a1e248824aca/61c0b9eb-image.jpg)
- Current canvas map for the chapter header, stars, locks, reward row and navigation. [92ff61ee-image.jpg](/home/antoinefa/.claude/uploads/580f403f-3078-4ca1-84d8-a1e248824aca/92ff61ee-image.jpg)
- Three-judge benchmark and the Tiles map implementation from the local `levels` worktree. [RULE.md](/home/antoinefa/src/stp-games/.h2a/bench/levels/RULE.md) · [game.ts](/home/antoinefa/src/stp-games/.h2a/worktrees/levels/src/tiles/game.ts:458) · [ui.ts](/home/antoinefa/src/stp-games/.h2a/worktrees/levels/src/tiles/ui.ts:121)
