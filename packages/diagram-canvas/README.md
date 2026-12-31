# @sentropic/diagram-canvas

The headless **scene** and its **hit test** for a diagram view, and the
**layout engine** that produces a view from a semantic document. Pure computation:
no DOM, no renderer, no framework, no design system package. One bare import
specifier, `@sentropic/diagram-core`.

This is the first slice of `GD-M2-CANVAS`. It delivers the `Scene` /
`GeometryFrame` of the study's five objects (§4.1) and the geometric selection
primitives of §7; the layout engine (SPEC_EVOL_DS_JSON_RENDER_STANDARD §10.5,
L8) was added after it. What it deliberately leaves out is listed
under *What is not covered yet*, with the lot that owns each item.

## Keep an authored drawing

Both Svelte and Vue `DiagramSceneFigure`, `layoutScene` and `renderSceneSvg`
accept the same optional `authoredGeometry` input. At the layout level use
`layoutFolded(document, view, options)` with the same option. Keep the original
expanded `view` as input on every fold and change only `collapsed`.

- A retained `archimate@2` view keeps its rectangles by default, including
  when `keepStageColumns` is set. Pass `authoredGeometry: false` to repack it.
  An explicit composition grid supplies placement when the option is omitted.
  Other profiles use automatic placement when the option is omitted.
- Set it to `true` for a retained single-profile `generic@2` or `archimate@2`
  view. Every entity occurrence, including each frame, supplies an absolute
  `geometry: { x, y, width, height }` in world units. Coordinates are finite,
  dimensions are finite and positive. Nested positions are absolute too.
- Pass a `DiagramPlacement` for the same document and view instead of `true`
  to override individual rectangles. For example,
  `pinOccurrence(placement, view, occurrenceRef("e.portal"), 920, 180, { w: 480, h: 220 })`
  returns a new placement. Omit either dimension to inherit it from the view.
  Only entity locks place boxes. Links are always routed. Foreign or invalid
  locks refuse layout.
- A composition grid and authored geometry are mutually exclusive. Layout
  hints v2 still refuse positions, sizes and pins. A phone viewport changes
  the camera without restacking the scene. Use the view-all control for an overview.

The engine projects visible occurrences, measures text in their boxes and
routes against those rectangles. Compatible fans can share a comb where a
clear strip exists. Normal route and label warnings still apply when the
drawing leaves insufficient clearance. `linkBridges` remains a paint option.
A folded zone keeps its top left and takes the atomic dimensions for its
anatomy (460 × 200, compact 352 × 154, ArchiMate 260 × 146.25). Text can
truncate within the fixed box. If the replacement creates a new overlap,
the colliding sibling and its descendants move together to the nearest
clear position, preferring one inside the parent. Ties follow stable id
and boundary order. Existing overlaps are left alone. Expansion reuses the
source coordinates, including any active locks.

### Convert a recorded r7 scene

`convertR7Scene` takes a serializable `r7-scene/1` recording of the r7 kit's
`zone(id, options)`, `card(id, options)` and `edge(id, options)` calls.
This mapping is derived from those call inputs. The kit's final SVG and its
summary of card ids alone omit the original slots and membership. Record
each call as `{ id, ...options }` before rendering, with edges in `links`.
The checked-in `tools/r7-contract/scenes.mjs` already uses DS documents.

```ts
import { convertR7Scene } from "@sentropic/diagram-canvas/r7-scene";
import { cardLineMeasurer } from "@sentropic/diagram-canvas/diagramCardModel";
import { renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import { shippedSceneBindings as bindings, shippedSceneRegistry as registry }
  from "@sentropic/diagram-canvas/diagramSceneModel";

const scene = convertR7Scene({
  schema: "r7-scene/1", id: "delivery",
  zones: [{ id: "desk", x: 20, y: 20, w: 540, h: 440, title: "Editing" }],
  cards: [
    { id: "draft", zone: "desk", x: 60, y: 200, title: "Draft", body: ["Review the copy"] },
    { id: "portal", x: 920, y: 200, title: "Portal" },
  ],
  links: [{ id: "send", from: ["draft", "r"], to: ["portal", "l"], label: "publish" }],
});
const props = { ...scene, registry, bindings, measureLines: cardLineMeasurer() };
const { svg } = renderSceneSvg({ ...props, collapsed: [], linkBridges: "on" });
```

Spread `props` into the Svelte figure or use Vue's `v-bind="props"`. The
return value includes `document`, `view`, `presentation` and `authoredGeometry: true`.

| Recorded input | Destination |
| --- | --- |
| `zones[]`, `cards[]` | `generic@2` containers and nodes. Titles become semantic names. Kicker, title, subtitle, body lines, footer and icon are presentation slots. Pass the returned presentation to preserve the transient `proposed` dashed border. |
| `x, y, w, h` | Retained occurrence rectangle. Cards default to 460 × 200. Zones require both dimensions. |
| `zone` on a card or nested zone | A semantic `contains` relation and membership in the parent's occurrence fold group. |
| `palette.tints`, `cards[].tint`, `legend.keys` | Optional `diagram-presentation@2` categories (`legend`, `legend-key`, `legends`, `categoryTokens`, and `categoryRef` on cards). Tinted cards render with a pale DS tone **card fill** (`DiagramTonePaint.zoneSurface` for the nearest DS token — not the exact input hex), plus matching DS **border** and **left accent bar**. The card-surface fill is opt-in (`surfaceTint: true` on card presentation), enabled by `convertR7Scene` only for scenes that declare `palette.tints` so existing `generic@2` cards with `categoryRef` remain byte-identical when off. Up to 12 tints; invalid hexes, unknown tint names, duplicate legend key hexes, and multiple untinted legend keys throw. Each legend key's `lines` join with a space (whitespace collapsed) and match tints case-insensitively; tints sharing one legend key's hex share that legend category. A single legend key matching no tint (e.g. `#ffffff`) creates an untinted category applied to cards without `tint`; when it resolves to `semantic.surface.raised`/`semantic.surface.default`, those cards get no `surfaceTint` and keep the default card fill, so a theme override of `--st-component-diagramCard-surface` still applies. Legend keys appear in legend-key order; used tints without a matching legend key follow using their tint name, while unused palette tints with no matching legend key are omitted from the legend. Raw hex values are never emitted into the presentation. |
| `links[].from`, `to`, `label` | Box ids or kit anchor tuples become source and target occurrences. Label lines join with a newline. The router recomputes docks, bends and pill placement. |
| `links[].color`, `labelAt`, `via` | Ignored. Links keep DS connector tokens, automatic label placement and freshly routed orthogonal paths. |
| `style`, `heads` | Solid by default. `dashed` and `shadow` use dashes. `key`, `shadow` and `journal` use emphasis. The double journal stroke has no exact equivalent. Supported heads are `end` and `none`. |
| Ids | The box `desk` draws as `occurrence:e.desk` and link `send` as `occurrence:r.send`. Ids with punctuation outside the simple local grammar, including colons, use a reversible `encoded.` prefix with dot-separated hexadecimal code points. |

#### Tint token mapping (`nearestTintToken` and `R7_TINT_TOKEN_CANDIDATES`)

