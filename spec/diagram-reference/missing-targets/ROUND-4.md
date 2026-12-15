# RD-03 plates — round 4 build list

Date: 08/12/2026. Author: the specifier, after the stop rule (plan §7.6, three failed rounds). For the plate builder.
Baseline: branch `rd-00-diagram-reference`, commit `5a416b1e2`. Every « at HEAD » statement below was checked on that commit: on the 19 PNG files, on the recipe code and on the generated SVG.

What to draw is in `SPEC.md` (revised 08/12: F-18 to F-26). This file says what is wrong today and what the build must prove. Where it quotes a number, `SPEC.md` is the reference.

## 0. Rules of this round

- You may edit: `spec/diagram-reference/recipe/*.cjs`; `spec/diagram-reference/recipe/RECIPE.md`, only the lines listed in §4; the files of `spec/diagram-reference/missing-targets/plates/`; `.rd-03-plates-report.md` (append a « Round 4 » section).
- You may not edit `SPEC.md`, `ROUND-4.md`, `DT-questions.md`, `REFERENTIEL.md`, `targets/`, `targets.manifest.json`.
- RECIPE §13 holds: no label, name, break, position or size of SPEC is changed. A check that fails because of SPEC is reported with its measured value and stops that plate.
- No Python. Nothing under `/tmp`. Never read `.env`. No commit, no push.
- Do §4 first (RECIPE text), then §2 (defects), then §3 (checks), then §5 (exit).

## 1. Sorting of the findings

Class: **S** = specification (contradiction or missing decision, resolved in `SPEC.md`), **B** = builder defect (recipe code), **S+B** = both, **O** = open at the owner, **—** = no action. Source: R = review of the 19 plates, C = conductor's look, P = plates report, X = specifier's own look.

