# Drawing recipe for the missing-target plates (lot RD-03)

Status: PROPOSED, 07/12/2026. For the plate builder. What to draw is in `../missing-targets/SPEC.md`; this file says how. When the two disagree, stop and report (PLAN §7.6): do not choose.

The recipe is deterministic: same commit, same inputs, same bytes. It adds no layout engine. Every position comes from SPEC; the recipe only turns ports into polylines and specs into SVG.

## 1. Files

Copy, unchanged, from `scratchpad/dossier-vs-archify/revision/` into this directory:

| File | Use |
|---|---|
| `draw.cjs` | `text`, `rect`, `path`, `pill`, `widthOf`, `glyph`, `esc`, `wrapper` |
| `browser.cjs`, `render.cjs` | headless Chromium capture |
| `png.cjs` | `optimize`, palette and transparency pass |

Do not copy `cases.cjs` (it reads staged case content). `atelier.cjs` and `plates.cjs` are reference reading only.

Add these files here, CommonJS, Node only (no Python, no new dependency):

| File | Exports |
|---|---|
| `tokens.cjs` | `loadRoles(theme)` (§2) |
| `r7.cjs` | `world`, `link`, `end`, `pillR7`, `cardOrigin`, `zone`, `legend` (§5, §6) |
| `archimate.cjs` | `amCard`, `amContainer`, `band`, `junction`, `stub` (§7) |
| `bpmn.cjs` | `pool`, `lane`, `task`, `event`, `gateway`, `seqFlow`, `msgFlow` (§8) |
| `charts.cjs` | `waterfall`, `sankey` (§9) |
| `plates-rd03.cjs` | one function per plate file, data copied from SPEC |
| `build-rd03.cjs` | renders the 19 plates, runs the checks, writes the manifest |

Outputs: `../missing-targets/plates/<name>.png`, `../missing-targets/plates/plates.manifest.json`, `../missing-targets/plates/typography.json`. Nothing is written anywhere else. Nothing under `/tmp`.

## 2. Colour: token roles only

`loadRoles(theme)` imports the built tokens package of the same commit (`packages/tokens/dist/index.js`; for dark, `packages/tokens/dist/component.dark.js` and `packages/tokens/dist/semantic.dark.js`). It returns the map below. Token strings are passed to the SVG as they are (hex, `oklch()`, `color-mix()`); Chromium resolves them. A helper never contains a colour literal.

Stop condition: `component.diagramScene` or `component.diagramArchimate` is undefined (stale `dist/`). Rebuild the tokens package; do not type values by hand.

| Role | Light source | Dark source |
|---|---|---|
| `page` | `semantic.surface.default` | same path, dark tree |
| `text`, `textSecondary` | `semantic.text.primary`, `semantic.text.secondary` | same |
| `rule` | `semantic.border.subtle` | same |
| `card.surface`, `card.border`, `card.text`, `card.secondaryText`, `card.rule` | `component.diagramCard.*` | same |
| `zone.surface1`, `zone.surface2`, `zone.border` | `component.diagramZone.*` | same |
| `link` | `component.diagramScene.linkStroke` | same |
| `label.surface`, `label.border`, `label.text` | `component.diagramScene.labelSurface`, `labelBorder`, `labelText` | `semantic.surface.raised`, `semantic.border.strong`, `semantic.text.primary` (SPEC F-4) |
| `status.new.fill` | `component.diagramTone.primary.zoneSurface` | same |
| `status.new.accent` | `component.diagramTone.primary.accent` | same |
| `status.third.fill` | `color-mix(in srgb, <semantic.text.secondary> 20%, <diagramCard.surface>)` | same formula, dark values |
| `status.third.border` | `semantic.text.secondary` | same |
| `am.<layer>.fill`, `.border`, `.text`, `.icon` | `component.diagramArchimate.<layer>Fill`, `Border`, `Text`, `Icon` | same |
| `am.grouping.fill`, `.tabFill`, `.border`, `.text` | `component.diagramArchimate.grouping*` | same |
| `am.junction.fill`, `.border` | `component.diagramArchimate.junction*` | same |
| `bpmn.stroke` | `component.diagramScene.flowStroke` | same |
| `bpmn.fill` | `semantic.surface.subtle` | same |
| `bpmn.laneBorder` | `semantic.border.strong` | same |
| `chart.increase`, `.decrease`, `.total` | `semantic.feedback.success`, `semantic.feedback.error`, `semantic.data.category1` | — (light only) |
| `chart.category[1..8]` | `semantic.data.category1…8` | — |
| `chart.grid`, `chart.connector` | `semantic.border.subtle`, `semantic.border.strong` | — |

