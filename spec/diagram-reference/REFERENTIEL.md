# Diagram reference framework — Sentropic design system

Version 1 · 07/12/2026 · author: Fable 5.2 (design and specification only).
Status: PROPOSED. It becomes normative when the owner validates `.redress/PLAN.md`.
Scope: every diagram family the design system renders or must render. No family is implicit: a family that is not listed here is not allowed in a dossier.

## 0. How to use this document

- **MUST / MUST NOT** are normative. Every rule has an ID. `PLAN.md` cites these IDs in its lots and gates.
- A criterion is checked on the **painted page** (CSS pixels in Chromium, after every transform), never on source constants.
- Authority order when two sources disagree: later owner verbatim > recorded owner answers > target plate > earlier specification. Each such case is written in the entry.
- No client content. A client-derived image is never embedded, copied to the repository or sent to a reviewer. It is referenced by path only.
- Requirement items of 07/12 are written **R1…R10**. Earlier plan lots are prefixed: `AR-` (Archify plan), `CP-` (converged plan r4), `AN-` (ArchiMate), `CE-` (canvas editing / BPMN).

## 1. Sources of truth

| Key | Path | Content |
|---|---|---|
| T | `scratchpad/dossier-vs-archify/static/figures/` | Target plates of the 29/11 « vs Archify » dossier (`diagrammes-cibles-atelier`, owner answered 11×A on 30/11) |
| T-anchors | `scratchpad/dossier-vs-archify/dossier.json` | Source `source-<name>` and citation `voir-<name>` for each plate (byte-equal, checked by sha256) |
| T-recipe | `scratchpad/dossier-vs-archify/revision/{atelier,draw,plates}.cjs` | Exact geometry used to draw the plates; reused to author any missing target |
| OA-30 | `scratchpad/dossier-vs-archify/OWNER-ANSWERS-30-11.yaml` | Owner answers to the 11 questions |
| OA-r4 | `scratchpad/r7-timeline/OWNER-ANSWERS-r4.yaml` | Owner answers of the converged plan r4 |
| REQ | `/home/antoinefa/src/ubuntu/owner-verbatim/2026-12-07-archi-diagram-requirement.md` | R1–R10 |
| R7 | `spec/SPEC_EVOL_DIAGRAM_R7_REQUIREMENTS.md` | r7 card, link, fold and zoom requirements (`REQ-R7-nn`) |
| AM-1 | `scratchpad/archimate-notation/ARCHIMATE-NOTATION-DESIGN.md` | 61 concepts, 11 silhouettes, layer tokens, 11 relations, marker geometry |
| AM-2 | `scratchpad/fable-reassure/archimate/ARCHIMATE-REDESIGN.md` (r2) | Lots AN-L11…AN-L21, decisions D1–D12, three demo dossiers |
| BP-1 | `scratchpad/bpmn-focus/v2/DOSSIER-BPMN-v2.md` | BPMN decisions D1=A, D2, D3=A (owner 28/11) and the 05/12 answers |
| BP-2 | `scratchpad/canvas-editing/DESIGN.md` | BPMN native engine track, parity gates P-A…P-D |
| ADD | `scratchpad/diagram-evo/OWNER-ADDENDA.md` | Dated owner verbatims (30/11, 01/12, 02/12, 04/12, 05/12) |
| BAN | `.redress/owner-images/1.png … 5.png` | The five renders rejected on 07/12 |

## 2. Target register

Sizes in pixels, `sha256` first 12 hex. Anchor = `source-<name>` / `voir-<name>` in T-anchors.

| Plate (in T) | Size | sha256 | Family |
|---|---|---|---|
| `architecture-r7.png` | 372×375 | e54a40b86e0d | A-01 |
| `appels-atelier.png` | 372×496 | 7e5aad9c674c | A-01 (nested zone) |
| `workflow.png` | 372×338 | 0dc43ad34bdb | A-02 |
| `sequence.png` | 368×447 | 50fbd3553cce | A-03 |
| `dataflow.png` | 368×463 | eb1f83765554 | A-04 |
| `lifecycle.png` | 368×426 | 91750a15cfc8 | A-05 |
| `erd.png` | 372×433 | 522b6b03fde1 | A-06 |
| `class.png` | 368×433 | d2344dd17c57 | A-07 |
| `tree.png` | 720×382 | de026feed810 | C-01 |
| `timeline.png` | 720×402 | a1587e5228a9 | C-02 |
| `trace-waterfall.png` | 720×402 | d7ff5f310f58 | C-03 |
| `traits-communs.png` | 372×444 | 49fadda4eec6 | common strokes (§3.2) |
| `archimate-strategie.png` | 372×320 | ee0b2b543ebf | M-01 |
| `archimate-metier.png` | 372×320 | 5f7e0a879b78 | M-02 |
| `archimate-application.png` | 372×320 | 7be48b930963 | M-03 |
| `archimate-technologie.png` | 372×320 | 2b8cf7fa0ee0 | M-04 |
| `archimate-physique.png` | 372×320 | 44067e1e68e1 | M-05 |
| `archimate-motivation.png` | 372×320 | 1bcb1857b31f | M-06 |
| `archimate-migration.png` | 372×320 | 6d28f1df28bd | M-07 |
| `archimate-<layer>-sombre.png` ×7 | 372×320 | (in manifest) | M-01…M-07, dark theme |
| `palette-archimate.png` | 372×348 | 8cf3b6a6e280 | M-13 |
| `bpmn-standard.png` | 372×244 | 5ae4f0eb4eed | B-01 |
| `bpmn-anonyme.png` | 440×286 | ed9e28f6af89 | B-02 |
| `bpmn-onglets.png` | 440×554 | dd32bd319d8f | B-03 |
| `bpmn-archimate.png` | 372×370 | e0febc3f3a86 | B-04 |
| `bpmn-regard.png` | 372×239 | 4859bcbe77cb | B-05 |
| `bpmn-carte.png` | 440×361 | 1cee2057d2cc | B-06 |
| `d1…d4-cible*.png` ×17 | — | (in dossier.json) | A-01, A-02, A-04 staged cases; referenced by path, not copied |
| `temoin-matin.png` | 285×349 | ae69b30a5a1e | banned form exemplar (§5, X1) |

