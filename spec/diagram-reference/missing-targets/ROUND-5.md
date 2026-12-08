# RD-03 plates — round 5 build list

Date: 08/12/2026. Author: the specifier, after the review of round 4 (16 of 19 plates conform). For the plate builder.
Baseline: branch `rd-00-diagram-reference`, commit `7a6f586bd`. Every « at HEAD » statement below was checked on that commit: on the recipe code, on the 19 PNG files and on a page rendered by the recipe's own Chromium (headless shell 153).

What to draw is in `SPEC.md` (revised 08/12: F-27, F-28). This file says what is wrong today and what the build must prove. Where it quotes a number, `SPEC.md` is the reference.

## 0. Rules of this round

- You may edit: `spec/diagram-reference/recipe/*.cjs`; `spec/diagram-reference/recipe/RECIPE.md`, only the lines listed in §4; the files of `spec/diagram-reference/missing-targets/plates/`; `.rd-03-plates-report.md` (append a « Round 5 » section).
- You may not edit `SPEC.md`, `ROUND-4.md`, `ROUND-5.md`, `DT-questions.md`, `REFERENTIEL.md`, `targets/`, `targets.manifest.json`.
- RECIPE §13 holds: no label, name, break, position or size of SPEC is changed. A check that fails because of SPEC is reported with its measured value and stops that plate.
- No Python. Nothing under `/tmp`. Never read `.env`. No commit, no push.
- Do §4 first (RECIPE text), then §2 (defects), then §3 (checks), then §6 (exit).

## 1. Sorting of the findings

Class: **S** = specification (ambiguity or contradiction, resolved in `SPEC.md`), **B** = builder defect (recipe code), **S+B** = both, **O** = open at the owner, **—** = no action. Source: R = review of round 4, X = specifier's own look.

| # | Finding | Source | State at HEAD | Class | Where it goes |
|---|---|---|---|---|---|
| 1 | T-M8: hollow and open ends painted larger than their size (hollow triangle 18 px for 15.05) | R | Confirmed on the page: §5.1, column « HEAD » | S+B | SPEC F-27; B-17 |
| 2 | The same ends paint 1.05 to 2.3 beyond their contact point, onto the node border | X | Confirmed on the page: §5.1 | S+B | SPEC F-27; B-17 |
| 3 | Half-open arrow: 4.3 from the link axis for 6.475 | X | Confirmed: `ENDS` holds `wid: 6.5` and `endSvg` draws to `−W / 2` | S+B | SPEC F-27; B-18 |
| 4 | T-M5: legend row ends at x 686, 10 px short of x 696 | R | Confirmed: last swatch x [676,686]. `ROUND-4.md`, line B-14, said « x unchanged »: that line was wrong | S | SPEC F-28; B-19 |
| 5 | T-M5: each swatch is painted after its label | X | Confirmed: « Hausse ■ », « Baisse ■ », « Total ■ » | S | SPEC F-28; B-19 |
| 6 | Checks 1 to 23 passed with findings 1 to 3 | X | `getBoundingClientRect()` and `getBBox()` return the path without its outline: 15.05 × 15.05 for the HEAD hollow triangle that paints 18.4 × 18.4 | B | Check 24 |
| 7 | T-M1: existing border under 3:1 (K-5); card 352×198 (D-1) | R | Open at the owner | O | SPEC F-20, F-1. No build action |
| 8 | 16 plates conform | R | — | — | 5 keep their bytes (§6.3). 11 are rendered again for B-17 only |

## 2. Build list

One line per defect. « Rule » names the SPEC section and the referential rule. « Cause » is what the code does at HEAD.

