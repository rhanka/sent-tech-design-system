# Live-host stroke ratio — themed captures

Live Svelte `DiagramSceneFigure` (`r7-connectors` expanded, `r7-connectors-folded`
collapsed) with the production `sent-tech` theme, `fitToWindow=false` (default
floor path). Built from `tools/diagram-first-paint` harness sources.

| Capture | Viewport | Camera |
|---|---|---|
| `live-svelte-1280-expanded.png` | 1280 | zoom 0.62 (100 %), no scroll |
| `live-svelte-1280-collapsed.png` | 1280 | zoom 0.62 (100 %), no scroll |
| `live-svelte-390-expanded.png` | 390 | zoom 0.30 floor (48 %), scrolls natively (`pans`) |
| `live-svelte-390-collapsed.png` | 390 | zoom 0.485 (78 %), no scroll |

In every state the shafts stay thin and proportional to the cards (`3.5/2`
resting, `5/2` emphasis), heads match the shaft weight, and the dense 390 px
expanded scene scrolls at native scale instead of shrinking further. Svelte/Vue
paint parity is pinned by `diagram-live-stroke-ratio` (Svelte),
`live-stroke-ratio` (Vue) and `dossier-live-stroke-ratio` (elements) tests.