Other references, by path only: `scratchpad/r7-timeline/img/1201-gouvernance-8-novembre.png` (complete cards, wide) and `scratchpad/r7-timeline/img/1115-r7-schema-13.png` (links, link legend). The owner-validated wide image of 01/12 is client content: never opened by an agent, never embedded.

**Missing targets** are listed in §6 with the way to obtain each.

## 3. Common rules

### 3.1 Measurement conventions (M)

- **M-1 Viewports.** 360×800, 412×915 and 1440×900, device scale factor 1, offline, reduced motion. Light theme at the three widths; dark theme at 412 and 1440.
- **M-2 Painted values.** `w` = painted stroke width of an edge. `Lh`, `Wh` = painted head length (along the edge) and width (across). Geometry is read with `getBoundingClientRect()` and `getScreenCTM()`.
- **M-3 Variants.** Static wide SVG, static narrow SVG, live figure at fit. Where the live figure zooms: also zoom ×0.5 and ×2.
- **M-4 Page under test.** A Focus dossier built by the standard build of `@sentropic/design-system-elements`, loaded from `file://`. Never an isolated SVG, never a mock-up.
- **M-5 Proof (R10).** Full-viewport screenshot at each width plus `document.scrollingElement.scrollWidth <= innerWidth`.

### 3.2 Strokes (S)

| Class | Families | Shape border | Link at rest | Link emphasis | Behaviour |
|---|---|---|---|---|---|
| r7 | A-01, M-* | 2 | 3.5 | 5 | world units; ratios 1.75 and 2.5 hold at every zoom and fold state (owner 30/11) |
| compact | A-02, A-04, A-05 | 1.5 | 2.5 | 2.5 + emphasis colour | constant CSS px |
| sequence | A-03 | 1.5 to 2 | 2 | 2 | constant CSS px |
| table | A-06, A-07 | 1 to 1.5 | 1.5 | 1.5 | constant CSS px |
| bpmn | B-* | 1.5 to 2 | 1.5 to 2 | — | end event border = 2 × start event border |

- **S-1** r7 class: the link/border ratios 1.75 and 2.5 hold within ±5 % at every viewport, zoom and fold state. Other classes: each stroke keeps its CSS value within ±0.25 px at every display scale.
- **S-2** a painted link is never thinner than 1.25 px nor thicker than 5 px.

### 3.3 Arrowheads (H)

Nominal painted sizes (source: `CONNECTOR_HEAD_SPECS`, owner-validated for 3.5 on 01/12; plate recipe gives 4.24 × 3.88 strokes).

| Painted stroke `w` | Head length | Head width | Pullback |
|---|---|---|---|
| 1.5 (table) | end symbols of §4 only | | |
| 2 (sequence) | 10 | 10 | — (kept, as in `sequence.png`) |
| 2.5 (compact) | **10.5** | **8.8** | **9.0** |
| 3.5 (r7 at rest) | 14.8 | 12.4 | 13.5 |
| 5 (r7 emphasis) | 17.0 | 14.3 | 15.5 |