Layers used: `business`, `application`, `technology`, `motivation`, `strategy`, `implementation`. The `status.*` roles are the proposed values of the future `diagramStatus` tokens; when those tokens exist, read them instead and report any difference.

Numbers also come from tokens, read once in `tokens.cjs`: link width (`diagramScene.linkStrokeWidth`), dashes (`linkDashDashed`, `linkDashDotted`), elbow radius (`edgeCornerRadius`), label size (`edgeLabelFontSize`), label padding, card metrics (`diagramCard`, `diagramCardCompact`), zone metrics (`diagramZone`), ArchiMate metrics (`diagramArchimate`). The values quoted below are the 07/12 readings, given so a wrong read is noticed.

## 3. Text

- Font: `font-family="Arial, sans-serif"`, as every T-recipe plate. Declared exception to « tokens only » (SPEC F-14).
- Weights 400 and 700 only. Uppercase strings are stored uppercase in the plate data, never transformed by CSS. Letter-spacing 0.04em on kickers and badges.
- Width estimate: `widthOf(s, px)` from `draw.cjs`; × 1.06 for weight 700; + `0.04 · px` per character when letter-spaced.
- No automatic wrap. A line array comes from SPEC. Baselines come from SPEC.
- After render, for every `<text>`: `getComputedTextLength()` ≤ its slot width (slot passed as `data-slot`). A failure stops the build.

## 4. Plate frame

| Class | SVG size | Heading | Content transform |
|---|---|---|---|
| Wide r7 | 1440×810 | 20 px / 700 at x 20, baseline 30 | `translate(tx ty) scale(s)` from SPEC |
| Narrow r7 | 372×H | 16 px / 700 at x 8, baseline 26 | `translate(8.34 44) scale(0.315)` |
| 720 plates | 720×H | 19 px / 700 at x 16, baseline 30; 1 px rule at y 44 | r7 panels: transform from SPEC; others: none |

Heading text: T-M1 « Architecture — atelier de prêt »; T-M2 « ArchiMate — qui sert qui »; T-M3 « ArchiMate — ce qui est exposé, à qui »; T-M4 « ArchiMate — de la motivation à la migration »; T-M8 « ArchiMate — les relations »; T-M9 « ArchiMate — emboîtement »; T-M10 « BPMN — demande de prêt »; T-M5 and T-M6 per SPEC §11. Heading colour `text`.

`wrapper(w, h, body, page)` paints one `page` rectangle first. `world(tx, ty, s, body)` wraps the figure in the transform. Inside it every number is a world unit; no helper multiplies by `s`.

## 5. r7 primitives (`r7.cjs`)

**`link(points, opts)`** — `opts = {dash: 'solid'|'dashed'|'dotted', start, end, under}`.
1. `points` is the orthogonal polyline. Build it with `route(from, to, via)`: start at the source port, apply each via-track in order (`x=` moves horizontally, `y=` vertically), then close with one last turn so the final segment is perpendicular to the target side.
2. Shorten the first and last segment by the pullback of their end (§6).
3. Path: straight segments joined by quarter arcs of radius `min(16, half of each adjacent segment)`.
4. `stroke=link`, `stroke-width=3.5`, `fill=none`, `stroke-linecap=butt`, `stroke-linejoin=round`, dash `none` / `8 6` / `2 5`.
5. Draw the ends (§6) after the path, the pill last.