| # | Plates | Rule | Defect and cause at HEAD | Expected result |
|---|---|---|---|---|
| B-17 | `archimate-couches` ×3, `archimate-exposition` ×3, `archimate-trajectoire` ×3, `archimate-relations` ×2, `archimate-imbrication` ×2 | SPEC §2 end sizes, §8 table (F-27); M-2, H-0, H-6, AM-2 | `endSvg` (`r7.cjs`) draws the path of `arrow-open`, `arrow-open-sm`, `triangle-hollow` and `diamond-hollow` at the nominal size, tip on the contact point, and strokes it 2.1: the paint is one outline larger and passes the contact point | The four paths and the two pullbacks of §2.1. The painted envelope equals the `len` × `wid` of `ENDS`, and its front is on the contact point. `len` and `wid` do not change: H-5, the pill clearances and `endBase` are unchanged |
| B-18 | `archimate-relations` ×2 | SPEC §8 half-open arrow (F-27); AM-2 | `arrow-half-open` has `wid: 6.5` and is drawn to y `−W / 2` = −3.25: the stroke reaches 4.3 from the axis | `wid: 6.475`, measured from the link axis. Path `M-11.9 -5.425 L-1.05 0`: the first stroke of `arrow-open` |
| B-19 | `cascade-valeurs` | SPEC §11.1 legend row (F-28); CH-1 | `waterfall` (`charts.cjs`) paints, per entry, the label then the swatch then 10 px of blank (`ix + tw − 10 − 10`), with widths from `widthOf` | The row of §2.2: swatch then label, laid out from x 696 in true metrics, no blank after « Total » |
| B-20 | every plate with an r7 end (the 13 of B-17, and `a01-large-statuts` ×2) | check 24 | The end group carries no hook | `data-end="<end word>"` on the `<g transform=…>` that `endSvg` returns, for the eight words. No pixel changes for this line |

### 2.1 The ends (B-17, B-18)

Local frame of an end, as `endSvg` already builds it (`translate(tip) rotate(angle)`): origin on the contact point, x along the travel direction towards the node, y across. Units for the 3.5 stroke. Write the numbers below as they are; do not derive them again from `len` and `wid`.

| End word | `len` × `wid` (envelope) | Path `d` | Paint | `pull` |
|---|---|---|---|---|
| `arrow` | 14.8 × 12.4 | `M0 0 L-14.8 -6.2 L-14.8 6.2 Z` (unchanged) | fill `link` | 13.5 (unchanged) |
| `arrow-open` | 12.95 × 12.95 | `M-11.9 -5.425 L-1.05 0 L-11.9 5.425` | no fill, stroke `link` 2.1, `stroke-linecap="round"`, `stroke-linejoin="round"` | 0 (unchanged) |
| `arrow-open-sm` | 10.15 × 10.15 | `M-9.1 -4.025 L-1.05 0 L-9.1 4.025` | as `arrow-open` | 0 (unchanged) |
| `arrow-half-open` | 12.95 × 6.475 | `M-11.9 -5.425 L-1.05 0` | no fill, stroke `link` 2.1, `stroke-linecap="round"` | 0 (unchanged) |
| `triangle-hollow` | 15.05 × 15.05 | `M-2.348 0 L-14 -5.826 L-14 5.826 Z` | fill `under`, stroke `link` 2.1, `stroke-linejoin="miter"` | 14 (was 15.05) |
| `diamond-filled` | 16.1 × 10.15 | `M0 0 L-8.05 -5.075 L-16.1 0 L-8.05 5.075 Z` (unchanged) | fill `link` | 16.1 (unchanged) |
| `diamond-hollow` | 16.1 × 10.15 | `M-1.969 0 L-8.05 -3.834 L-14.131 0 L-8.05 3.834 Z` | fill `under`, stroke `link` 2.1, `stroke-linejoin="miter"` (to write: HEAD leaves the default) | 14.131 (was 16.1) |
| `dot-filled` | 9.1 × 9.1 | circle, centre (−4.55, 0), r 4.55 (unchanged) | fill `link` | 9.1 (unchanged) |

- `data-hollow` stays the middle of the envelope (`tip − u × len / 2`): check 19 is unchanged.
- No `stroke-miterlimit` attribute: the default (4) is above the two miter ratios used (2.24 and 1.88).
- The legend relation swatches call the same `linkSvg`: they change with it and need no line of their own.
- `bpmn.cjs` is not concerned: SPEC §10 gives its two message-flow marks as paths. Do not touch it.