- **H-0 Nominal.** The painted head equals the value of the table for its stroke, ±0.5 px.
- **H-1 Ratio.** `2.2 ≤ Lh/w ≤ 5.5` and `2.3 ≤ Wh/w ≤ 5.0`.
- **H-2 Cap.** `Lh ≤ 20 px` and `Wh ≤ 17 px` at every viewport and zoom.
- **H-3 Uniform.** In one figure, heads of edges with the same stroke differ by ≤ 0.5 px.
- **H-4 Zoom-stable.** `Lh/w` varies by ≤ 5 % between display scales and between zooms ×0.5, ×1, ×2. Head and line scale together or not at all.
- **H-5 Proportion.** `Lh ≤ 1/3` of the final straight segment of its edge.
- **H-6 Contact.** The tip is ≤ 1 px from the target border; the line ends under the head and never shows past the tip; the head does not enter the node.
- **H-7 Shape.** Directed flow = filled triangle. Other end symbols (hollow triangle, diamonds, dot, open arrow, crow's foot) are sized in stroke units by their family entry.

Measured today (07/12): workflow, data flow and lifecycle paint a head of 32.9 × 27.6 on a 2.5 stroke (13.2 × 11 strokes), and a second size 7 × 5.9 in the same data-flow figure. Both break H-1, H-2, H-3.

### 3.4 Labels (L)

- **L-1 On the path.** The centre of a label pill is ≤ 1 px from its own edge polyline (owner 04/12: « Toujours sur le tracé »).
- **L-2 No leader line.** A label is never placed beside its edge and linked by a line.
- **L-3 Clear.** A pill overlaps no node, no other pill and no head. It keeps ≥ 4 px from every foreign edge.
- **L-4 Head visible.** ≥ 4 px between the pill and the base of the head of its edge.
- **L-5 Pill.** Compact classes: text 12 to 13 px, pill height 20 to 24 px, corner radius = half height, surface fill, 1 px border. r7 class: label text 18 world units, scaled with the figure.
- **L-6 No room.** When no on-path position exists, the layout lengthens the edge. If it still cannot, the build refuses the figure (`diagram-label-off-path`). The label is never detached.
- **L-7 End notes.** Cardinality, multiplicity and final-state captions are plain text ≤ 8 px from the edge end, outside every node. Only A-05, A-06, A-07 use them.
- **L-8 Sequence.** A message label is centred on its message span, 4 to 10 px above the line (UML convention, as in `sequence.png`).

Measured today: workflow and data-flow labels are pushed beside their own edge (the clearance pass treats the label's own route as an obstacle); lifecycle labels sit about 70 px above their edge. Both break L-1.

### 3.5 Symbols (Y)

- **Y-CYL Cylinder (store, database, BPMN data store).**
  - One closed outline: full top ellipse, vertical sides, bottom = lower half-ellipse with the same radii. No horizontal bottom segment, no rectangular body.
  - `ry = clamp(round(0.12 × H), 6, 12)`; `rx = W/2 − border/2`; top and bottom `ry` equal within 0.5 px.
  - Text lies fully below the top ellipse (`top ≥ 2·ry + 4`) and above the bottom arc (`bottom ≤ H − ry − 2`). The measured box reserves that height.
  - Checks: **Y-CYL-1** bottom centre is lower than the bottom corners by ≥ `ry − 1`; **Y-CYL-2** no text box intersects the top ellipse; **Y-CYL-3** equal radii.
- **Y-DOC Document.** Folded top-right corner (`fold = min(14, 25 % of the short side)`) and a wavy bottom edge (one period, amplitude 4 to 6 px). Text above the wave.
- **Y-TRF Transform / task.** Rounded rectangle, radius 8 to 10.
- **Y-EXT External source / sink.** Parallelogram, slant `min(14, 12 % of W)`. No target plate: kept as is, shown to the owner in the face-to-face dossier.
- **Y-STA States.** Initial = filled dot, radius 6 to 8. Final = ring radius 9 to 10 with stroke 2 to 2.5 and inner dot radius 4 to 5. State = rounded rectangle, radius 10 to 14, not a stadium.

Measured today: the store is a square-cornered rectangle with a top ellipse only (flat bottom), its title crosses the ellipse; the document has no wave; states are stadiums (radius 21 on a height of 42).

### 3.6 Statuses and colours (K) — R3

- **K-1 Set.** `existing | new | third-party`. `proposed` stays accepted as an alias of `new`.
- **K-2 Paint.**

| Status | Fill | Border | Word badge (kicker row, right) |
|---|---|---|---|
| existing | default surface | default border, solid 2 | none |
| new | accent tint (`diagramStatus.new.fill`) | accent, dashed `4 5`, 2 | « NOUVEAU » / "NEW" |
| third-party | neutral tint (`diagramStatus.thirdParty.fill`) | strong neutral, solid 2 | « TIERS » / "THIRD PARTY" |

- **K-3 Never colour alone.** The badge word and the legend carry the status too.
- **K-4 Legend forced.** A figure that shows any `new` or `third-party` element has a legend with one entry per status present, plus « Existant ».
- **K-5 Tokens.** Values come from tokens, in light and dark. Text on a tint keeps contrast ≥ 4.5:1; a border keeps ≥ 3:1 against the page.
- **K-6 Category palette** (owner 30/11): optional, on the accent bar and the icon only. It never colours the fill when statuses are shown.
- **K-7 ArchiMate.** Layer colours are the ArchiMate base colours, adapted at the margin per theme (OA-30 Q7). In an ArchiMate view the fill is the layer; status uses the border style and the badge.

### 3.7 Legend (G)

- **G-1** At most one legend per figure (owner 02/12).
- **G-2** In a corner of the figure frame (default top-right). It overlaps no node, edge or pill.
- **G-3** Optional for the author, except when K-4 forces it. Focus default becomes `auto`.
- **G-4** Entries exist only for what is present: statuses, link styles (when ≥ 2), ArchiMate layers and relations.
- **G-5** Live figure on phone: folded to an icon that opens it. Static and print: drawn open.

### 3.8 Architecture cards (D)

- **D-1 Sizes.** New views: 352 × 154 (anatomy v2). Views pinned before r7: 460 × 200 (v1). Border 2, square corners, accent bar on the left.
- **D-2 Complete (R7 of `REQ-R7`, owner Q1=A).** Kicker, title and description are present and non-empty. A zone has kicker, title and subtitle. An incomplete card is refused by the build.
- **D-3 Origin (R4, R5).** A footer line names the managing repository and the granularity: `repo › package › symbol`.
- **D-4 Scale.** Display scale between 0.30 and 0.62. Painted card width = anatomy width × scale.
- **D-5 Equal.** All cards of a figure have the same painted width (±1 px), except complete folded containers.
- **D-6 Never shortened.** No `…`, no clipped title, no clipped stroke.

### 3.9 Wide frame (W)

- **W-1** At 1440, the frame of an A-01, M-* or B-* figure has ratio 16:9 ± 2 % (owner 02/12).
- **W-2** With ≥ 6 cards, the content box has a ratio between 4:3 and 21:9, and the layout reports neither `aspect-unreached` nor `composition-unplaced`.
- **W-3** Never a single row with ≥ 4 cards. Never a single column with ≥ 2 cards.
- **W-4** The content fills ≥ 60 % of the frame width or height.
- **W-5** Compact, sequence and table classes at 1440: the figure is landscape-first. Its height is ≤ 9/16 of its column width; else it pans inside its frame. The page never scrolls sideways.

### 3.10 Phone rule (P) — R7, R10

- **P-1** `scrollWidth <= innerWidth` at 360, 412 and 1440.
- **P-2** Nothing leaves the figure container; nothing is clipped; the view box includes strokes.
- **P-3** Cards and ArchiMate elements: two per row in every group that holds ≥ 2 of them, all of equal width.
- **P-4** No card is wider than `(inner width − gap) / 2`. A lone card keeps that width; it is never stretched.
- **P-5** A zone contains its cards and is never narrower than them. Nested zones stack vertically.
- **P-6** Compact, sequence and table classes: vertical main axis; no box wider than the view minus 32 px; two boxes per row inside a lane when two fit.
- **P-7** Painted text ≥ 11 px in compact, sequence, table and chart classes. r7 cards: the largest scale that fits two per row, never below 0.30; the painted body size is reported.

### 3.11 Themes and text (X)

- **X-T1** Every family renders in light and dark from tokens. No hard-coded colour without a token fallback.
- **X-T2** Text never overflows its shape. No word is split.

## 4. Family entries

Each entry: intent (R6) · target · DS component and profile · notation · sizes, frame, phone · banned forms · acceptance criteria · state on 07/12.

### 4.A Archify graph types

#### A-01 Architecture (component cards)

- **Intent.** Components and what flows between them. A card is a component managed by a repository, nothing else (R1). A step is an arrow (R2).
- **Target.** `architecture-r7.png`, `appels-atelier.png` (nested zone, fold); staged cases `d3-cible*.png`; wide references by path (§2). **Wide 16:9 plate with the three statuses: missing** (§6, T-M1).
- **Views expected by the owner (30/11).** A-01a functional layered view (bands top to bottom). A-01b exposure view (who is exposed to whom: north, south, east, west). A-01c nested zone with fold.
- **Component / profile.** `DiagramSceneFigure`; `generic@2` with `diagram-presentation@2` and `ds-layout-hints@2`. Focus path: `packages/elements/src/focus-diagrams/`.
- **Notation.** Cards per §3.8. Zones: titled frames, alternate greys per nesting level. Links: orthogonal, rounded elbows radius 16, track gap 24, strokes r7 (§3.2), heads §3.3, labels §3.4. Every link is a data flow and carries a label (R5, R8). A component used twice gets two arrows, not two cards (R2). Statuses §3.6, one legend §3.7.
- **Sizes / frame / phone.** D-1…D-6, W-1…W-4, P-1…P-5, P-7.
- **Banned.** X1, X2, X4, X5, X7, X8, X9, X10 (§5).
- **Acceptance.** `ARCH-1` D-2 holds for every card and zone. `ARCH-2` D-4, D-5. `ARCH-3` D-3 on every card. `ARCH-4` K-1…K-6, G-1…G-5. `ARCH-5` every link labelled; S, H, L rules. `ARCH-6` W-1…W-4. `ARCH-7` P-1…P-5.
- **State.** Cards, labels on the line, fold and two-up are merged (#383–#391, #428). Missing: 16:9 in Focus (#427 not mergeable), `third-party` status, origin line, single corner legend (#386 stale).

#### A-02 Workflow (process with lanes)

- **Intent.** Who does what, in which order. Steps are actions, never components.
- **Target.** `workflow.png`. Lanes name the stage and its responsible; numbered step boxes; thin connector; pill on the line; small head.
- **Component / profile.** `DiagramSceneFigure`; `process@1` (`layout/process.ts`, `presentation/process.ts`).
- **Notation.** Lane = full band, alternate surfaces, header with two lines: stage (13 to 14 px, semibold) and responsible (12 to 13 px). Step = rounded rectangle, radius 7 to 10, border 1.5, width 140 to 220, two-digit badge, title 14 to 16 px. Connector: stroke 2.5, head 10.5 × 8.8, label pill on the line.
- **Sizes / frame / phone.** W-5, P-1, P-2, P-6, P-7. Left-to-right while it fits 640 px, else top-to-bottom. On phone the lane header is on top, not rotated.
- **Banned.** X1 (a chain without lanes is the form banned on 07/12), X2.
- **Acceptance.** `WF-1` every step is in a lane; every lane shows stage and responsible; a `process@1` scene without lanes is refused (`workflow-lanes-required`). `WF-2` step and badge sizes above. `WF-3` S, H, L rules; each connector is long enough for its pill and head. `WF-4` W-5, P-6. `WF-5` the component guard still refuses a workflow that describes components.
- **State.** Renders a lane-less numbered chain with 32.9 px heads and labels beside the edges (owner image 1).

#### A-03 Sequence

- **Intent.** Messages between participants over time.
- **Target.** `sequence.png`.
- **Component / profile.** `DiagramSceneFigure`; `sequence@1` (`layout/sequence.ts`, `presentation/sequence.ts`).
- **Notation.** Participant boxes on top, dashed lifelines, activation bars. Sync = solid line, filled head. Async = solid line, open chevron. Return = dashed line, open chevron. Head 10 × 10 on stroke 2. Fragments `alt` / `loop` = frame with a tag. Labels per L-8.
- **Sizes / frame / phone.** W-5, P-1, P-2, P-7. Column ≥ 80 px. Beyond four participants on phone the figure pans inside its frame with the header kept visible.
- **Banned.** X2, X6.
- **Acceptance.** `SEQ-1` H-1, H-2, H-3. `SEQ-2` L-8 for every message. `SEQ-3` no message crosses a participant box. `SEQ-4` P-1, P-2, P-7 at the three widths.
- **State.** Merged (#396). Never compared with its target; narrow behaviour unverified.

#### A-04 Data flow

- **Intent.** What data moves, through which transformation, into which store.
- **Target.** `dataflow.png`; staged cases `d4-cible*.png`.
- **Component / profile.** `DiagramSceneFigure`; `dataflow@1` (shares `layout/process.ts`, `presentation/process.ts`).
- **Notation.** Document Y-DOC, transform Y-TRF, store Y-CYL, external Y-EXT. Each flow names the data in a pill on the line. Stroke 2.5, head 10.5 × 8.8.
- **Sizes / frame / phone.** W-5, P-1, P-2, P-6, P-7.
- **Banned.** X2, X6, X11.
- **Acceptance.** `DF-1` Y-CYL-1…3. `DF-2` Y-DOC. `DF-3` S, H rules, one head size per figure. `DF-4` L-1…L-6; every flow labelled. `DF-5` W-5, P rules.
- **State.** Owner image 4: flat-bottom store, title over the ellipse, two head sizes, label off the edge.

#### A-05 Lifecycle (states)

- **Intent.** The states of one object and the events that change it.
- **Target.** `lifecycle.png`.
- **Component / profile.** `DiagramSceneFigure`; `state@1` (`layout/lifecycle.ts`).
- **Notation.** Y-STA. Transition label `event [guard]` in a pill on the line. A self-loop is a rounded rectangular loop on one side, its pill on the loop. The final state has a caption per L-7.
- **Sizes / frame / phone.** W-5, P-1, P-2, P-6, P-7.
- **Banned.** X2, X6.
- **Acceptance.** `LC-1` Y-STA sizes. `LC-2` S, H rules. `LC-3` L-1…L-6 including back edges and self-loops. `LC-4` W-5, P rules.
- **State.** Owner image 5: 32.9 px heads; labels about 70 px above their edges.

#### A-06 Entity-relationship

- **Intent.** Tables, keys and how rows reference each other.
- **Target.** `erd.png`, plus the owner style rule of 04/12 (« pas de bord gras en haut … au mieux un bord gras à gauche et des tables carrées »).
- **Component / profile.** `DiagramSceneFigure`; `erd@1` (`layout/erd.ts`, `presentation/erd.ts`).
- **Notation.**
  - Table: square, radius ≤ 4, border 1 to 1.5, light header band over the full width, no thick top border, optional thick left border.
  - Header height = 1.1 to 1.3 × row height. Title font ≤ 1.25 × row font. Rows separated by 1 px rules. Three columns: key (`PK`, `FK`), name, type.
  - Relation: stroke 1.5. « One » end = two short bars. « Zero or many » end = circle radius 4 to 5 and a crow's foot 14 to 24 long, half-width 8 to 10. The marker base touches the table border (≤ 1 px).
  - Relation name in a pill on the line. Cardinality words per L-7. A key legend (`PK`, `FK`, `NN`) under the figure.
- **Sizes / frame / phone.** W-5, P-1, P-2, P-7. On phone a table keeps its readable width; two per row only when two fit, else one column.
- **Banned.** X5, X6, X12, X13.
- **Acceptance.** `ERD-1` no two tables overlap; no label inside a table. `ERD-2` the painted table equals its layout box (±1 px) in the static SVG and in the live figure. `ERD-3` header, font and border ratios above. `ERD-4` markers attached; one stroke. `ERD-5` L-1…L-7. `ERD-6` P-1, P-2, P-7 with six tables at 360. `ERD-7` X-T1: text and fills have token fallbacks.
- **State.** Owner image 3. In the static SVG each table is a nested `<svg width="100%" height="100%">` scaled to the whole drawing: tables overlap and labels fall inside them. Header 64 for rows of 32. No narrow layout on `main` (#432 open, not merged).

#### A-07 Class

- **Intent.** Types, their members and inheritance.
- **Target.** `class.png`.
- **Component / profile.** None in dossiers. `uml@2` is registered but has no layout, no renderer and is refused by Focus.
- **Notation.** Three compartments: name (centred, bold, header fill), attributes, operations; visibility signs; square corners; border 1.5. Generalisation = solid line, hollow triangle (6 × 6 strokes) at the general type. Composition and aggregation = filled and hollow diamond at the whole.
- **Deviation from the plate.** The plate writes the relation name beside the edge. The later rule L-1 prevails: pill on the line.
- **Sizes / frame / phone.** W-5, P-1, P-2, P-6, P-7.
- **Banned.** X2, X6.
- **Acceptance.** `CLS-1` three compartments. `CLS-2` end symbols in stroke units, hollow interiors show the surface. `CLS-3` L rules. `CLS-4` P rules.
- **State.** Absent (AR-L4e, AR-L4f1, AR-L4f2 never launched).

### 4.C Chart-based types

Common rules for C-01…C-05: the chart reflows to its container (it is not a scaled picture); axis and label text ≥ 11 px; nothing clipped; one legend; a status is never carried by colour alone; an accessible table is the text alternative; P-1 and P-2 hold.

| ID | Family | Target | DS component | In dossiers today |
|---|---|---|---|---|
| C-01 | Tree | `tree.png` | `TreegraphChart` (also `TreeView`, `DecompositionTreeChart`) | no |
| C-02 | Timeline | `timeline.png` | `TimelineChart`, `Timeline`, `StateTimelineChart`, `SwimlaneTimeline`, `StatusMatrixTimeline` | no |
| C-03 | Trace waterfall | `trace-waterfall.png` | `TraceWaterfallChart` | no |
| C-04 | Value waterfall (bridge) | **missing** (§6, T-M5) | `WaterfallChart` | no |
| C-05 | Sankey (flow volumes) | **missing** (§6, T-M6) | `SankeyChart` | no |
| C-06 | Schedule (Gantt) | **missing** (§6, T-M7) | `GanttChart` | no |

- **Notation.** C-01: orthogonal links, no arrowheads, node boxes of equal height. C-02: dated marks and spans on lanes, a « today » line. C-03: nested spans on a time axis with status (ok, error, wait, critical) by colour and word. C-04: cumulative bars with connectors and a total. C-05: bands whose width is the volume, value labelled. C-06: bars on a calendar axis with dependencies.
- **Acceptance.** `CH-1` the common rules above. `CH-2` the dossier render equals the component render of the same data (static SVG parity). `CH-3` P-1, P-2 at the three widths.
- **State.** Svelte components and docs pages exist. `dataviz-core` holds data builders only: no static SVG, no Focus section (AR-L5a…AR-L5f never launched).

### 4.M ArchiMate — all views

Component / profile for every M entry: `DiagramSceneFigure`; `archimate@2` (`diagram-core/src/profiles/archimate2*.ts`, `diagram-canvas/src/presentation/archimate*.ts`).

#### M-00 Notation base (applies to every ArchiMate view)

- **Shapes.** 61 concepts mapped to 11 silhouettes (AM-1 §3): square rectangle; rounded rectangle (radius 10 to 18) for behaviour and services; top band; double band; wave bottom (deliverable, representation); split band; dog-ear (artifact, contract); 3D box (node, device, facility, equipment); chamfered (motivation); dashed frame with tab (grouping); junction circle (and / or).
- **Standard icon.** 16-unit icon in the **upper-left** corner (OA-30 Q6, AM-2 C1). The 29/11 plates draw it upper-right: the later owner answer prevails.
- **Text.** Kind label (14) above the element name (19, bold) on the plates; in the card anatomy: kicker = kind, title = name.
- **Layers and colours** (fill / border, light theme; dark values in AM-1 and in the `-sombre` plates).

| Layer | Fill | Border |
|---|---|---|
| Strategy | `#f5dec4` | `#b3732c` |
| Business | `#fef3b5` | `#b59410` |
| Application | `#cfe9fc` | `#2b7cb3` |
| Technology | `#c9f2c9` | `#3d8b40` |
| Physical | `#d6ebd4` | `#4a7c59` |
| Motivation | `#e5d8fc` | `#7050b8` |
| Implementation and migration | `#fde0e0` | `#b85258` |
| Grouping | `#f8fafc` | `#64748b` |
| Location | `#f5e6d8` | `#a6632a` |

- **Layer order in a layered view.** Motivation, strategy, business, application, technology, physical, implementation.
- **Relations** (line / source end / target end).

| Relation | Line | Source end | Target end |
|---|---|---|---|
| Composition | solid | filled diamond | none |
| Aggregation | solid | hollow diamond | none |
| Assignment | solid | filled dot | filled arrow |
| Realization | dashed | none | hollow triangle |
| Serving | solid | none | open arrow |
| Access | dotted | per access mode | small open arrow per access mode |
| Influence | dashed | none | open arrow, strength on the line |
| Triggering | solid | none | filled arrow |
| Flow | dashed | none | filled arrow |
| Specialization | solid | none | hollow triangle |
| Association | solid | none | none, or half-open arrow when directed |

- **End geometry**, in stroke units of the r7 class (AN-L13a; values of AM-1 divided by the 3.5 stroke): filled arrow = the head of §3.3; open arrow 3.7 × 3.7; hollow triangle 4.3 × 4.3; diamonds 4.6 × 2.9; dot 2.6; the small open arrow of access as AN-L13a defines it. Hollow interiors show the surface. Dotted (access) is distinct from dashed.
- **Nesting.** Composition, aggregation, assignment and realization may be drawn as nesting (auto-nest, OA-30 Q6); the relation then has no edge unless `display: "edge"`. A grouping is a dashed frame and folds.
- **Refused in an ArchiMate view.** Authored end, stroke family, icon or category (AN-L13c). The notation derives from the concept and the relation type.
- **Acceptance (all views).** `AM-1` each element has the silhouette, the layer fill and the upper-left icon of its concept. `AM-2` each relation has the line and ends of the table, in stroke units, at zooms ×0.5, ×1, ×2. `AM-3` strokes r7 (S-1), labels L-1…L-6. `AM-4` nesting and fold keep members and endpoints. `AM-5` legend G-1…G-5 with layers and relations present. `AM-6` W-1…W-4 and P-1…P-5. `AM-7` light and dark match the plates' colours within the token mapping. `AM-8` no generic r7 card, no card titled `AND` / `OR` for a junction.
- **State.** Profile, 61-concept table, 37 icons and a node renderer exist but are not wired: Focus draws `archimate@2` as generic r7 cards with arrow / none ends. AN-L1…AN-L4 merged (#362, #365, #390, #392). AN-L11…AN-L21 never launched.

#### Views

| ID | View | Content (neutral « atelier de prêt » example) | Target |
|---|---|---|---|
| M-01 | Strategy | Capability « Gestion des prêts » composed of capability « Réservation d'outils » (filled diamond at the whole), label « comprend » | `archimate-strategie.png` + `-sombre` |
| M-02 | Business | Role « Agent de prêt » assigned to process « Réserver l'outil » (dot at the responsible, filled arrow), « exécute » | `archimate-metier.png` + `-sombre` |
| M-03 | Application | Component « Registre » serves component « Guichet » (open arrow to the beneficiary), « sert » | `archimate-application.png` + `-sombre` |
| M-04 | Technology | Node « Serveur de l'atelier » (3D box) assigned to artifact « Programme du registre » (dog-ear), « héberge » | `archimate-technologie.png` + `-sombre` |
| M-05 | Physical | Facility « Atelier de prêt » aggregates equipment « Casier de retrait » (hollow diamond at the whole), « regroupe » | `archimate-physique.png` + `-sombre` |
| M-06 | Motivation | Driver « Attente au guichet » influences goal « Réduire le délai » (dashed, open arrow), « motive » | `archimate-motivation.png` + `-sombre` |
| M-07 | Implementation and migration | Work package « Équiper l'atelier » realizes deliverable « Casier opérationnel » (dashed, hollow triangle), « produit » | `archimate-migration.png` + `-sombre` |
| M-08 | Layered view « Qui sert qui » | Business, application and technology bands; serving and realization upward | **missing** (T-M2) |
| M-09 | Exposure view « Ce qui est exposé, à qui et par quoi » | Exposed services, consumers and channels; nested compositions; legend | **missing** (T-M3) |
| M-10 | « De la motivation à la migration » | Motivation, strategy, implementation chained | **missing** (T-M4) |
| M-11 | Relation coverage | The 11 relations and the 9 end words on synthetic elements (AN-L14a fixture) | table of M-00 (normative); plate **missing** (T-M8) |
| M-12 | Nesting | The same model drawn nested and as edges; fold and unfold | `appels-atelier.png` for the fold; plate **missing** (T-M9) |
| M-13 | Palette and legend | The nine layer colours, light and dark | `palette-archimate.png` |

Each of M-01…M-07 uses two elements of 336 × 71 on the plate, a relation of stroke 2, and its verb in a pill on the line.

### 4.B BPMN 2.0 — all targets

- **Intent.** An executable-grade process: events, activities, gateways, flows, pools and lanes.
- **Component / profile.** Today: `<st-bpmn-canvas>` from `@sentropic/bpmn-canvas` 0.3.0 (bpmn-js), neutral skin. No Focus dossier path. Decided: a `diagram-core` document under `bpmn@2` (BP-1 D3=A); the current engine until the native DS engine replaces it (BP-1 D1=A, owner 05/12), with model, render and auto-layout parity (BP-2 gates P-A…P-D).
- **Notation (BPMN 2.0, neutral skin 100 % compatible).**
  - Events: start = thin circle; intermediate = double circle; end = thick circle (border 2 × start). Caption under the event.
  - Activities: rounded rectangle (radius 10), centred label; sub-process = `+` marker; call activity = thick border.
  - Gateways: diamond with `X`, `+` or `O`.
  - Sequence flow: solid, filled head (H rules). Message flow: dashed, open circle at the source, hollow head. Association: dotted.
  - Data object = Y-DOC without wave; data store = Y-CYL. Text annotation = bracket.
  - Pools and lanes: header band, rotated for a horizontal pool on wide screens, on top on phone.
  - Flow labels (« oui », « non ») sit on their flow (L-1) or ≤ 8 px from the gateway exit.
- **Frame and phone.** W-1 at 1440. A BPMN is never restacked: on phone it fits its frame width and pans inside; text ≥ 11 px at the initial view; P-1 and P-2 hold. Sub-processes open in tabs.
- **Banned.** X2, X3, X6, X11.
- **Acceptance.** `BP-1` every element uses its BPMN 2.0 symbol. `BP-2` S and H rules on flows. `BP-3` labels attached as above. `BP-4` neutral skin from tokens, light and dark, no client content. `BP-5` W-1, P-1, P-2 at the three widths. `BP-6` read, fold and tabs work offline in a dossier. `BP-7` the render of a file equals the bpmn-js reference of the same file in structure (BP-2 parity gates).

| ID | View | Target | Owner decision |
|---|---|---|---|
| B-01 | Standard process (start, task, end) | `bpmn-standard.png` | reference notation |
| B-02 | Neutral skin of the published component | `bpmn-anonyme.png` | generic, non-client version (BP-1 D2) |
| B-03 | Sub-process in tabs | `bpmn-onglets.png` | multi-tab, 16:9 (BP-1 D2) |
| B-04 | Application under the task | `bpmn-archimate.png` | « carte plus petite et horizontale, sous la tâche » (OA-30 Q8) |
| B-05 | Application beside the task | `bpmn-regard.png` | alternative shown on 29/11; B-04 retained |
| B-06 | Card-linked variant | `bpmn-carte.png` | optional, « à démontrer » first (OA-30 Q9) |
| B-07 | Gateways, lanes, message flows | **missing** (T-M10) | needed for the parity gates |

## 5. Banned forms

| ID | Banned form | Source |
|---|---|---|
| X1 | Vertical or horizontal numbered step chain without lanes | owner 07/12, image 1; `temoin-matin.png` |
| X2 | A rendering made outside the design system (hand-made HTML, SVG, Mermaid picture) | owner 03/12 |
| X3 | A static image as the main rendering of a figure the DS can draw | converged plan r4 |
| X4 | Process boxes used for components; a step, state, decision, document or actor drawn as a component card | R1, R2; owner 29/11, 30/11, 03/12, 07/12 |
| X5 | A title-only card; a card or zone without kicker and description; a shortened title | Q1=A, `REQ-R7` |
| X6 | A label beside its edge, with or without a leader line; a label inside a node it does not belong to | owner 04/12; images 3, 4, 5 |
| X7 | Two legends, or a legend outside a corner | owner 02/12 |
| X8 | One card per row on phone; a card wider than the view; a zone narrower than its cards | R7; owner 05/12, 06/12, 07/12; image 2 |
| X9 | A wide architecture that is a single row strip or a single column | owner 02/12; image 2 |
| X10 | An opaque acronym as a zone label | `REQ-R7-16` |
| X11 | A head that does not scale with its line; a head longer than 5.5 strokes; a cylinder with a flat bottom or with text over its top ellipse | owner 01/12, 07/12; images 1, 4, 5 |
| X12 | ERD tables that overlap; rounded component cards or a thick top border used for tables | owner 04/12, 07/12; image 3 |
| X13 | A status carried by colour alone | R3 |
| X14 | A dossier without an illustration | owner 05/12 |
| X15 | ArchiMate drawn as generic cards; a junction drawn as a card | owner 07/12 |

## 6. Missing targets and how each is obtained

A missing target is authored with T-recipe (same fonts, same helpers), with the neutral « atelier de prêt » content, as a PNG plate. It is reviewed by a design reviewer who receives the notation table, then validated by the owner in the face-to-face dossier. No lot that depends on a missing target starts before that validation.

| ID | Missing target | Size | Needed by |
|---|---|---|---|
| T-M1 | A-01 wide 16:9 architecture with existing, new and third-party cards, origin line and corner legend | 1440×810 | RD-20, RD-21, RD-22 |
| T-M2 | M-08 layered view | 1440×810 and 372 wide | AN-L18, AN-L14c |
| T-M3 | M-09 exposure view | 1440×810 and 372 wide | AN-L18, AN-L21 |
| T-M4 | M-10 motivation-to-migration view | 1440×810 and 372 wide | AN-L21 |
| T-M5 | C-04 value waterfall | 720 wide | AR-L5c |
| T-M6 | C-05 Sankey | 720 wide | Sankey lot |
| T-M7 | C-06 schedule | 720 wide | not planned; entry kept so the family is explicit |
| T-M8 | M-11 relation coverage plate | 720 wide | AN-L13, AN-L14a |
| T-M9 | M-12 nesting plate (nested and edge forms) | 720 wide | AN-L15 |
| T-M10 | B-07 BPMN with gateways, two lanes and a message flow | 720 wide | BPMN lots |
| T-M11 | A-01b exposure disposition in component cards | 1440×810 | the disposition work named « pivot A2a/A2b » in AM-2 §7 (dependency of AN-L18); authored together with T-M3 |

For M-08, M-09 and M-10 the structure comes from the neutral structure sheets planned in AM-2 §9. They were never supplied. Until they are, the plates use the « atelier de prêt » model only.

## 7. Requirement map (R1–R10 → rules)

| Req. | Design-system share | Rules |
|---|---|---|
| R1 | A card shows a component: kind in the kicker, managing repository in the footer. The workflow guard refuses a process that describes components. | D-2, D-3, `WF-5`, X4 |
| R2 | Steps are labelled arrows; parallel arrows keep separate pills. | L-1…L-6, `ARCH-5` |
| R3 | Three statuses by tint, border, badge word and legend. | K-1…K-6, G-1…G-5 |
| R4 | The footer names the granularity `repo › package › symbol`. | D-3 |
| R5 | Managing repository on each card; every arrow labelled with what flows. | D-3, `ARCH-5` |
| R6 | One entry per family with its intent; a family not listed is not allowed. | §4 intents, X4 |
| R7 | Two equal cards per row on phone; nothing clipped. | P-1…P-5, X8 |
| R8 | Not decided. Architecture arrows are data flows. No process-arrow rendering exists until the owner decides. | A-01 notation |
| R9 | The build refuses: incomplete card, workflow without lanes, workflow describing components, label that cannot stay on its path, figure that overflows on phone. | D-2, `WF-1`, `WF-5`, L-6, P-1 |
| R10 | Full-viewport captures at 360, 412, 1440 and the scroll-width check, kept as evidence. | M-1…M-5 |
