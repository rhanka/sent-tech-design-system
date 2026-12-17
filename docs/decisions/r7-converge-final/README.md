# R7 reference gallery

[Decision table and owner questions](RECONCILIATION.md) · [58 requirement checks](TRACE.md) · [Per-link measurements](measurements.json) · [Original dossier](../r7-plan-converge/index.html)

At 390 px all ten layouts now use a reading scale of **0.45**. Regular lines are **1.575 CSS px** wide and the smallest label is **8.1 CSS px**. The largest measured route length fell from **69.073× to 1.859×** the Manhattan distance between its docks. The 20 layouts contain 178 links and 152 labels per palette. The two undirected emphasis links have no head.

| Request path at 390 px on a585bdc79 | Branch | December 2 detail |
|---|---|---|
| <img src="img/main/request-390-open-light.png" width="320" alt="Original phone export"> | <img src="img/after/request-390-open-light.png" width="320" alt="Revised phone export"> | <img src="img/target/moment-061.png" width="180" alt="Validated bend and head"> |

## Reading the comparisons

The screenshots include the entire exported SVG at its actual scale in Chromium. A panning drawing can extend beyond the viewport width. The live figure scrolls inside its frame. Full cards and closed containers measure 460 × 200 in these scenes. The compact examples remain 352 × 154. The darker palette uses explicit CSS variable overrides recorded in the [capture script](../../../tools/r7-contract/check.mjs). Both palettes use pinned Inter at device scale 1.

The dossier provides individual approved details. It has no corresponding complete set of these five inputs at both widths and fold states. The r4 column links to unmodified details at their original resolution. Use [card](img/target/moment-054.png), [fold](img/target/moment-055.png), [routes](img/target/moment-056.png), [emphasis](img/target/moment-057.png), [legend](img/target/moment-058.png), [pill](img/target/moment-059.png), [docking](img/target/moment-060.png), [head](img/target/moment-061.png) and [zone](img/target/moment-062.png) to review specific features.

## All renders

Columns show the maximum detour and minimum label text size in CSS pixels in each drawing. An arrow separates main and branch values.