**`pillR7(cx, cy, s)`** — width `ceil(widthOf(s, 18)) + 30`, height 30, radius 15, fill `label.surface`, 1-unit border `label.border`, text 18 / 400 `label.text`, centred, baseline `cy + 6.5`. Default centre = midpoint of the segment named in SPEC.

**`cardOrigin(x, y, spec)`** — the 352×198 card of SPEC §3.1. Paint order: frame (fill, then border with the status dash), accent bar, glyph, kicker, badge, title, description lines, rule, origin. The glyph is `glyph(kind, …)` of `draw.cjs` scaled to fit 52×52, stroke in the status border colour. Dashed border: `stroke-dasharray="4 5"`, path starting at the top-left corner, clockwise.

**`zone(box, level, header)`** — fill `zone.surface1` (level 0) or `zone.surface2` (level 1), border 1.5 `zone.border`, header texts and rule per SPEC §3.2.

**`legend(box, title, sections)`** — fill `card.surface`, border 1 `zone.border`, padding 16. Title 24 / 700 baseline +38. Section title 22 / 400 uppercase, `textSecondary`, 36 pitch. Entry pitch 40: swatch box 56×28 at x +16, label 24 / 400 at x +100 (84 after the swatch box's left edge), baseline at swatch centre + 8. Swatch forms, narrow columns and frame height: SPEC §4. A swatch never takes its fill from its border role. 12 between sections. Narrow plates: sections side by side as SPEC says.

## 6. Ends, in world units for the 3.5 stroke

The contact point sits on the node edge. Length × width is the painted envelope of the end, outline included; its front is on the contact point and nothing is painted beyond it (SPEC §2, §8, F-27). Paths: SPEC §8. The axis is the last segment. `under` = fill of the surface below the end (page, zone, band, container or legend frame): the innermost one that contains the middle of the end (SPEC §4).

| End word | Shape | Length × width | Paint | Pullback |
|---|---|---|---|---|
| `arrow` | closed triangle | 14.8 × 12.4 | fill `link` | 13.5 |
| `arrow-open` | two strokes meeting 1.05 behind the contact point, path 10.85 × 10.85 | 12.95 × 12.95 | stroke `link` 2.1, round caps and join, no fill | 0 |
| `arrow-open-sm` | two strokes meeting 1.05 behind the contact point, path 8.05 × 8.05 | 10.15 × 10.15 | stroke 2.1, round caps and join, no fill | 0 |
| `arrow-half-open` | the first stroke of `arrow-open`, on the left of the travel direction | 12.95 × 6.475, width from the link axis | stroke 2.1, round caps | 0 |
| `triangle-hollow` | closed triangle, path 11.652 × 11.652 with its tip 2.348 behind the contact point | 15.05 × 15.05 | fill `under`, stroke 2.1, miter join | 14 |
| `diamond-filled` | rhombus, long axis on the line | 16.1 × 10.15 | fill `link` | 16.1 |
| `diamond-hollow` | rhombus, path 12.162 × 7.668 centred 8.05 behind the contact point | 16.1 × 10.15 | fill `under`, stroke 2.1, miter join | 14.131 |
| `dot-filled` | disc touching the node | Ø 9.1 | fill `link` | 9.1 |
| `none` | — | — | — | 0 |

Relation → line and ends: read the M-00 table of the referential. Access: `read` and `read-write` put `arrow-open-sm` at the source; `write` and `read-write` put it at the target. On the specimen plate (scale 1) the same numbers are painted px.

Rule H-5 is checked at build: end length ≤ one third of the straight part of its segment.

## 7. ArchiMate primitives (`archimate.cjs`)

Silhouette and icon are never typed. For a concept id, read `[shape, icon]` from `NODE_VISUALS` (`packages/diagram-core`, profile `archimate2-notation`) and the mark path from `archimateTypeIconPath(icon)` (`packages/diagram-canvas`, `presentation/archimate-symbols`), both from the built packages of the same commit. The SPEC §4 table is the cross-check; a mismatch stops the build.

Silhouette paths for a `w × h` box (constants from `diagramArchimate` and `presentation/archimate.ts`):

| Shape | Path |
|---|---|
| `rect-square` | rectangle |
| `rect-rounded` | rectangle, radius 14 (18 for a service) |
| `rect-top-band` | rectangle + `M0 16 H w` |
| `rect-dogear` | `M0 0 H w−16 L w 16 V h H 0 Z` + `M w−16 0 V 16 H w` |
| `rect-chamfered` | `M10 0 H w−10 L w 10 V h−10 L w−10 h H 10 L 0 h−10 V 10 Z` |
| `box-3d` | `M0 10 L10 0 H w V h−10 L w−10 h H 0 Z` + `M0 10 H w−10 L w 0 M w−10 10 V h` |
| `rect-wave` | `M0 0 H w V h−6 Q .75w h−18, .5w h−6 Q .25w h+6, 0 h−6 Z` (SPEC §4: crest at .75w, trough at .25w on the box bottom, bounding box w × h, port `S` at (w/2, h−6)) |
| `frame-dashed-tab` | dashed `8 5` rectangle + tab |
| `circle-junction` | circle Ø 20 |

**`amCard(x, y, concept, title[], body[])`** — 460×200. Outline 2 in `am.<layer>.border`, fill `am.<layer>.fill`; a gap adds dash `6 4`. Mark: `<g transform="translate(16 8) scale(4.375)">`, path stroke 1.25 in `am.<layer>.icon`, no fill, round caps. Kicker = the French concept name, uppercase. Text positions and silhouette insets per SPEC §4. Text colour `am.<layer>.text`.

**`amContainer(box, concept, title, bodyLine)`** — same outline and fill at the given box; header as the top 144 of a card with one description line; children are drawn by the caller.

**`band(box, title, subtitle)`** — SPEC §4 « Layer band »; colours `am.grouping.*`.

**`junction(cx, cy, kind)`** — `or`: fill `am.junction.fill`, stroke `am.junction.border` 2.5. `and`: fill `am.junction.border`.

**`stub(x, y, concept, name)`** — 232×48 specimen element of SPEC §8; mark at scale 1. A grouping stub has its tab (SPEC §8).

## 8. BPMN primitives (`bpmn.cjs`)

Painted px. All strokes `bpmn.stroke`.

- `pool`, `lane`: 1.5 border `bpmn.laneBorder`; header band fill `bpmn.fill`; header text rotated −90°, centred in the band. Pool header band x [16,44]. Lanes start at x 44; lane header bands x [44,72]. A lane never covers the pool header (SPEC §10).
- `task`: 104×56, radius 10, fill `bpmn.fill`, stroke 1.5, text 12 px centred, line pitch 15.
- `event(kind)`: circle r 15, fill `page`; stroke 1.5 (start) or 3 (end); caption 11 px centred 14 px under the circle.
- `gateway`: rhombus with its vertices at centre ± 18 on the two axes (bounding box 36×36, not a 36×36 square turned by 45°), fill `page`, stroke 1.5; `X` = two 2.5 px strokes, (−6,−6) to (6,6) and (−6,6) to (6,−6), in one path.
- `seqFlow(points)`: stroke 1.5, elbow radius 6, filled head 7 long × 6.4 wide, pullback 6.
- `msgFlow(points)`: stroke 1.5, dash `6 4`; source circle r 3.5, fill `page`, stroke 1.5; target triangle 8 × 7, fill `page`, stroke 1.5, pullback 8.
- Message labels: `pill` of `draw.cjs` (13 px, height 22) with the `label.*` roles. « oui » and « non »: plain text, `textSecondary`.

## 9. Chart primitives (`charts.cjs`)

Painted px, light roles.

- `waterfall(data)`: grid lines `chart.grid` 1 px at each tick; tick and category labels 11 px `textSecondary`; bars per SPEC with `chart.total`, `chart.increase`, `chart.decrease`; connectors `chart.connector` 1 px; value labels 12 px / 700 `text`; legend swatches 10×10 at y [52,62], labels at baseline 61; an entry is its swatch then its label; the row is laid out from x 696 in true metrics (SPEC §11.1, F-28).
- `sankey(data)`: nodes 16 px wide in `chart.category[n]`; a band is a closed path between two node faces with cubic curves whose control points sit at mid-distance, fill = source colour, `fill-opacity` 0.38; labels 12 px `textSecondary`. The six bands are those of the SPEC §11.2 table.

## 10. Render and compact

1. Build the SVG string; write nothing intermediate to disk.
2. Chromium via `browser.cjs`: device scale factor 1, light colour scheme, reduced motion, network aborted. Viewport = plate width + 100 by plate height + 100.
3. `locator('body > svg').screenshot()`.
4. `compact()` as in `render.cjs`: ffmpeg palette (`max_colors=60`, no dither), then `png.cjs optimize`. Light plates: page pixels (min channel ≥ 252) become transparent. Dark plates stay opaque.
5. If the palette pass moves any flat fill by more than 2/255 on a channel, rerun that plate with `max_colors=128` and record it in the manifest.

## 11. Checks (the build fails on any)

1. Plate size equals the SPEC inventory.
2. Text fit (§3) and no clipped text.
3. Painted font ≥ 10.999 px on specimen, BPMN and chart plates. r7 plates are exempt; their painted sizes are written to `typography.json`.
4. H-5 on every end; minimum segment lengths (first and last ≥ 16 + end length, inner ≥ 32).
5. L-3 and L-4: each pill ≥ 4 painted px from every node, pill, foreign segment, tab and end base.
6. No segment crosses a node that is not its source, target or their container.
7. No colour literal in the plate SVG other than values read by `tokens.cjs` (grep on the generated string against the role map).
8. Two consecutive runs give the same `sha256` for every file.
9. The strings of the plate data contain none of the forbidden content markers used by the repository guards, and no name that is not in SPEC.
10. Silhouette bounding box = element box, ± 1 unit (measured on the page, `getBBox()`).
11. Every text and every swatch of a legend is inside its frame minus 16, ± 1 unit, the legend title and the section titles included (measured on the page, `getBBox()`).
12. Each plate SVG parses as XML (`DOMParser`, `image/svg+xml`, no `parsererror`), and no attribute value contains `NaN`, `undefined`, `Infinity` or `null` (generated string and page).
13. Each legend swatch matches its kind: status, layer and composition have a fill equal to the fill role, a stroke equal to the border role, the two different, stroke width 2; « Nouveau » has a dash array; a junction swatch is a circle of radius 10 and the two junction fills differ; a composition swatch holds two rectangles (generated SVG, against the role map).
14. End contact: for each link end, the distance between `data-p0` / `data-p1` and the painted outline of its node is ≤ 1 px; the outline is sampled with `getPointAtLength` every 0.5 unit and compared in screen space (`getScreenCTM`) (page).
15. Each gateway: bounding box 36 × 36 ± 0.5 centred on the SPEC centre; marker path with exactly two sub-paths and a bounding box 12 × 12 ± 0.5 on the same centre (page, `getBBox()`).
16. No hidden text: for every `<text>`, `document.elementFromPoint` at the centre of its bounding rectangle returns that text or one of its `tspan`. On T-M10: three `data-header` bands at (16,172) 28 × 280, (44,172) 28 × 140, (44,312) 28 × 140, ± 0.5 (page).
17. Sankey: six `data-band` paths, each with a bounding box equal to the union of its two SPEC ranges, ± 0.5 (an empty box fails); at each node the outgoing thicknesses sum to the node height, and so do the incoming ones (page, `getBBox()`, and plate data).
18. Each grouping (band or stub) has one `data-tab` rectangle at the frame's top-left corner, 128 high on a band and 24 high on a stub, ± 0.5, and its kind label lies inside the tab (page, `getBBox()`).
19. Each hollow end (`triangle-hollow`, `diamond-hollow`) is filled with the fill of the innermost surface that contains the middle of the end: legend frame (`card.surface`), container (its layer fill), band (grouping fill), zone (its surface), else page (plate geometry).
20. Painted strokes: `paintedLink` (link path) and `paintedBorder` (element outline: card frame or silhouette) = stroke width × painted scale, written to `typography.json`; `paintedLink / paintedBorder` = 1.75 ± 5 %; `paintedLink` ≥ 1.25 px when the plate scale is ≥ 0.357; `paintedLink` ≤ 5 px on every plate (page, computed stroke width and `getScreenCTM`).
21. 720-wide plates: the bounding rectangle of `data-body` starts at y ≥ 44.5 (page).
22. T-M8: each of the 15 captions is one `<text>` at x 16 holding two `<tspan>` (generated SVG).
23. Directory equals manifest, after the files are written and re-read from disk: every PNG of `plates/` has one manifest entry with its `sha256` and `size`; every entry has its file; a stopped plate has no PNG; with nothing stopped there are 19 entries and no `blocked.json` (disk).
24. End envelope: for each `[data-end]` group, the painted child — a point is painted when the child has a fill and `isPointInFill` is true, or a stroke and `isPointInStroke` is true — is scanned in the group's own user space, grid step ≤ 0.05 unit over x [−(len + 6), 6] and y [−(wid + 6), wid + 6]. With x0, x1, y0, y1 the extremes of the painted points: (a) x1 − x0 = `len` ± 0.15; (b) y1 − y0 = `wid` ± 0.15, and for `arrow-half-open` −y0 = `wid` ± 0.15 with y1 ≤ 1.75; (c) −0.15 ≤ x1 ≤ 0.05, the front on the contact point; (d) every word but `arrow-half-open`: |y0 + y1| ≤ 0.1. `len` and `wid` are the values of SPEC §8, typed in the check, not read from `ENDS`. Two ends of one word on one plate have the same child markup but for the fill (H-3): one scan per word and per plate is enough when the check asserts that; the painted size (extent × the scale of `getScreenCTM()`) of each word is written to the report (page, `isPointInFill`, `isPointInStroke`, `getScreenCTM`; SPEC §2, §8, F-27; M-2, H-0, H-3, H-6).
25. T-M5 legend row: one `data-chart-legend` group, its bounding box with its right edge at 696 ± 0.5 and its left edge ≥ 56, lying between y 45 and y 72; three `data-chart-entry` groups, « Hausse », « Baisse », « Total » by increasing x; in each, one `rect` 10 × 10 at a whole x, y [52,62] ± 0.5, then one `text` at baseline 61, the label's left edge 4 to 5 px after the swatch's right edge (± 0.5); between two entries, 12 ± 0.5 from a label's right edge to the next swatch (page, `getBBox()`, no stroke on these elements; SPEC §11.1, F-28).

## 12. Manifest

`plates.manifest.json`: one entry per file, sorted by file name.

```json
{"file":"plates/archimate-couches.png","sha256":"…","size":0,"family":"M-08","anchor":"source-archimate-couches","target":"T-M2","theme":"light","width":1440,"height":810,"scale":0.62,"status":"proposed","tokensCommit":"…","palette":60}
```

`file`, `sha256`, `size`, `family`, `anchor` use the format of `targets.manifest.json`, so a validated entry is moved without rewriting. A sibling `roles.<theme>.json` records the resolved value of every role of §2. `plates/` holds exactly the PNG files of the manifest. A stopped plate has no PNG there. The manifest is checked against the files re-read from disk.

## 13. What the builder never does

- Change a label, a name, a break, a position or a size given by SPEC.
- Add an element, a pill, a legend entry or a decoration that SPEC does not list.
- Type a colour, a silhouette or an icon path by hand.
- Paint « cible proposée, non validée » in a plate.
- Write to `targets/` or to `targets.manifest.json`; commit; push.

When a check fails and the cause is in SPEC (a text that does not fit, a clearance that cannot hold), report the measured value and stop that plate. The specifier corrects SPEC.