`nearestTintToken(hex)` (exported from `@sentropic/diagram-canvas/r7-scene`;
throws on invalid hex input) maps each palette or legend hex deterministically
in OKLab perceptual space against the fixed `R7_TINT_TOKEN_CANDIDATES` list:
low-chroma greys (OKLab chroma `< 0.01`, e.g. `#f4f4f4`, `#eeeeee`) match only
the neutral surface/border candidates by point distance; chromatic inputs
compare neutral point distances against each chromatic slot's `#ffffff → accent`
tint segment; earlier entries win exact ties. Two distinct tints of similar hue
can map to the same DS token and render with the same surface, border and accent
while keeping distinct legend entries.

| DS token | Reference hex | Role |
| --- | --- | --- |
| `semantic.surface.raised` | `#ffffff` | Neutral / untinted surface |
| `semantic.surface.subtle` | `#f8fafc` | Subtle neutral surface |
| `semantic.border.subtle` | `#e2e8f0` | Light neutral |
| `semantic.border.strong` | `#94a3b8` | Mid neutral |
| `semantic.action.primary` | `#2563eb` | Primary blue |
| `semantic.feedback.success` | `#16a34a` | Success green |
| `semantic.feedback.warning` | `#d97706` | Warning amber |
| `semantic.feedback.error` | `#dc2626` | Error red |
| `semantic.data.category1` | `#4e79a7` | Categorical steel blue |
| `semantic.data.category2` | `#f28e2b` | Categorical orange |
| `semantic.data.category3` | `#e15759` | Categorical coral |
| `semantic.data.category4` | `#76b7b2` | Categorical teal |
| `semantic.data.category5` | `#59a14f` | Categorical leaf green |
| `semantic.data.category6` | `#edc948` | Categorical gold |
| `semantic.data.category7` | `#b07aa1` | Categorical plum |
| `semantic.data.category8` | `#ff9da7` | Categorical rose |

Free SVG decorations, panels and original waypoints are outside this mapping.
Use the same recording for the kit replay and the foldable figure.

## Folds and link bridges

In an R7 architecture scene, a collapsed container uses the atomic card and
keeps its + control. Authored slots take precedence. A missing kicker uses
the entity type. If no description or subtitle is available, the card previews
up to two direct child titles. The default footer counts the direct children.
Set `labels.memberCount` in either host or `memberCount` on the SVG input
to localize the count, for example `{ one: "{n} élément", other: "{n} éléments" }`.
An authored footer wins. Long text wraps before the card grows. The explicit
legacy layout keeps its old slots.

R7, ArchiMate and ERD use the same ghost IconButton in each live host.
An ArchiMate frame folds into a card. An ERD entity folds to its header
and field count, including repeated references on phone layouts. SVG
exports draw the same inert plus or minus without an interactive role.

Set `linkBridges` on the input to `renderSceneSvg` or the live
`DiagramSceneFigure` in Svelte or Vue. It applies to R7 architecture links
and ArchiMate 2 relations. The default `"off"` preserves the plain paths.
`"on"` draws every eligible jump. `"auto"` switches on at **three eligible
crossings** in the current drawing, so an isolated crossing stays plain.

The horizontal shaft rises over the vertical one in an 8-unit semicircle.
A gap in the vertical stroke clears the crest on any background. Only
perpendicular interiors of straight segments qualify, after trimming heads
and rounding corners. Jumps keep 24 world units from neighbouring runs,
turns and shaft ends and 15 from borders. Labels and cutouts also exclude
jumps. Routing, waypoints, label placement and hit testing stay unchanged.

## ArchiMate sheets

Import `@sentropic/diagram-canvas/archimate-sheet` to size and route a
host-positioned ArchiMate grid. `fitArchimateSheet` takes the cards, column count
and display width, and returns the card dimensions, gap and type roles.
`archimateLegibleType` returns the roles for a known fit scale.
`measureArchimateSheetFrames` builds frame and title obstacles.
`routeArchimateSheet` takes the placed boxes and semantic relations, and returns
orthogonal routes, shared fans and any demand for wider gaps. With `arrange`
enabled, paint the boxes and frames from `placed`. Declare authored cells,
grouping and captions in `authored`. Moving authored cells or changing authored
group order requires an own `arrange.override: true` flag.
Use `arrange` for sheets of up to about 100 cards. Its search budget limits
the number of candidate evaluations, and runtime still depends on the sheet
size and the number of relations.

The same subpath exports `orderArchimateSheet` and `orderSheetCells` for
standalone grid ordering, and `discoverTrays`, `allocateTrays` and
`routeCrossings` for direct use of the tray allocator and crossing counter.

Cards default to an 18-unit kicker, 26-unit title and 28-unit icon. Pass
`metrics: "legacy"` to `renderArchimateSparxCard` (from `./diagram-render`)
for the 0.32.0 card placement and its 12-unit kicker, 20-unit title and 24-unit
icon. Grouping frames use the current frame painter. Pass the same option to
`fitArchimateSheet` to fit using those base metrics. Spread the fit result
into the card input to forward its dimensions,
metrics and type roles. The fit can still raise those roles at small scales.
`archimateLegibleType(scale, "legacy")` uses the same base. When routing boxes
already placed by the host, `routeArchimateSheet({ boxes, relations, metrics:
"legacy" })` forwards the preset in its result for the caller to paint.

## ArchiMate Sparx painter

Import `@sentropic/diagram-canvas/archimate-sparx` for the Sparx-faithful
ArchiMate notation painters directly, without the sheet layout helpers.
`renderArchimateSparxCard` paints one element card from an
`ArchimateSparxNodeInput` (document, entity, text, dimensions and a card line
measure). `renderArchimateEdgeSvg` paints one relation edge from an
`ArchimateEdgePaint` (occurrence, points and an `ArchimateRelationSpec`).
`archimateRelationOf` returns the line style and head pair of an archimate@2
relation, `archimateTextOverflow` reports the text slots that overflow their
card, and `ARCHIMATE_SPARX_GEOMETRY` exposes the card anatomy constants. The
subpath re-exports the module's types (`ArchimateSparxNodeInput`,
`ArchimateEdgePaint`, `ArchimateTextOverflow`, `ArchimateRelationSpec`,
`ArchimateSparxText`, `ArchimateSparxType`, `ArchimateSparxMetrics`,
`ArchimateTextSlot`, `ArchimateRelationStyle`, `ArchimateHeadKind`). The module
is DOM-free like the rest of the package.

## Publication