### 2.2 The legend row of the waterfall (B-19)

Painted px. Entries in the data order: « Hausse », « Baisse », « Total », left to right. Label 12 px / 400, colour `text`, baseline 61. Swatch 10 × 10 at y 52, no border.

Layout, from the right, with `M.width` (true metrics, `measure.cjs`), never `widthOf`:

1. `R` = 696 (`p.x + p.w`).
2. For each entry, last one first: `slot` = `ceil(true width of the label)`. Label: `text-anchor="end"` at x `R`, slot `slot`. Swatch: x [`R − slot − 14`, `R − slot − 4`]. Then `R` = `R − slot − 14 − 12`.

Hooks: the row is one `<g data-chart-legend="">`; each entry is one `<g data-chart-entry="<kind>">` holding its `rect` then its `text`. Do not reuse `data-swatch` or `data-legend-entry`: checks 11 and 13 read them.

Expected with the 08/12 metrics (Chromium 153, Arial 12 / 400): §5.2.

## 3. Build checks to add (RECIPE §11)

Each failure names the plate and the measured value, and stops the build.

| # | Check | Measured on | Rule | Catches |
|---|---|---|---|---|
| 24 | End envelope. For each `[data-end]` group, scan its painted child in the group's own user space: a point is painted when the child has a fill and `isPointInFill` is true, or has a stroke and `isPointInStroke` is true. Grid step ≤ 0.05 unit over x [−(len + 6), 6], y [−(wid + 6), wid + 6]. With x0, x1, y0, y1 the extremes of the painted points: (a) x1 − x0 = `len` ± 0.15; (b) y1 − y0 = `wid` ± 0.15, and for `arrow-half-open` −y0 = `wid` ± 0.15 with y1 ≤ 1.75; (c) −0.15 ≤ x1 ≤ 0.05: the front is on the contact point; (d) every word but `arrow-half-open`: \|y0 + y1\| ≤ 0.1. `len` and `wid` are the values of SPEC §8, typed in the check, not read from `ENDS`. Two ends of one word on one plate have the same child markup but for the fill (H-3): one scan per word and per plate is enough when the check asserts that. The painted size (extent × the scale of `getScreenCTM()`) of each word is written to the report | page, `isPointInFill`, `isPointInStroke`, `getScreenCTM` | SPEC §2, §8 (F-27); M-2, H-0, H-3, H-6 | B-17, B-18 |
| 25 | T-M5 legend row. One `data-chart-legend` group; its bounding box has its right edge at 696 ± 0.5 and its left edge ≥ 56, and lies between y 45 and y 72. Three `data-chart-entry` groups, « Hausse », « Baisse », « Total » by increasing x. In each: one `rect` 10 × 10 at a whole x, y [52,62] ± 0.5, then one `text` at baseline 61; the label's left edge is 4 to 5 px after the swatch's right edge (± 0.5). Between two entries: 12 ± 0.5 from a label's right edge to the next swatch | page, `getBBox()` (no stroke on these elements) | SPEC §11.1 (F-28) | B-19 |

For each of the two checks run negative tests and report their failure messages, as rounds 3 and 4 did:

- Check 24: put the HEAD path of `triangle-hollow` back (must fail on 18.4 × 18.4 and on a front at +2.3); put the HEAD `arrow-half-open` back (must fail on 4.3 from the axis); put the HEAD `arrow-open` back (must fail on 15.05 and on a front at +1.05).
- Check 25: put the HEAD row back (must fail on a right edge at 686 and on a label before its swatch).

Do not replace check 24 by `getBoundingClientRect()` or `getBBox()`: both return the path without its outline, which is how rounds 1 to 4 missed the defect.

## 4. RECIPE.md lines to replace

SPEC and RECIPE must agree before you draw (RECIPE §1). Apply these and nothing else in `RECIPE.md`.