| # | Finding | Source | State at HEAD | Class | Where it goes |
|---|---|---|---|---|---|
| 1 | 11 of 19 sha256 differ from the manifest | R | Not reproduced: 17 entries, 17 files equal (sha256 and size). The review read round-3 files against the round-2 manifest. What remains: 2 stale PNG without entry | B | B-15, check 23 |
| 2 | T-M1: existing border 2.56:1 light, 2.33:1 dark, under 3:1 (K-5) | R | Confirmed; the value is the default card border token | O | SPEC F-20, owner question 7. No build action |
| 3 | T-M1: legend entries are flat colours, no dash for « Nouveau » | R | Confirmed | S+B | SPEC F-18; B-01 |
| 4 | T-M1: card 352×198 against the referential's 352×154 | R | As specified | S | SPEC F-1, owner question 1 (already asked). No build action |
| 5 | Layer swatches painted in the flat border colour | R | Confirmed on the 9 ArchiMate plates that have a legend | B | B-01 |
| 6 | Wide T-M2 legend ends at y 375 px instead of 358; wide T-M3 at 445 instead of 427 | R | The frames are 494 and 534 units, which is SPEC since F-16 (374.6 px, 444.1 px) | S | SPEC F-16, already resolved. No build action |
| 7 | Narrow plates: link 1.10 px, under 1.25 px (S-2) | R | As specified | S | SPEC F-19: plates unchanged, strokes reported. B-16 |
| 8 | T-M3: « Composition (emboîtée) » entry is a flat rectangle | R | Confirmed, wide and narrow | S+B | SPEC F-18; B-02 |
| 9 | Wide T-M4: capabilities and work packages drawn as large broken arcs, overflowing the bands, links detached | R, C | The two files are round-2 bytes: the plate was stopped in round 3. The arc code is fixed since `cf31b0816` | B | B-05 |
| 10 | T-M4: « ou » and « et » are two identical rectangles | R | Confirmed, wide and narrow | S+B | SPEC F-18; B-03 |
| 11 | Wide T-M4: last entry « et » outside the legend frame | R, C | Stale files; frame resolved by F-16 (606) | S | B-05 |
| 12 | Narrow T-M4: wave bottoms malformed (almost straight, with a spur) | R | Confirmed pixel by pixel on « Casier opérationnel » | S+B | SPEC F-21; B-04 |
| 13 | T-M8: grouping stub without its tab | R | Confirmed | S+B | SPEC F-23; B-06 |
| 14 | T-M10: gateway marker is `\`, not `X` | R | Confirmed: malformed `d` attribute | B | B-08 |
| 15 | T-M10: gateways about 51 px across; flow heads enter them | R | Confirmed: 50.9 px | S+B | SPEC F-22; B-07 |
| 16 | T-M10: pool header « Atelier de prêt » missing | R | Confirmed: the lanes cover it | S+B | SPEC F-22; B-09 |
| 17 | T-M6: the six bands are absent | R | Confirmed: `NaN` in every band path | B | SPEC F-25 (table added); B-10 |
| 18 | Rounded silhouettes drawn as broken arcs | C | Fixed in round 3 on 9 plates; still on the stale wide T-M4 pair | B | B-05 |
| 19 | Legends clipping their last entry | C | Fixed in round 3 (T-M2, T-M3 wide); T-M4 wide by F-16 | S | B-05 |
| 20 | Narrow T-M4: section title « JONCTIONS » runs into the right padding (F-17) | P | Confirmed by computation | S+B | SPEC F-24; B-11 |
| 21 | Legend specimen « Réalisation »: hollow triangle filled with the page colour inside the legend | X | Visible on the three dark wide plates | B | B-12 |
| 22 | T-M8: uneven gap between a caption's name and its tail | X | Confirmed: under 3 px on row 1, 23 px on row 9 | S+B | SPEC F-23; B-13 |
| 23 | T-M5: legend row straddles the heading rule | X | Confirmed: row at y [42,52], rule at y 44 | S+B | SPEC F-26; B-14 |
| 24 | Wave port `S` off the outline | X | 6 units off with the RECIPE §7 path | S | SPEC F-21; B-04 |
| 25 | Colour fringes on small text (« oui », « non », Sankey values) | X | Sub-pixel antialiasing, identical on the validated plates | — | No action. Do not change the text rendering |
| 26 | T-M9 (2 plates): conformant | R | Confirmed | — | Frozen: bytes must not change (§5) |

## 2. Build list

One line per defect. « Rule » names the SPEC section and the referential rule. « Cause » is what the code does at HEAD.

| # | Plates | Rule | Defect and cause at HEAD | Expected result |
|---|---|---|---|---|
| B-01 | `a01-large-statuts` ×2, `archimate-couches` ×3, `archimate-exposition` ×3, `archimate-trajectoire` ×3 | SPEC §4 swatch forms (status, layer), §3.5; K-3, K-4, AM-5 | Swatches are flat in the border colour. `entryPaint` (`r7.cjs`) splits the paint string on its bar separator and skips the first part (`const [, fill, stroke] = …`): `fill` gets the border colour, `stroke` is `undefined`, and the SVG carries `stroke="undefined"` | Status and layer swatch = rectangle x [1,55], y [1,27] of the swatch box, fill = the fill role, border 2 in the border role; « Nouveau » dashed `4 5`. Replace the paint string by an object `{kind, fill, border, dash}` |
| B-02 | `archimate-exposition` ×3 | SPEC §4 composition swatch, §6.1; AM-5 | Flat rectangle, same cause; the outer frame is dashed `8 5` and the inner one 36 × 16 | Outer rectangle x [1,55], y [1,27]; inner rectangle x [10,46], y [10,22]; both application fill, border 2 application border, solid |
| B-03 | `archimate-trajectoire` ×3 | SPEC §4 junction swatch, §7.1; AM-5, AM-8 | « ou » and « et » are declared as rectangle swatches: two identical rectangles | Two circles Ø 20, centre (28,14) of the swatch box: « ou » = junction fill with junction border 2.5; « et » = filled with the junction border colour. Same paint as `junction()` |
| B-04 | `archimate-trajectoire` ×3 | SPEC §4 wave bottom, §7.2, §7.3; AM-1, H-6 | `rect-wave` (`archimate.cjs`) is two cubics tuned to fill the bounding box: the edge is almost straight and ends in a spur (« Casier opérationnel », « Casiers manquants »). `portOf` gives `S` = (w/2, h) | Path `M0 0 H w V h−6 Q .75w h−18, .5w h−6 Q .25w h+6, 0 h−6 Z` (depth 12; stub 6). `portOf` gives `S` = (w/2, h − 6) on a wave-bottom node. Wide i8 starts at (2166, 1154). Narrow i3 ends at (882, 1950). No element moves |
| B-05 | `archimate-trajectoire`, `archimate-trajectoire-sombre` | SPEC §7.2, §7.4 (F-16); AM-1 | Both files are round-2 bytes (broken arcs, legend frame 555 clipping « et »). `BLOCKED` (`plates-rd03.cjs`) still lists them; `tM4Wide` gives the legend `h: 555` | Legend box `{x: 2460, y: 0, w: 380, h: 606}`. `BLOCKED` emptied. Both plates rendered: « Retrait en libre-service », « Guichet du soir », « Poser les casiers », « Former les agents » are 460 × 200 rounded rectangles, radius 14, inside their band; nine legend entries inside the frame |
| B-06 | `archimate-relations` ×2 | SPEC §8 grouping stub (F-23); AM-1, M-00 | Row 10, target stub: dashed rectangle without tab. `stub` (`archimate.cjs`) paints a plain `rect` for `frame-dashed-tab`, with the kind label at x 30 | Dashed `8 5` frame 232 × 48 plus a tab x [0, T], y [0,24], T = 16 + true width of « REGROUPEMENT » (11 px, 0.04em) rounded up; tab = grouping tab fill, solid border 2. Kind label at x 8, baseline 17, inside the tab. Name at x 8, baseline 37 |
| B-07 | `bpmn-complet` ×2 | SPEC §10 gateway (F-22); BP-1, BP-2, H-6 | `gateway` (`bpmn.cjs`) turns a 36 × 36 square by 45°: the rhombus is 50.9 across. The flows stop on centre ± 18, so the heads of f3, f6 and f7 are inside it and « oui » is 1.5 px from its edge | Rhombus drawn from its four vertices, centre ± 18 on the two axes, no rotated square: G1 (272,382) (290,364) (308,382) (290,400); G2 (472,242) (490,224) (508,242) (490,260). Fill page, stroke 1.5. Flow coordinates unchanged |
| B-08 | `bpmn-complet` ×2 | SPEC §10 marker (F-22); BP-1 | Marker is `\`. The string closes the `d` attribute after the first stroke (`…L296 388" M284 388 L296 376" fill=…`): the second stroke is lost and the element is malformed | One path, one `d`: `M cx−6 cy−6 L cx+6 cy+6 M cx−6 cy+6 L cx+6 cy−6`, stroke 2.5. `X` visible in G1 and in G2 |
| B-09 | `bpmn-complet` ×2 | SPEC §10 pool and lanes (F-22); BP-1 | The pool header band and its name « Atelier de prêt » are hidden. `tM10` calls `B.lane` with `x: 16, w: 688`: each lane paints its page fill and its own header over x [16,44] | Lanes `{x: 44, w: 660}`; lane header bands x [44,72]. Pool header band x [16,44], y [172,452], with « Atelier de prêt » (12 px / 700, rotated −90°) visible. Three header bands, three names |
| B-10 | `sankey` | SPEC §11.2 band table (F-25); C-05, CH-1 | No band is painted. `sankey` (`charts.cjs`) maps each link to `{from, to, v}` and then reads `l.value` and `o.value`: every band path holds `NaN` | Six bands with the x extent and the y ranges of the SPEC §11.2 table, fill = source node colour, opacity 0.38, painted before the nodes and the labels |
| B-11 | `archimate-trajectoire-etroit` | SPEC §4 narrow legend columns (F-24) | The third column is sized from « ou » and « et » only (123.33): the section title « JONCTIONS » (135.05) ends 11.72 inside the right padding | Column width = max(section title, 84 + widest entry), spare shared equally. With the 08/12 metrics: columns 249, 255, 140, starting at +16, +265, +520 from the frame's left edge. Every legend text is inside the frame minus 16 |
| B-12 | `archimate-couches-sombre`, `archimate-exposition-sombre`, `archimate-trajectoire-sombre` (visible there); every legend (rule) | SPEC §4 relation swatch and hollow-end rule | `lineEntry` passes `roles.page` as `under`: the hollow triangle of « Réalisation » is filled with the page colour inside the legend | `under` of every legend specimen = `card.surface`, the legend fill |
| B-13 | `archimate-relations` ×2 | SPEC §8 caption (F-23) | `tM8` places the tail at `16 + ceil(widthOf(name) × 1.06)`: an estimate. The gap after « · » goes from under 3 px (row 1) to 23 px (row 9) | One `<text>` at x 16, baseline top + 12, slot 688, holding two `<tspan>`: the name, a space, « · » and a space in 13 px / 700 `text`; then the tail in 12 px / 400 `textSecondary`. Tail wording unchanged |
| B-14 | `cascade-valeurs` | SPEC §11.1 legend row (F-26); CH-1 | Legend swatches at y [42,52] and labels at baseline 51 straddle the heading rule (y 44): `p.y − 30` and `p.y − 21` in `waterfall` | Swatches at y [52,62] (`p.y − 20`), labels at baseline 61 (`p.y − 11`). x unchanged. Nothing else moves |
| B-15 | `plates/`, `plates.manifest.json`, `blocked.json` | RECIPE §12; SPEC §1 | 19 PNG on disk for 17 manifest entries: the wide T-M4 pair is stale (sha256 `3f5d1509…`, `7147e0c9…`), absent from the manifest and listed in `blocked.json` | 19 PNG, 19 entries, each `sha256` and `size` equal to its file re-read from disk. `blocked.json` deleted. From now on a stopped plate has no PNG in `plates/` |
| B-16 | every r7 plate (T-M1, T-M2, T-M3, T-M4, T-M9) and T-M8 | SPEC §2 strokes (F-19); S-1, S-2 | The painted strokes are not reported and S-1, S-2 are not checked | `typography.json` gains `paintedLink` and `paintedBorder` per plate: 2.17 / 1.24 at 0.62; 1.75 / 1.00 at 0.50; 1.10 / 0.63 at 0.315; 3.5 / 2 on T-M8. No plate changes for this line |

## 3. Build checks to add (RECIPE §11)

Rounds 1 to 3 passed every check with these defects in the plates, because the checks read the recipe's own numbers. A new check measures the **rendered page** wherever the table says « page ». Tolerances are painted px unless a unit is given. Each failure names the plate and the measured value, and stops the build.

Hooks to add to the generated SVG, used by the checks and changing no pixel: `data-node="<id>"` on the element that paints the outline of each node (card, silhouette, container, stub, junction, task, event, gateway, pool); `data-link="<id>" data-from="<node id>" data-to="<node id>" data-p0="x y" data-p1="x y"` on each link path, with the two route ends before pullback in the path's own user space; `data-swatch="<kind>"` on each legend swatch group; `data-header="pool|lane"` on each header band; `data-band="<source>><target>"` on each Sankey band; `data-tab` on each grouping tab; `data-body` on the group that holds the figure.

| # | Check | Measured on | Rule | Catches |
|---|---|---|---|---|
| 10 | Silhouette bounding box = element box, ± 1 unit (round 3, kept; write it into RECIPE §11) | page, `getBBox()` | AM-1 | Arcs leaving their box |
| 11 | Every text and every swatch of a legend is inside its frame minus 16, ± 1 unit (round 3 entry check, extended to the legend title and the section titles) | page, `getBBox()` | SPEC §4 | Rows 11, 19, 20 of §1 |
| 12 | Each plate SVG parses as XML (`DOMParser`, `image/svg+xml`, no `parsererror`), and no attribute value contains `NaN`, `undefined`, `Infinity` or `null` | generated string and page | RECIPE §10 | B-01 (`stroke="undefined"`), B-08 (malformed `d`), B-10 (`NaN`) |
| 13 | Each legend swatch matches its kind: status, layer and composition have a fill equal to the fill role, a stroke equal to the border role, the two different, stroke width 2; « Nouveau » has a dash array; a junction swatch is a circle of radius 10 and the two junction fills differ; a composition swatch holds two rectangles | generated SVG, against the role map | SPEC §4 | B-01, B-02, B-03 |
| 14 | End contact: for each link end, the distance between `data-p0` / `data-p1` and the painted outline of its node is ≤ 1 px. Sample the outline with `getPointAtLength` every 0.5 unit and compare in screen space (`getScreenCTM`) | page | H-6 | B-07, B-04 (port), any port off its outline |
| 15 | Each gateway: bounding box 36 × 36 ± 0.5 centred on the SPEC centre; marker path with exactly two sub-paths and a bounding box 12 × 12 ± 0.5 on the same centre | page, `getBBox()` | SPEC §10, BP-1 | B-07, B-08 |
| 16 | No hidden text: for every `<text>`, `document.elementFromPoint` at the centre of its bounding rectangle returns that text (or one of its `tspan`). On T-M10: three `data-header` bands at (16,172) 28 × 280, (44,172) 28 × 140, (44,312) 28 × 140, ± 0.5 | page | X-T2, BP-1 | B-09 |
| 17 | Sankey: six `data-band` paths, each with a bounding box equal to the union of its two SPEC ranges, ± 0.5 (an empty box fails); at each node the outgoing thicknesses sum to the node height, and so do the incoming ones | page, `getBBox()`, and plate data | C-05, CH-1 | B-10 |
| 18 | Each grouping (band or stub) has one `data-tab` rectangle at the frame's top-left corner, 128 high on a band and 24 high on a stub, ± 0.5, and its kind label lies inside the tab | page, `getBBox()` | M-00, AM-1 | B-06 |
| 19 | Each hollow end (`triangle-hollow`, `diamond-hollow`) is filled with the fill of the innermost surface that contains the middle of the end: legend frame (`card.surface`), container (its layer fill), band (grouping fill), zone (its surface), else page | plate geometry | SPEC §4 | B-12 |
| 20 | Painted strokes: `paintedLink` (link path) and `paintedBorder` (element outline: card frame or silhouette) = stroke width × painted scale, written to `typography.json`; `paintedLink / paintedBorder` = 1.75 ± 5 %; `paintedLink` ≥ 1.25 px when the plate scale is ≥ 0.357; `paintedLink` ≤ 5 px on every plate | page, computed stroke width and `getScreenCTM` | S-1, S-2, SPEC F-19 | Row 7 of §1 |
| 21 | 720-wide plates: the bounding rectangle of `data-body` starts at y ≥ 44.5 | page | RECIPE §4 | B-14 |
| 22 | T-M8: each of the 15 captions is one `<text>` at x 16 holding two `<tspan>` | generated SVG | SPEC §8 | B-13 |
| 23 | Directory equals manifest, after the files are written and re-read from disk: every PNG of `plates/` has one manifest entry with its `sha256` and `size`; every entry has its file; a stopped plate has no PNG; with nothing stopped there are 19 entries and no `blocked.json` | disk | RECIPE §12 | B-15 |

For each new check (11 extended, 12 to 23) run one negative test and report its failure message, as round 3 did: put the HEAD defect back, or break one value, and show that the build stops. Check 14 must fail on the HEAD gateway (5.3 px) and on a wave port left at (w/2, h).

## 4. RECIPE.md lines to replace

SPEC and RECIPE must agree before you draw (RECIPE §1). Apply these and nothing else in `RECIPE.md`.

| Place | Text at HEAD | New text |
|---|---|---|
| §5, `legend` | « swatch 56×28 at x +16, label 24 / 400 at x +84, baseline at swatch centre + 8 » | « swatch box 56×28 at x +16, label 24 / 400 at x +100 (84 after the swatch box's left edge), baseline at swatch centre + 8. Swatch forms, narrow columns and frame height: SPEC §4. A swatch never takes its fill from its border role » |
| §6, first paragraph | « (page, zone, band or container), passed by the caller » | « (page, zone, band, container or legend frame): the innermost one that contains the middle of the end (SPEC §4) » |
| §7, row `rect-wave` | `M0 0 H w V h−6 C .75w h+6, .25w h−18, 0 h−6 Z` (stays inside the box) | `M0 0 H w V h−6 Q .75w h−18, .5w h−6 Q .25w h+6, 0 h−6 Z` (SPEC §4: crest at .75w, trough at .25w on the box bottom, bounding box w × h, port `S` at (w/2, h−6)) |
| §7, `stub` | « 232×48 specimen element of SPEC §8; mark at scale 1 » | the same, plus « A grouping stub has its tab (SPEC §8) » |
| §8, `pool`, `lane` | « header text rotated −90°, centred in the band » | the same, plus « Pool header band x [16,44]. Lanes start at x 44; lane header bands x [44,72]. A lane never covers the pool header (SPEC §10) » |
| §8, `gateway` | « 36×36 square rotated 45°, fill `page`, stroke 1.5; `X` = two 2.5 px strokes spanning 12×12 » | « rhombus with its vertices at centre ± 18 on the two axes (bounding box 36×36, not a 36×36 square turned by 45°), fill `page`, stroke 1.5; `X` = two 2.5 px strokes, (−6,−6) to (6,6) and (−6,6) to (6,−6), in one path » |
| §9, `waterfall` | « legend swatches 10×10 » | « legend swatches 10×10 at y [52,62], labels at baseline 61 (SPEC §11.1) » |
| §9, `sankey` | (end of the line) | add « The six bands are those of the SPEC §11.2 table » |
| §11 | items 1 to 9 | add items 10 to 23 of §3 above, one line each |
| §12 | (end of the section) | add « `plates/` holds exactly the PNG files of the manifest. A stopped plate has no PNG there. The manifest is checked against the files re-read from disk » |

## 5. Exit criteria

1. `node build-rd03.cjs` exits 0 with 19 plates, and « determinism: 19/19 ».
2. Checks 1 to 23 pass. The report gives one negative test per new check.
3. `archimate-imbrication.png` keeps sha256 `2902340794cd8e12b68e38b9c3a08d1eeeb00185f323b0d14d9aa9cd0f6fb61e` and `archimate-imbrication-sombre.png` keeps `2a04d0827b66843afcea0452571b98fb6ebdabc19a6a8537c356c5476a2b074d`. No line of §2 touches them: a different hash means an unwanted change and stops the round.
4. The 17 other plates change. The three narrow plates keep their size, their scale and every element position.
5. `plates.manifest.json` has 19 entries; `blocked.json` is absent.
6. `.rd-03-plates-report.md` gains a « Round 4 » section: one line per item B-01 to B-16 (done, with the check that proves it, or stopped, with the measured value); the 19 sha256; the negative tests; the list of files changed.
7. Not to do: no change to the existing border colour of T-M1 (owner question 7); no stroke floor on the narrow plates (F-19); no change to the text rendering (row 25 of §1); no new legend entry, element or label.