The manifest is publishable since DC-2a (SPEC_EVOL_DC2A Appendix D, BF-5): no
`private` flag, `publishConfig.access: "public"`, and `files` shipping `dist`
without maps or the build stamp — the same shape as `@sentropic/diagram-core`.
The reason is the edge `@sentropic/design-system-svelte → @sentropic/diagram-canvas`
(the scene host `DiagramSceneFigure`), which `docs/graph-dataviz-architecture-dag.json`
declares: a published package that names a private dependency installs broken
for every consumer, the failure `pack:smoke` caught once in this repository
(see the header of `scripts/verify-layering.test.mjs` on PR #65).

It is published through `.github/workflows/diagram-canvas-publish.yml` on tags
`diagram-canvas-v<version>` (CI only; release order in `docs/release.md`:
diagram-core → diagram-canvas → tokens if changed → svelte). Until
`@sentropic/diagram-canvas@0.1.0` is on the registry, the fail-closed step of
`svelte-publish.yml` (`scripts/verify-deps-published.mjs`) refuses to publish
the Svelte package, by design.

Its only dependency, `@sentropic/diagram-core`, is public and pinned exact.
Inside the workspace it resolves by link, which `package-lock.json` records as
`"resolved": "packages/diagram-core", "link": true` — no registry URL. The
publishable package count is pinned by
`scripts/verify-publishable-licensing.test.mjs`; it is not restated here.

## The three contracts this slice fixes

`diagram-core` persists data and states, in as many words, that the meaning of
some of it belongs here. Each of the three is fixed in one module, with the
reasoning in that module's header.

### 1. The camera, and the one transform — `transform.ts`

`PresentationState.camera` is `{ x, y, zoom }`. `validateView` checks the three
are finite and that `zoom > 0`. **Nothing in `diagram-core` says what `x` and `y`
mean** — not `view.ts`, not its README, not a fixture. The comment there says only
that "a renderer adapter maps these three numbers to its own camera contract;
that adapter is GD-M2-CANVAS work".

This package fixes the reading:

> `camera.x`, `camera.y` are the **world point drawn at the view origin**, and
> `camera.zoom` is **CSS pixels per world unit**.

Chosen over a centre-based reading because it needs no viewport size, so
`worldToView` is a function of the camera alone and a scene can be built and
hit-tested with no viewport at all.

`worldToDevice(camera, viewport)` is the whole world → view → CSS pixel → device
pixel chain of study invariant 8, and `hitTestAtDevicePoint` **inverts that same
composition** rather than deriving its own. A test sweeps three cameras × three
viewports × five probe points and asserts the device-space answer and the
world-space answer name the same occurrence.

Note for a future `diagram-canvas → graph` edge: `packages/graph/src/gitflow-labels.ts`
carries a **different, centre-based** camera reading (`(wx - camera.x) * zoom +
camera.width / 2`) in four private closures, over a `GitFlowLabelCamera` that also
holds `width`/`height`. Two readings coexist in the repository today. Unifying
them means changing a published package's semantics, which is not this lot's to
do — it is recorded here so it is not discovered by surprise.

### 2. Filter evaluation and the cascade — `visibility.ts`

`diagram-core` declares, validates and persists `ViewFilter` and says it does not
evaluate it, naming this lot. Four points the schema leaves open are decided
there, each with its reason: how several filters of one kind combine, what
`attribute-equals` applies to, what it means for a `collection` attribute (which
has `items` and **no `value` field**, so the schema comment cannot be read
literally), and the cascade — **a relation occurrence whose endpoint is hidden is
excluded with reason `endpoint-hidden` and reported**, never dropped, because
study invariant 1 forbids an edge disappearing in silence.

### 3. Paint order and hit regions — `scene.ts`, `hit.ts`

`EntityOccurrence.z` is the only paint-order field in the model; a
`RelationOccurrence` and a `PortOccurrence` have none. So the scene derives a
**total** order — plane, then kind (edge, node, port), then port order, then
occurrence reference — a port inheriting its owner's plane and an edge taking the
lowest plane of the occurrences it joins. `hitTest` walks that same order
backwards, so "topmost" cannot disagree with what a renderer draws on top.

Two measured details that shaped the code rather than being assumed:

- **`width` and `height` may be negative.** `validateView` checks only that
  geometry values are *finite*; there is no non-negativity branch. So
  `{ x: 40, y: 25, width: -30, height: -20 }` is valid persisted data, and a
  scene that read `x .. x + width` as the span would make that shape
  unselectable while every normalising renderer drew it perfectly.
  `normaliseRect` is therefore required, not a nicety.
- **Negative zero is normalised away.** `invert(IDENTITY)` returned `-0` in four
  of six components on the first run. `-0 === 0`, so nothing miscomputed, but
  `Object.is(-0, 0)` is false while `canonicalise` writes both as `0` — two
  frames could compare unequal and hash identically, which is the one thing a
  revision must never do.

## `sceneRevision` holds no camera

The frame carries no camera, deliberately. A pan or a zoom changes no geometry
and no paint order, so folding the camera in would move `sceneRevision` on every
wheel event and destroy its only use. Asserted both ways: panning and zooming
leaves the revision alone, and moving one coordinate by one unit moves it.

`sceneRevision` is `fnv1a64` through `diagram-core`'s `hashContent` —
**non-cryptographic**, like that package's own caveat. It detects change; it
proves nothing.

## Conservation

Every occurrence of the view is either an item of the frame or an entry of
`exclusions`, exactly once. `sceneOccurrenceCount(frame)` is that sum and a test
compares it with the view's own count, including under the cascade that removes
most of the view. An occurrence dropped in silence breaks it, and an empty scene
cannot satisfy it unless the view was empty too.

## The graph edge this slice does not pose

`docs/graph-dataviz-architecture-dag.json` declares `diagram-canvas → graph`.
This slice does **not** pose it, and `tests/no-dom.test.ts` forbids the import so
the omission is enforced rather than merely intended. The reason: this scene is
built from **persisted view geometry**, where every rectangle carries its own
width and height, so there is no layout to run and no drawn radius to derive.
The layout engine (see Layout) does not change that: it writes such geometry
into a `ViewDocument` and imports nothing from `@sentropic/graph`.

When the canvas later hit-tests a **graph-rendered** scene — nodes sized from
`nodeSizes` through `drawnRadius`, edges tessellated into curves — it MUST consume
`packages/graph/src/render-geometry.ts`, which declares itself the single source
"so Canvas2D, WebGL, and the hit-test all consume ONE computation". Recomputing
those radii here would be the hit↔render drift that module exists to prevent.
That is the next slice's obligation, and it is written down here so it is not
rediscovered.

## Type glyphs and key in DiagramView

Set a graph card's `marker` to `{ kind: "archimate", name: "application-component" }`.
For a semantic source, pass `markers` beside `document` and key it by occurrence
ID when supplying a view, or by entity ID otherwise. `archimateMarkerNames`
from `@sentropic/diagram-canvas/views` lists the accepted element type IDs. These
IDs represent types with a standard corner glyph. The card uses the type's
English or French name as its kicker.

Set `typeKey: true` on DiagramView or in the options to `planView`. Atlas,
ArchiMate and Simple put the glyphs and localized names of the visible, unfolded
types in one legend with the existing colour swatches. The legend sits below
the drawing and is included in print and `serializeView(plan)`. For semantic
ArchiMate entities the option also selects the standard type marker unless the
source specifies an explicit marker. Existing views default to `typeKey: false`.

## Decision dossier (`./decision-dossier`)

The headless half of the decision dossier: no DOM, no framework. The Svelte
component `DecisionDossier` sits on it, and the Vue and Preact wrappers will.

```ts
import { createDecisionDossierController, validateDossier } from "@sentropic/diagram-canvas/decision-dossier";

const controller = createDecisionDossierController({ document, storage, onAnswer });
const stop = controller.subscribe((state) => render(state));
controller.choose("storage", "object-store");
controller.setComment("storage", "After the summer.");
controller.setGeneralComment("Seen.");
controller.submit(); // calls onAnswer({ answer, yaml })
```

- **Document**: a title, a context, questions with options, annexes. The types
  live alone in `src/decision-dossier/types.ts`, which imports nothing: that
  file is meant to move to Engram. Option ids are unique within their question.
  This is not the Focus `DecisionDossierDocument` (`sections`) that the
  `st-decision-dossier` element reads, and there is no adapter yet.
- **Validation** covers the structure only. `validateDossier` returns the issues
  that block, and the advised lengths apart as `advice`, which never blocks.
- **State**: one choice and one comment per question, one general comment.
  Nothing is selected at the start, and the YAML reads `choix: sans_reponse`.
  `clearChoice` goes back to it. With `initialChoice: "recommended"`, an option
  the reader left as is carries `preselection: true`.
- **Replacement**: pass `draft: previous.draft()` to the next controller. It keeps
  the choices and comments of the questions that remain, for the same `ref`.
- **Storage** is injected: `load(key)` and `save(key, value)`, sync or async. A
  failure sets `storageStatus` to `failed` and keeps the draft in memory. A draft
  written by a newer version is neither read nor overwritten.
- **Read-only mode** reads the stored draft to show the choices, ignores every
  change, and neither saves nor emits.
- **YAML**: `controller.yaml()` is the one answer the reader copies. Every author
  or reader string is quoted when YAML could read it as something else.
- **Visuals** exist at every level: `diagram`, `chart`, `image` (alternative text
  required) and `component`. `createDossierVisualRegistry(...).extend(...)` adds
  a kind with its renderer. `dossierSceneInput` turns a diagram visual into the
  inputs of the scene host. It has its own subpath, `./decision-dossier/scene`,
  so that the controller loads no diagram code.
- **Author content** is never HTML: `parseDossierText` returns text tokens, and
  `sanitizeVisualProps` drops event handlers, inline styles, raw HTML and unsafe
  URLs.

## What is not covered yet

| Not here | Owner |
|---|---|
| Selection state, marquee lifecycle, focus, keyboard traversal | next `GD-M2-CANVAS` slice |
| Geometric port editing (moving a port along a side, re-siding it) | next `GD-M2-CANVAS` slice, by SPEC 3.5 |
| Annotations and circling | `GD-M2-CANVAS`, later |
| Framework adapters (Svelte / React / Vue / Angular) | `GD-M2-DS-PRESENTATION` and the four DS packages |
| Rendering: SVG, Canvas2D, WebGL, export | `@sentropic/graph`'s renderer and later slices |
| Labels in the scene | the layout engine measures text through an injected function and places labels (`placeEdgeLabels`); `SceneFrame` still carries no label item |
| The group box of a collapsed group, and aggregate edges | later; this lot evaluates the `collapsed` flag and nothing more |
| Projection, `LayoutOutcome.inverse` | `@sentropic/graph/processing`, already delivered; the L-R1–L-R11 layout is here (see Layout) |
| Lasso and polygon selection | later; point and rectangle are what a selection needs first |
| A spatial index (quadtree, grid) | not yet warranted — see below |
| The renderer's viewport part of L-R7 (measure the effective content width, set the box to exactly it, pass it as `W`, re-lay out on change) | no renderer lives in this package (L8): `targetWidth` carries the measured width in, covered by `tests/layout/ac-l8-geometry.test.ts`; the box-setting itself stays not covered |

### Why no spatial index

Hit testing is a linear scan over `SceneFrame.items`. Measured on this machine
(Node v22.22.1) rather than assumed, with `scripts/` untouched — see
`spec/SPEC_EVOL_GD_M2_CANVAS.md` §6 for the figures and the command. An index
would be the right answer above a node count this slice's scenes do not reach,
and adding one before the measurement said so would have been a second spatial
structure to keep correct. `packages/graph` already holds two private ones
(`OccupancyGrid` in `gitflow-labels.ts`, the Barnes-Hut `Quad` in
`processing/graph-layout.ts`); neither answers a point query, and neither is
exported.

## Layout

`layoutDocument(document, options)` is the layout engine of SPEC §10.5: it
implements the rules L-R1–L-R11, written in this repository from the rule text.
Pure TypeScript in `src/layout/`, no DOM, no dependency beyond
`@sentropic/diagram-core`.

**Input.** A `diagram-core` `SemanticDocument` under `generic@1`: `node` and
`container` entities, `link` relations, nesting through the `contains` tree, with
no view and no geometry. It goes through `validateDocument` first; an invalid
document is refused with those diagnostics, verbatim (`document-invalid`). A
relation or entity the engine does not lay out (`association`, another profile)
is refused by name, never dropped. `options` holds the profile registry, the
effective viewport inner width (`targetWidth`, content-box CSS px, measured by
the renderer — or the host acting for it — at layout time, never a wider nominal
host width) and a **text measurer**: the engine has no font metric source, so
the host injects one, and must draw labels with the same one. Tests use a
fixed-width measurer.

**Output.** A `diagram-core` `ViewDocument`, which `validateView` accepts, and
no other structure to persist:

- one entity occurrence per entity, with its bounds; containers have `z` below
  nodes (outermost lowest), nodes `z = 0`;
- one relation occurrence per `link`, whose `waypoints` are the whole route,
  dock to dock, source to target (`relationRoute` reads it back); `contains` is
  drawn by nesting and has no relation occurrence;
- one port occurrence per semantic port a link targets, with the side, slot order
  and anchor the docking chose — one shared occurrence per port, except parallel
  ends, which each take their own occurrence identified by relation and role;
- `presentation.camera.zoom` is the L-R7 scale.

The call also returns `fit` (direction, size at scale 1, zoom, `pans`, `phone`)
and `warnings` for what it could not fully satisfy (`label-unplaced`,
`label-budget-exhausted`, `route-obstructed`, `row-fill-partial`), reported
rather than dropped. A zero, negative or non-finite `targetWidth` is refused
as `target-width-invalid`, with no view and no scale.

| Rule | What the engine does | Fixture |
|---|---|---|
| L-R1 side choice and lone edge at the centre | flow side first when separated on that axis; cross side on along-flow overlap; greater centre-offset axis on double overlap (horizontal on a tie); ancestor pairs on the inner entity's nearest wall (ties east, south, west, north); self-loops out east/south, back north/west; a lone end at the exact centre | `tests/layout/rules.test.ts`, `tests/layout/amended.test.ts` |
| L-R2 shared side spread symmetrically | slots by the representative end's other centre (smallest by relation id, role), ties by slot key; a parallel end never takes the port key (`~port` for a non-parallel port end, else `relation#role`); `s` from `slotSpacing`, raised for labelled sides, node growth to `s(n+1)` effective from the next attempt | idem, `tests/layout/sol-pass2.test.ts` |
| L-R3 bends minimised after docking, route tie-break | A* on boundaries, channel midlines and clearance points; bend count first, weighted length next (×3 on another pair's units, same-pair units forbidden); ties by frontier (estimated cost, then row, column, heading); checked against an independent 0-1 BFS oracle | idem |
| L-R4 row constitution, alignment and fill | rows constituted once per attempt from the pre-row geometry — one rank top-to-bottom, one overlap component left-to-right split into rank-compatible rows (never two of one rank); rank start and rank extent, or common cross start and size, with push-down to the minimum separation including any L-R10 `siblingExtra`; at most 20 rounds, else `row-fill-partial` for that level | idem, `tests/layout/ac-l8-geometry.test.ts` |
| L-R5 flow direction, measured after labels | both drawings finalized (L-R10 attempts complete) before comparing the bounds-union widths `B` (`xmax − xmin` over entity rectangles, dock-to-dock routes and placed label boxes): left-to-right when `B_lr ≤ W`, else top-to-bottom when `B_tb ≤ W`, else the narrower, top-to-bottom on a tie; a function of graph and `W` only | idem, `tests/layout/ac-l8-geometry.test.ts` |
| L-R6 rank, cycles, self-loops, sibling order | per-level lifted edges, same-member lifts skipped; self-loops skipped everywhere (no rank, no dummy, direction kept); cycles broken in ascending relation id (greatest on each cycle reversed, ranking only); longest-path rank; one dummy per intermediate rank (`~`-suffixed, after entities); barycentre from key order, at most 24 sweeps, (weight, key) sort, best seen kept | idem, `tests/layout/sol.test.ts` |
| L-R7 target width, scale and phone fallback | `W` is the effective viewport inner width; `s = min(1, max(0.75, W / B))` on the chosen finalized union width (`B = 0`: left-to-right, zoom 1, no pan); pans exactly when `B·s > W`; the reported width is `B`; L-R5 chooses at every width | idem, `tests/layout/ac-l8-geometry.test.ts` |
| L-R8 edges across containers | every node and container is an obstacle, grown by `clearance`, except the strict ancestors of either end; segments run on grown boundaries at most; the only exception is `route-obstructed` | idem |
| L-R9 parallel edges | a relation is parallel when another shares its unordered entity pair (direction ignored; two self-loops on one entity are parallel); never a shared slot at either end, including on a shared port; same slot order at both ends; a grid unit used by an edge of the same unordered pair is forbidden to the next | idem, `tests/layout/sol.test.ts`, `tests/layout/sol-pass2.test.ts` |
| L-R10 edge labels | centred, unrotated, on the longest holdable segment (decreasing length, ascending index; ascending relation id across labels); otherwise at most 12 placement attempts, one composite request per label per attempt (rank plus every sibling amount, by maximum, effective next attempt; the 12th attempt's requests are recorded, never applied); canonical gap (nearest, deepest, lowest rank, earliest level); every blocker evaluated, both transformations independently; a cross-flow too-short segment is closed for requests; (c) only for a lane-owned blocker; the cap rejects one transformation only; progress-guard withdrawal is budget, never proof; `label-unplaced` only when every segment is proof-closed under (a)–(d), otherwise `label-budget-exhausted`, never merged | idem, `tests/layout/sol.test.ts`, `tests/layout/sol-pass2.test.ts` |
| L-R11 legend | none: the view holds no legend occurrence, group or field, and the options have no switch | `tests/layout/rules.test.ts` |

Determinism: the same document laid out twice, and with its entity, relation
and `contains` records shuffled, gives byte-identical `serialiseView` output
(`tests/layout/determinism.test.ts`). Time: a document of 40 nodes in 3 nesting
levels (9 containers, 44 links, 4 labels, one cycle) lays out in a median of
about 9–15 ms on the development machine (Node v22.22.1), against a 1000 ms
budget in `tests/layout/performance.test.ts`, which prints the figure.

Limits, stated rather than hidden:

- A label is `label-unplaced` only when every segment is proof-closed on the
  final geometry: no requestable transformation and every failing dimension
  under (a) across-flow and too short, (b) a flow-aligned deficit with no
  crossing or holding gap, (c) a lane-owned shape spanning the padded label on
  both sides, (d) lane and blocker sharing one member at every pairing. One
  fixture per reason lives in `tests/layout/amended.test.ts`, each
  re-evaluated with `residualUnplaceable` and `diagnoseLabels`; (e) over the
  cap, the progress-guard stall and the request outstanding after 12 rounds
  are the three `label-budget-exhausted` exits, pinned in the same file.
- A label that still has a widening request after the 12th round is
  `label-budget-exhausted`, never `label-unplaced`. Seen on the 40-node
  fixture laid out left to right (`relation:x4`, a hand-off label thrown over
  the top of the drawing), pinned in `tests/layout/rules.test.ts`.
- A docking point on an entity occurrence is held as the first or last waypoint:
  a relation occurrence endpoint drawn on an entity cannot hold one, and a port
  occurrence may only draw the relation's own semantic port
  (`diagram-core/src/validate.ts`, the `occurrence-endpoint-mismatch` check).
  `buildScene` therefore adds a stub from the entity's centre to that first
  waypoint (`src/scene.ts`), which lies inside the entity and is painted under it.
- Cross positions come from barycentric isotonic placement per level, not a
  global straightening pass: a long edge can bend around a rank where a lane is
  not aligned with its docks. L-R3 holds for the docks it gets.
- Semantic ports no link targets get no port occurrence.

## Source tree

```
src/transform.ts    the camera contract and the one world -> device composition
src/geometry.ts     rectangles, points, segments, polylines; the two conventions
src/visibility.ts   filter evaluation, the cascade, the exclusion reasons
src/scene.ts        SceneFrame, port anchors, relation routes, paint order
src/hit.ts          point, region and device-space hit testing
src/layout/         the layout engine, L-R1–L-R11 (see Layout)
tests/              8 suites; types-nominal.test.ts is a COMPILER test
tests/layout/       one fixture per layout rule, contract, determinism, time budget, h2a dossiers
```

## Gates

```
npm run --workspace @sentropic/diagram-canvas build   # tsc -> dist
npm run --workspace @sentropic/diagram-canvas check   # tsc over src AND tests
npm run --workspace @sentropic/diagram-canvas test    # vitest, node environment
```

`check` compiles the tests on purpose. `tests/types-nominal.test.ts` proves the
nominal references survive this package's boundary with one `@ts-expect-error` per
illegitimate assignment; widen `sceneItemOf`'s parameter to `string` and `check`
reports three × TS2578 ("Unused '@ts-expect-error' directive") — measured, not
assumed. Remove one key from `REASON_KEYS` and it reports TS2741 naming the
missing reason.

Unlike `node --test`, `vitest run` exits **1** when its include pattern resolves
to nothing (measured: `npx vitest run --root packages/diagram-canvas
'tests/**/*.nomatch-zzz.ts'` prints "No test files found, exiting with code 1").
So this package's test gate cannot go green on an empty set, and needs no file
floor of its own.

## Row-pack placement (DC-2a)

Spec: `spec/SPEC_EVOL_DC2A_ROWPACK_AUTOLAYOUT.md`. Every measured view
(`layoutMeasured` / `layoutFolded`) is row-packed: every level, the root and
each expanded zone alike, is shelf-packed toward a 16:9 outer aspect. The
optional `rowPack` option only tunes the objective (target aspect, tall bias,
empty penalty, hysteresis); absent or empty, the DS defaults apply.

- `packRows` / `packColumns` (`layout/pack.ts`) fill boxes into shelves in
  declaration order, score each candidate on its distance to the target aspect
  (taller than target is penalised more) plus a shelf-slack term, and never
  reorder siblings. With two boxes or more, the candidate that stacks every
  box in one single vertical column is inadmissible in both forms.
- `chooseOrientation` scores both forms per level and keeps the lower total
  score, so the orientation follows the fold state. The result reports
  `orientations` per level key (`"root"` or the placement-parent representative
  occurrence id); a host feeds it back as `previousOrientation`, and a level
  whose two scores are closer than `orientationHysteresis` keeps its previous
  orientation.
- Authored `hints.grouping` partitions a level before packing: each group is
  its own sub-level packed in its authored direction — `rows` = horizontal
  shelves read left to right then down, `columns` = vertical shelves read top
  to bottom then right — and the ungrouped siblings form one more packed run
  (orientation key `<level>#rest`). Both directions changed meaning with
  DC-2a: `rows` used to be one vertical stack and `columns` one horizontal
  row. `gapAfter` replaces the base gap after its group.
- Sibling gaps are the base gap on both axes (`metrics.rowGapInline` /
  `rowGapBlock`, default 24, tokens `diagramZone.childGapInline` /
  `childGapBlock`). Placement is two-pass: pass 1 packs at the base gaps,
  routes and places labels, and its shelves are frozen; later passes widen
  only the gutters in which a label had no room — by the label thickness plus
  its two margins, never past `metrics.gapInlineMax` / `gapBlockMax`
  (default 32) — and release every widened gutter that ends up holding no
  label. The root uses the same gaps and never `rankGap`. A gap hint (or a
  `gapAfter`) above the cap refuses as `layout-hint-invalid`; an invalid
  objective refuses as `row-pack-invalid`.
- `hints.rootOrder` gives the root reading order; `hints.ordering` keeps
  giving it per zone.
- Routes: an edge whose two ends share an expanded container stays inside the
  content box of that container (`RouteRequest.within`); the title band of an
  expanded container is an obstacle for every route. A labelled edge between
  two side-by-side boxes docks both ends on one same side and runs along the
  lane under (or over) them, where its label fits.
- Labels: the result carries `labelBoxes`, the box of every placed edge
  label by relation occurrence id. A label sits on its route but not
  necessarily centred on it (`placePackedLabel`); one the capped gutters
  cannot hold has no box and one `label-unplaced` warning. A host draws labels
  from `labelBoxes` and unions them into its fit bounds.
- `layoutFingerprint` (`layout/fingerprint.ts`) is the cache-key digest of a
  measured call over resolved numbers: fold state, row-pack objective, gaps
  and caps, previous-orientation map, hints, token numbers, engine version.
  `createLayoutCache` wraps the complete call using this fingerprint (DC-2b).

`camera.ts` holds the pure half of the camera contract (spec §5):
`cameraFit` frames the scene bounds on both axes against the 16:9 fit box
(`fitW = viewW`, `fitH = min(viewW × 9/16, 0.85 × windowH)`), never above the
maximum display scale (0.62: readout 100 %, a card renders at about
285 × 124 CSS px) and holds a fit at the readability floor (0.30: an 18 px
edge label renders at 5.4 CSS px) when the drawing is larger, reporting
`pans`; `clampZoom` and `zoomReadout` complete it. Given a `zoomQuantum`, the
applied fit is floored to that grid, never rounded up past the fit box;
`sceneFit` passes `FIT_QUANTUM` (1e-3), and a scene host prints that one zoom
everywhere: world transform, camera state, `data-zoom`, `--st-diagram-zoom`,
flow hit size and painted-bounds read. No DOM lives here: a scene host passes
its measured sizes in.

The acceptance scenes, the §7 metrics helper, the column baseline as recorded
before the placement changed (`baseline.json`), the numbers of the shipped
engine (`after.json`), the gates it misses by name (`misses.json`), the fold
stability pins (`stability.json`) and the §7.5 tuning grid (`tuning.json`)
are under `tests/layout/dc2a/`. Measured-path timings: the three cluster
scenes (25–32 boxes, 20–23 links) lay out in a median of 112–176 ms, against
the 1000 ms budget of `tests/layout/performance.test.ts`.

## DC-2b performance

`createLayoutCache()` is an opt-in, framework-neutral wrapper over the complete
layout and routing pipeline. Each host owns one instance, or receives a cache
from its caller. Defaults are **32 entries** and **16 MiB** of estimated UTF-8
view, measurement and label-box bytes, with LRU eviction. Refusals and oversized
results are returned without retention. `has()` leaves counters and recency
unchanged; `clear()` releases entries; idempotent `dispose()` permanently disables
hits and insertion. Statistics remain cumulative after either operation.

Keys consume the DC-2a fingerprint and include target width, compatibility
metrics (including the effective `hints.rankGap` override), document/presentation/source-view content, profile declarations and
bindings, and a version plus role probe of the injected measurer. Effective
folds are sorted and deduplicated. Compatible previous-orientation fixed points
reuse the original entry; a genuine hysteresis flip misses. Orientation aliases
are bounded too. Camera and motion tokens are excluded; layout tokens invalidate.
Documents, views, presentations and profile declarations must remain immutable:
their content digests use per-instance weak keys. Replace a measurer reference
or update its optional `version` when its metrics change. Production hits return
the original result by reference; `verifyImmutability: true` additionally checks
the stored view on every hit and throws on caller mutation.

The `@sentropic/diagram-canvas/diagramSceneModel` subpath exports the shared
presentation model and the named `SceneLayoutCache` host type. `LayoutCacheConfig`
aliases the existing cache options. `layoutScene({ cache, ...input })` uses that same seam for
both hosts; `resolveScene` reads emitted label boxes and measured label lines
without repeating placement or measurement. `sceneContentSize(result)` and
`SceneModel.contentSize` expose the union size at zoom 1 (zero when absent,
refused or empty). Camera fit, zoom and placement remain pure calculations over
the current scene, including on container resize. No scene frames are retained
per fold state, and the engine creates no background work or rendering resources.

Measured in Vitest/Node 22.22.1 on 2026-11-12, with the existing 10 s timeout:

| Gate | Witness/test | Measured | Bound |
| --- | --- | --- | --- |
| AC-P1 stress heap | `cache-performance.test.ts`, cache + `resolveScene`, 240 complete fold/unfold cycles after two warm-up cycles | 0.239 MiB | ≤ 5 MiB |
| AC-P1 idle heap | Same, 60 s virtual time + 500 ms real drain | −0.003 MiB | ≤ 1 MiB |
| AC-P2 idle | `diagramSceneModel.test.ts`, 60 s virtual + 1 s real drain; source guard | 0 timer/frame/observer/worker/layout calls | 0 |
| AC-P3 revisit | `vue-globale/after`, 240 hits | 0.098 ms p95; 2 entries, 91,807 bytes | ≤ 5 ms; ≤ 32 / 16 MiB |
| AC-P3 capacity | `cache.test.ts`, two passes over 32 states, then a separate 40-state sequence | 32 hits / 0 evictions; 8 oldest evicted for 40 states | 32 retained states |
| AC-P4 model camera | 120 pan + 120 zoom steps and resize | 0.025 ms p95; 0 cache/scene/measurement calls | ≤ 16.7 ms; 0 calls |
| AC-P5 engine disposal | Ten create/fold/dispose cycles per sample | 0.194 MiB; 0 retained entries/bytes | ≤ 2 MiB |
| AC-P6 shared size | Refused, empty and laid-out results | Exact `fit.width` × `fit.height`, or 0 × 0 | Exact equality |
| M3 engine/model | 600 actions, including 240 stress toggles | Worst 184.849 ms | < 1800 ms |

Heap numbers use V8 forced GC before each reading, an event-loop turn between
two collections, and median-of-three samples. The ten-cycle disposal samples
are separate tests so each fits the unchanged timeout. Cold cache calls have
median/worst **198.878/245.786 ms** on `vue-globale/after`, and
**61.465/64.943 ms** on `largeDocumentSpec()`; neither reaches the 900 ms worker
follow-up trigger. These are engine/model measurements; host integration gates
are listed in [the host handoff](../../patches/DC2B_HOST_WIRING.md).

Reproduce from `packages/diagram-canvas`:

```sh
rtk npx vitest run --maxWorkers=1
rtk npx tsc -p tsconfig.check.json
rtk npm run build
```

For printed measurements, use `rtk proxy node ../../node_modules/vitest/vitest.mjs
run tests/layout/cache-performance.test.ts tests/presentation/diagramSceneModel.test.ts
--disableConsoleIntercept --reporter=verbose --maxWorkers=1` (one shell command).

## Process cards (Archify anatomy, owner 10/12)

> **Unpublished — do not use as a reference or example.** `process@1` swimlane
> model: never validated; unpublished as a reference at the owner's request
> (21/12); engine retained pending a later purge lot. The anatomy below
> documents the retained engine only.

A `process@1` step paints as a card, and that card has its own anatomy:

- **16:9, always.** `PROCESS_CARD_BOUNDS` keeps the width on a multiple of 16
  (`144 × 81` … `160 × 90`), so the height is the exact ratio on whole pixels,
  and `measureProcessBox` rebuilds the height from the width whatever rect a
  host hands in — a width outside the bounds is snapped into them first, so
  `width: 180` measures `160 × 90` and never `180 × 101`. `measureProcessCardBox`
  is that measurement on its own; `measureProcessStepBox(title, subtitle,
  numbered, measureLines)` keeps the shaped box and its original signature. The
  component card ratio (`460 × 200`) is never used here; `dataflow@1` lineage
  nodes keep their shaped, text-driven box.
- **Option B surface.** The card is tinted — `color-mix(in srgb, <role> 14 %,
  var(--st-semantic-surface-raised))` — only when the **view declares a palette**
  for the step's `category`: through the presentation `categoryTokens`, or
  through the figure `palette` prop (which wins). A category the engine invents
  for an undeclared palette still frames the card, but never tints it. The paint
  is exposed as `data-process-surface="tint" | "neutral"`.
- **Centred content, no icon.** The title and subtitle block is centred
  horizontally *and* vertically in the whole card; no component icon, no accent
  bar, no fold button.
- **Optional corner number.** `stepNumber` (`1`, `2`… or an authored `A`, `B`…)
  paints as a bare 12 px text run in the top-left corner,
  `data-process-step-badge=""`, and never shifts the centred block;
  `createProcessFlowExtension({ numbered: false })` removes it, the authored
  `stepNumber` values included. 12 px is the number's size **in the card's own
  144–160 px frame**. At full scale it paints at 12 px. In the 320 px example
  the retry lane widens the diamond to 336 units. At the measured figure scale
  the number paints at 11.2 px (`12 × 0.934`). At 390 px it paints at
  7.5 px on the two-lane flow (`12 × 0.623`) and 4.3 px on the left-to-right
  flow (`12 × 0.361`).
  The 9 px readable floor therefore holds from a painted scale
  of 0.75 (`0.75 × 12 = 9`) — the floor the L-R7 fit rule allows, not what a
  390 px column actually paints a left-to-right flow at. Below it the number is
  a corner marker, not body text: holding 9 px at that 0.361 would need a
  24.9-unit run inside a 144-unit card, 17 % of its width and 31 % of its
  height, louder than the 14 px title it marks — which itself paints at 5.1 px
  there. The inset is shape-aware: a square-cornered card keeps
  `x = 8`, while a capsule (`start`/`end`), a `decision` chamfer, a `source`
  slant and a `store` rim move the number right until its em box clears their
  own outline, so no variant paints the number across its border. Every card
  ships through `renderProcessCardSvg`, the one painter the Svelte and Vue hosts
  share, so the anatomy cannot drift between them.
- **Branches stay side by side on a phone.** By default, a top-to-bottom flow
  keeps siblings in one row whenever the band fits the target. If the measured
  cards overflow, the layout tries the narrowest 16:9 card
  (`PROCESS_CARD_BOUNDS.minWidth`, 144 px) before anything stacks. A diamond
  with two long titles measures `160 + 24 + 160 = 344` px. That fits at 390 px.
  At 320 px the same diamond stays two-up by narrowing both cards to give
  `144 + 24 + 144 = 312` px. Only a band that still overflows with 144 px cards
  stacks into one reading column (a three-way fork needs `3 × 144 + 2 × 24 = 480` px),
  because one column chains the branches, runs every bypass route down the same
  side of the column and lands the routes on half-length final runs.
  `NARROW_LABEL_RESERVE` (48 px) is the route-and-label gutter of the opt-in
  `processRowWrap` path only: that path wraps its ranks onto rows instead of
  stacking.

## Numbered flows (DC-2c.1)

Measured layouts support `flows.fanOutMax` (default 4), `countTemplate`, engine
flow tokens, bundles, arrows, badges and internal targets. The pure
`@sentropic/diagram-canvas/flowModel` subpath owns interaction semantics and
static `flowMarksSvg`; selection/filter changes require no layout. Shared host
acceptance cases are imported directly from unpublished `test-support` source. See
[the contract, Vue handoff and limitations](../../docs/DC2C_NUMBERED_FLOWS.md).

## Diagram conventions and opt-in lints (DE-2)

- **Arrow direction (`source` = initiator of the action):** on every directed
  relation (`arrowhead !== "none"`), the `source` endpoint denotes the
  initiator of the action and the `target` endpoint denotes the receiver.
  Because initiation cannot be inferred from graph topology alone, the
  `arrow-direction-convention` diagnostic is **opt-in**
  (`conventions: { arrowDirection: true }`) and evaluates only edges that
  declare initiator metadata via the semantic relation's `attributes.initiator`
  text attribute or via `conventions.initiators`.
- **No opaque acronyms as zone tags:** a zone tag (`kicker`) should carry a
  descriptive label alongside any acronym (for example
  `"IAM — Identity & Access Management"` or `"VPC · Réseau privé"`), never a
  bare unexplained acronym. The `zone-tag-opaque-acronym` diagnostic is
  **opt-in and non-blocking** (`conventions: { zoneTagAcronyms: true }`) and
  defaults to an allowlist (`DEFAULT_ZONE_TAG_ACRONYM_ALLOWLIST`) covering the
  existing product kickers of `DLR-315` (`H2A`, `SENTROPIC`, `ENGRAM`,
  `DESIGN SYSTEM`, `SENTROPIC & 3RD PARTIES`, `SENTROPIC & TIERS`). Both lints
  are also callable directly via `lintArrowDirection`, `lintZoneTagAcronyms`,
  and `lintDiagramConventions`.

## Projected model chain (E1)

One documented chain from a projected model to the three render targets,
with no dependency on the upstream model owner (REQ-R7-19). The input is a
static generic fixture in the projected-model shape (`test-support/
projectedChainFixture.ts`): a `generic@2` semantic document, a typed
presentation (compact `v2` anatomy, `icon: "none"`), DE-2 link-style words,
and a validated `ds-layout-hints@1` `auto-pack` payload lowered via
`lowerLayoutHints`. Under `ds-layout-hints@1`, only `auto-pack` executes on
a typed projected view (`layered-flow` is refused on typed views and limited
to `generic@1` without a typed presentation). The chain is:

```
projected model  →  layoutMeasured (auto-pack @1)  →  resolveScene  →  SceneModel
                                                       ├─ Svelte DiagramSceneFigure (latest)
                                                       ├─ Vue DiagramSceneFigure (next / vapor)
                                                       └─ renderSceneSvg (@sentropic/diagram-canvas/diagram-render)
```

- `layoutMeasured` / `layoutFolded` (`layout/measured.ts`) lays the
  projected document out after `resolveScenePresentation`; `layoutScene`
  (`presentation/diagramSceneModel.ts`) is the shared seam both hosts call
  before `resolveScene`.
- `resolveScene` (`presentation/diagramSceneModel.ts`) turns a laid-out
  result into the one `SceneModel` every target renders: same nodes, same
  edges, same geometry, same bounds, same link legend.
- `renderSceneSvg` (`@sentropic/diagram-canvas/diagram-render`) runs the same
  `layoutScene` + `resolveScene` pair and serialises the model; the Svelte
  and Vue hosts (classic and `/vapor`) wrap the same pair and paint it live,
  including inner and outer zone fold/unfold with relayout, link re-routing,
  depth restamping, and legend updates.
  The optional `onComponentLayout(node, layout)` callback exposes the exact
  nested card or zone geometry used for SVG output. The same entry point
  exports `isNarrowLayoutWidth(width, profileRefs?)` so hosts can apply the
  planner’s breakpoint when validating narrow drawings.
- Verification gates over the fixture:
  - Headless schema, `ds-layout-hints@1` validation/`layered-flow` refusal,
    engine + `renderSceneSvg` geometry/paint/legend contract, and fold/route-spacing
    (`conflictCount === 0` across every fold state):
    `tests/presentation/projectedChain.test.ts` and
    `tests/presentation/projectedChainFold.test.ts`.
  - Three-target rendered parity (Svelte `DiagramSceneFigure` DOM, Vue
    `DiagramSceneFigure` DOM, and parsed `renderSceneSvg` SVG at the same
    `1440 × 900` viewport basis) plus live inner/outer fold/unfold contract:
    shared in `tests/host-support/projectedChainHostContract.ts` and executed
    by `packages/components-svelte/src/lib/DiagramSceneFigure.projectedChain.test.ts`,
    `packages/components-vue/src/diagram-projected-chain.test.ts`, and
    `packages/components-vue/src/vapor-runtime.test.ts`.

### Fold performance

The synthetic fixture in `tests/fixtures/synthetic-foldable-scene.json`
has 23 containers, 47 cards and 43 links. The equality test compares every
label-detour invocation against the original enumeration across 45 fold sets.
The serial Node guard in `tests/layout/fold-click-perf.test.ts` allows 4,000 ms
for each of those states, without a layout or nominal-plan cache. This leaves
headroom for a full cold composition pass while detecting the wide-grid
regression.

Run the Chromium guard after building `@sentropic/diagram-canvas`.

```sh
CHROME_BIN=/path/to/chromium node packages/diagram-canvas/tests/browser/fold-click.browser.test.mjs
```

The browser test opens a previously unvisited zone during idle precomputation,
returns to the folded view, selects a prewarmed preset and opens all zones from
a cold preset. It measures both the
first frame after the click and the frame displaying the new geometry. Both
hosts must respond in 100 ms, display cold geometry in under 1,000 ms and show
the prewarmed geometry within 100 ms. Svelte and Vue callers can pass
`foldPresets` as an ordered list of additional fold sets to precompute.
In both hosts, the fold camera uses the theme duration capped at 100 ms.
Set the `cameraTransitionMs` prop to override it, or to `0` for an instant
transition. The system's reduced-motion preference also disables it.

## ArchiMate slide shapes v1

Use `@sentropic/diagram-canvas/diagram-shapes-v1` for expanded `archimate@2`
views projected to `engram.diagram-pivot/0.2.0`. The three data exports are
`./contracts/diagram-shapes.v1.json`, `./contracts/slide-16x9.v1.json` and
`./contracts/slide-16x9.v1.sha256`. The frame on the wire is `slide-16:9`.

1. Run `layoutScene` and `resolveScene` without a host viewport. Pass
   `createDiagramShapesV1` the resolved scene, validated pivot, view ID,
   exact Canvas and Core versions, target width, versioned measurer and
   effective JSON options. Include hints, metrics, presentation, locale,
   empty collapse state, legend setting and any other controls. Supply
   separate projected zone rectangles and final dock directions when
   available. A corner requires explicit side evidence. A successful
   result contains `shapes`. A refusal contains only diagnostics and status.
2. On read, project the envelope independently and use the requested frame.
   Check the approved contract triple and use a trusted producer or a
   separately verified instance digest. A hash alone authenticates no
   producer. Pass raw JSON when duplicate keys have yet to be checked.
   Supply approved Office theme pins in `policy.approvedThemes` for bound
   scenes and independent original geometry in `policy.preserved` for
   authored placements.
3. Validate the resulting geometry on the projected pivot with
   `validatePivotPlacements`. The deck adapter owns rank checks and theme
   agreement. Folded views, ERD, unrepresented decorations, missing labels
   and lost bundle members require refusal. Native presets can lose icons
   and approximate bends. Keep the writer's loss report and strict checks.

```ts
import { validateDiagramShapesV1 } from "@sentropic/diagram-canvas/diagram-shapes-v1";

const result = validateDiagramShapesV1(input.shapes, projected.pivot, input.frame, policy);
if (result.status === "refused") return result;
const { placement } = result;
```

All geometry remains in top-left, right/down scene units. The outer frame
centres the outward-rounded bounds with at least 16 units of padding on
each side. The writer fits the frame uniformly into the actual slot and
rounds once to EMU. The layout aspect target and the outer frame are
independent. The r7 reference still misses the ±2% target and reports
`aspect-unreached`.

### Replay and approval

The pin hashes the canonical JSON of `{schema,rules}`. The instance hashes
`{pin,body}`, and geometry hashes its fields excluding `digest`. Pin the
fixture file's raw SHA-256 independently of the co-shipped receipt.
The fixture is neutral and synthetic. Its source digest covers the reduced
M1 document and its projection digest covers `{semanticSubgraph,viewDocument}`.
The commit identifies the original M1 input. The fixture stores the peer's
projection under `expected.pivot` for offline replay. Production readers
must project `input.envelope` themselves.

The two targeted suites `tests/diagram-shapes-v1.test.ts` and
`tests/slide-16x9.test.ts` verify the schema, replay the synthetic scene and
check semantic mutations with recomputed hashes. For a peer cross-check,
pass the envelope from `measure()` in `tests/support/slideFixture.ts` through
Engram's `toPivot`, pass the measurement and projected pivot to
`buildFixture`, then compare Core's `canonicalBytes` of that result with the
fixture file. Run `node scripts/check-shapes-pack.mjs` from the compiled
Canvas workspace to check the npm inventory and exported reader.