| Place | Text at HEAD | New text |
|---|---|---|
| §6, first paragraph | « The tip (or the touching point) sits on the node edge. » | « The contact point sits on the node edge. Length × width is the painted envelope of the end, outline included; its front is on the contact point and nothing is painted beyond it (SPEC §2, §8, F-27). Paths: SPEC §8. » |
| §6, table, row `arrow-open` | « two strokes meeting at the tip \| 12.95 × 12.95 \| stroke `link` 2.1, no fill \| 0 » | « two strokes meeting 1.05 behind the contact point, path 10.85 × 10.85 \| 12.95 × 12.95 \| stroke `link` 2.1, round caps and join, no fill \| 0 » |
| §6, table, row `arrow-open-sm` | « two strokes meeting at the tip \| 10.15 × 10.15 \| stroke 2.1, no fill \| 0 » | « two strokes meeting 1.05 behind the contact point, path 8.05 × 8.05 \| 10.15 × 10.15 \| stroke 2.1, round caps and join, no fill \| 0 » |
| §6, table, row `arrow-half-open` | « one stroke, on the left of the travel direction \| 12.95 × 6.5 \| stroke 2.1 \| 0 » | « the first stroke of `arrow-open`, on the left of the travel direction \| 12.95 × 6.475, width from the link axis \| stroke 2.1, round caps \| 0 » |
| §6, table, row `triangle-hollow` | « closed triangle \| 15.05 × 15.05 \| fill `under`, stroke 2.1, miter join \| 15.05 » | « closed triangle, path 11.652 × 11.652 with its tip 2.348 behind the contact point \| 15.05 × 15.05 \| fill `under`, stroke 2.1, miter join \| 14 » |
| §6, table, row `diamond-hollow` | « rhombus \| 16.1 × 10.15 \| fill `under`, stroke 2.1 \| 16.1 » | « rhombus, path 12.162 × 7.668 centred 8.05 behind the contact point \| 16.1 × 10.15 \| fill `under`, stroke 2.1, miter join \| 14.131 » |
| §9, `waterfall` | « legend swatches 10×10 at y [52,62], labels at baseline 61 (SPEC §11.1) » | « legend swatches 10×10 at y [52,62], labels at baseline 61; an entry is its swatch then its label; the row is laid out from x 696 in true metrics (SPEC §11.1, F-28) » |
| §11 | items 1 to 23 | add items 24 and 25 of §3 above, one line each |

## 5. Expected measures

### 5.1 Ends, in the end's local frame, units for the 3.5 stroke

Specifier's scan (grid 0.025, Chromium 153). « Front » is x1, the painted point furthest towards the node: 0 is the contact point, a positive value is paint beyond it.

| End word | SPEC envelope | HEAD: envelope, front | Round 5: envelope, front |
|---|---|---|---|
| `arrow` | 14.8 × 12.4 | 14.80 × 12.40, 0.00 | unchanged |
| `arrow-open` | 12.95 × 12.95 | 15.05 × 15.00, +1.05 | 12.95 × 12.90, 0.00 |
| `arrow-open-sm` | 10.15 × 10.15 | 12.25 × 12.20, +1.05 | 10.15 × 10.10, 0.00 |
| `arrow-half-open` | 12.95 × 6.475 from the axis | 15.05 × 4.27 from the axis, +1.05 | 12.95 × 6.45 from the axis, 0.00 |
| `triangle-hollow` | 15.05 × 15.05 | 18.43 × 18.40, +2.32 | 15.03 × 15.00, −0.03 |
| `diamond-filled` | 16.1 × 10.15 | 16.08 × 10.15, 0.00 | unchanged |
| `diamond-hollow` | 16.1 × 10.15 | 20.00 × 12.60, +1.95 | 16.05 × 10.15, −0.03 |
| `dot-filled` | 9.1 × 9.1 | 9.10 × 9.10, 0.00 | unchanged |

A scan reads up to one grid step short on each side; the round-5 column is inside the ± 0.15 of check 24.

Painted size per plate scale (envelope × s), for the report and for the reviewers:

| End word | s 1 (T-M8) | s 0.62 | s 0.50 | s 0.315 |
|---|---|---|---|---|
| `arrow-open` | 12.95 × 12.95 | 8.03 × 8.03 | 6.48 × 6.48 | 4.08 × 4.08 |
| `arrow-open-sm` | 10.15 × 10.15 | 6.29 × 6.29 | — | 3.20 × 3.20 |
| `arrow-half-open` | 12.95 × 6.475 | — | — | — |
| `triangle-hollow` | 15.05 × 15.05 | 9.33 × 9.33 | 7.53 × 7.53 | 4.74 × 4.74 |
| `diamond-hollow` | 16.1 × 10.15 | 9.98 × 6.29 | — | — |

On the T-M8 raster a reviewer reads these ± 1 px (antialiasing): hollow triangle 15 to 16 px across, hollow diamond 10 to 11, open arrow 13 to 14, small open arrow 10 to 11. In row 2 the hollow diamond is as large as the filled diamond of row 1. On every plate the tip of a hollow triangle and of an open arrow stops on the node outline instead of covering it.

### 5.2 Legend row of `cascade-valeurs`

| Entry | True label width | Slot | Swatch x | Label x | Gap swatch to label |
|---|---|---|---|---|---|
| « Hausse » | 40.6875 | 41 | [526,536] | [540.31,581] | 4.31 |
| « Baisse » | 36.03125 | 37 | [593,603] | [607.97,644] | 4.97 |
| « Total » | 25.359375 | 26 | [656,666] | [670.64,696] | 4.64 |

Row x [526,696], y [52,62]; labels at baseline 61. At HEAD: swatches at x [540,550], [611,621] and [676,686], placed from the `widthOf` estimate, each after its label; the row ends at x 686. If the build host measures other widths, the rule of §2.2 holds and the report gives the measured row; a row that does not end on x 696 stops the plate.

## 6. Exit criteria

1. `node build-rd03.cjs` exits 0 with 19 plates, and « determinism: 19/19 ».
2. Checks 1 to 25 pass. The report gives the negative tests of §3.
3. Five plates keep their bytes. No line of §2 changes a pixel of them: a different hash means an unwanted change and stops the round.

| File | sha256 |
|---|---|
| `a01-large-statuts.png` | `79bace3e0889b7f7fa91596919e1f9713ee0fe0595a4599dd0cf93cdd51fc364` |
| `a01-large-statuts-sombre.png` | `2748ab0ca16248df1526c814e7b93bf606fd9f62f994458fb1ad21be019402fa` |
| `bpmn-complet.png` | `950876e07d35a4c280a228deb8f8c471066fc7f91b4c2a07dfcfb80eb5012162` |
| `bpmn-complet-sombre.png` | `742cb40fa065e7be7e577f840842cfac5238e0c63d58cd483f50eda0543628af` |
| `sankey.png` | `2ec41f8e78d548ae2f79802dc1b46d55a35c0402df300cb2acf42971ad0f8e1f` |

4. The 14 other plates change: the 13 of B-17 and `cascade-valeurs`. On the 13, only the open and hollow ends and the last units of their link line differ; every element, label, pill, legend frame and plate size is unchanged. The freeze that `ROUND-4.md` (§5, item 3) put on the two `archimate-imbrication` plates ends: their hollow diamond changes, nothing else.
5. `plates.manifest.json` has 19 entries; `blocked.json` is absent.
6. `.rd-03-plates-report.md` gains a « Round 5 » section: one line per item B-17 to B-20 (done, with the check that proves it, or stopped, with the measured value); the table of check 24 (per plate and per end word: envelope in units, painted size in px, front); the measured legend row of T-M5; the 19 sha256; the negative tests; the list of files changed.
7. Not to do: no change to `len` or `wid` of an end other than `arrow-half-open`; no change to `bpmn.cjs`, to the T-M1 border (owner question 7) or to the narrow-plate strokes (F-19); no change to the text rendering; no new legend entry, element or label; no move of the T-M5 legend row in y.