| Scene | Width | State | Main | Branch | Detail | Zoom | Detour | Text |
|---|---|---|---|---|---|---|---|---|
| Request path | 1440 | folded | [light](img/main/request-1440-folded-light.png) · [dark](img/main/request-1440-folded-dark.png) | [light](img/after/request-1440-folded-light.png) · [dark](img/after/request-1440-folded-dark.png) | [r4](img/target/moment-061.png) | 0.62 → 0.62 | 1.029 → 1 | 11.16 → 11.16 |
| Request path | 1440 | open | [light](img/main/request-1440-open-light.png) · [dark](img/main/request-1440-open-dark.png) | [light](img/after/request-1440-open-light.png) · [dark](img/after/request-1440-open-dark.png) | [r4](img/target/moment-061.png) | 0.62 → 0.51 | 3.454 → 1.153 | 11.16 → 9.18 |
| Request path | 390 | folded | [light](img/main/request-390-folded-light.png) · [dark](img/main/request-390-folded-dark.png) | [light](img/after/request-390-folded-light.png) · [dark](img/after/request-390-folded-dark.png) | [r4](img/target/moment-061.png) | 0.366 → 0.45 | 1.029 → 1 | 6.588 → 8.1 |
| Request path | 390 | open | [light](img/main/request-390-open-light.png) · [dark](img/main/request-390-open-dark.png) | [light](img/after/request-390-open-light.png) · [dark](img/after/request-390-open-dark.png) | [r4](img/target/moment-061.png) | 0.355 → 0.45 | 3.619 → 1.338 | 6.39 → 8.1 |
| Compact request | 1440 | folded | [light](img/main/compact-1440-folded-light.png) · [dark](img/main/compact-1440-folded-dark.png) | [light](img/after/compact-1440-folded-light.png) · [dark](img/after/compact-1440-folded-dark.png) | [r4](img/target/moment-059.png) | 0.62 → 0.62 | 1.069 → 1 | 11.16 → 11.16 |
| Compact request | 1440 | open | [light](img/main/compact-1440-open-light.png) · [dark](img/main/compact-1440-open-dark.png) | [light](img/after/compact-1440-open-light.png) · [dark](img/after/compact-1440-open-dark.png) | [r4](img/target/moment-059.png) | 0.62 → 0.591 | 9.42 → 1.179 | 11.16 → 10.638 |
| Compact request | 390 | folded | [light](img/main/compact-390-folded-light.png) · [dark](img/main/compact-390-folded-dark.png) | [light](img/after/compact-390-folded-light.png) · [dark](img/after/compact-390-folded-dark.png) | [r4](img/target/moment-059.png) | 0.466 → 0.45 | 1.068 → 1 | 8.388 → 8.1 |
| Compact request | 390 | open | [light](img/main/compact-390-open-light.png) · [dark](img/main/compact-390-open-dark.png) | [light](img/after/compact-390-open-light.png) · [dark](img/after/compact-390-open-dark.png) | [r4](img/target/moment-059.png) | 0.421 → 0.45 | 10.796 → 1.387 | 8.163 → 8.1 |
| Connector styles | 1440 | folded | [light](img/main/styles-1440-folded-light.png) · [dark](img/main/styles-1440-folded-dark.png) | [light](img/after/styles-1440-folded-light.png) · [dark](img/after/styles-1440-folded-dark.png) | [r4](img/target/moment-058.png) | 0.62 → 0.62 | 1 → 1.54 | 11.16 → 11.16 |
| Connector styles | 1440 | open | [light](img/main/styles-1440-open-light.png) · [dark](img/main/styles-1440-open-dark.png) | [light](img/after/styles-1440-open-light.png) · [dark](img/after/styles-1440-open-dark.png) | [r4](img/target/moment-058.png) | 0.62 → 0.62 | 1.395 → 1 | 11.16 → 11.16 |
| Connector styles | 390 | folded | [light](img/main/styles-390-folded-light.png) · [dark](img/main/styles-390-folded-dark.png) | [light](img/after/styles-390-folded-light.png) · [dark](img/after/styles-390-folded-dark.png) | [r4](img/target/moment-058.png) | 0.485 → 0.45 | 2.566 → 1.54 | 8.73 → 8.1 |
| Connector styles | 390 | open | [light](img/main/styles-390-open-light.png) · [dark](img/main/styles-390-open-dark.png) | [light](img/after/styles-390-open-light.png) · [dark](img/after/styles-390-open-dark.png) | [r4](img/target/moment-058.png) | 0.309 → 0.45 | 2.501 → 1.208 | 8.164 → 8.1 |
| Governance | 1440 | folded | [light](img/main/governance-1440-folded-light.png) · [dark](img/main/governance-1440-folded-dark.png) | [light](img/after/governance-1440-folded-light.png) · [dark](img/after/governance-1440-folded-dark.png) | [r4](img/target/moment-055.png) | 0.62 → 0.62 | 40.241 → 1.287 | 11.16 → 11.16 |
| Governance | 1440 | open | [light](img/main/governance-1440-open-light.png) · [dark](img/main/governance-1440-open-dark.png) | [light](img/after/governance-1440-open-light.png) · [dark](img/after/governance-1440-open-dark.png) | [r4](img/target/moment-062.png) | 0.3 → 0.3 | 1.784 → 1.257 | 8.161 → 8.161 |
| Governance | 390 | folded | [light](img/main/governance-390-folded-light.png) · [dark](img/main/governance-390-folded-dark.png) | [light](img/after/governance-390-folded-light.png) · [dark](img/after/governance-390-folded-dark.png) | [r4](img/target/moment-055.png) | 0.348 → 0.45 | 34.277 → 1.287 | 8.162 → 8.1 |
| Governance | 390 | open | [light](img/main/governance-390-open-light.png) · [dark](img/main/governance-390-open-dark.png) | [light](img/after/governance-390-open-light.png) · [dark](img/after/governance-390-open-dark.png) | [r4](img/target/moment-062.png) | 0.3 → 0.45 | 2.853 → 1.191 | 8.161 → 8.1 |
| Fold lab | 1440 | folded | [light](img/main/lab-1440-folded-light.png) · [dark](img/main/lab-1440-folded-dark.png) | [light](img/after/lab-1440-folded-light.png) · [dark](img/after/lab-1440-folded-dark.png) | [r4](img/target/moment-060.png) | 0.62 → 0.62 | 30.19 → 1 | 11.16 → 11.16 |
| Fold lab | 1440 | open | [light](img/main/lab-1440-open-light.png) · [dark](img/main/lab-1440-open-dark.png) | [light](img/after/lab-1440-open-light.png) · [dark](img/after/lab-1440-open-dark.png) | [r4](img/target/moment-060.png) | 0.3 → 0.3 | 69.073 → 1.859 | 8.161 → 8.161 |
| Fold lab | 390 | folded | [light](img/main/lab-390-folded-light.png) · [dark](img/main/lab-390-folded-dark.png) | [light](img/after/lab-390-folded-light.png) · [dark](img/after/lab-390-folded-dark.png) | [r4](img/target/moment-060.png) | 0.379 → 0.45 | 23.788 → 1 | 8.225 → 8.1 |
| Fold lab | 390 | open | [light](img/main/lab-390-open-light.png) · [dark](img/main/lab-390-open-dark.png) | [light](img/after/lab-390-open-light.png) · [dark](img/after/lab-390-open-dark.png) | [r4](img/target/moment-060.png) | 0.3 → 0.45 | 14.055 → 1.337 | 8.161 → 8.1 |

## What blocks Verify

1. The [r7-contract job](../../../.github/workflows/verify.yml) builds the rendering packages, checks the routing and fit suites, exercises live hosts and measures geometry in Chromium. It rejects any reroute after the spacing audit. It requires 24 spacing, 15 clearance, a 96 zone gutter, a straight arrival of at least three head lengths and a detour of at most twice the direct dock distance in these fixtures. The latter is a new guard on these examples. Each head must change actual pixels when hidden.
2. Every branch SVG digest, measured record and full-page PNG must match the reviewed reference for the width, fold state and palette. The workflow has no recording step. Any intentional change requires a visible update to the images and measurements.
3. [The evidence check](../../../tools/r7-contract/trace.mjs) maps every decision row to its checks and images, verifies the baseline files and compares all nine target details to their originals.

## Review limits

The current live architecture renderer remains the default. Typed notation keeps its own painter. The explicit overview can zoom below the reading floor. Dense labels may break a word or mask a crossing line. Every reference label stays on its own line. In additional authored layouts, a list or long phrase that cannot fit uses a callout to keep the cards clear. The route stays in place. Only 113 of 178 arrivals are exactly centred, since port spacing and straight connections can require a shared offset. Fixed cards preserve the full accessible description even when visible text overflows. The measured static export and host tests cover different risks. A live browser review and owner acceptance remain separate from the checks above.
