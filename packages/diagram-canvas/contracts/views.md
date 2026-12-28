# Diagram view plans

Svelte, Vue, React, Preact, Angular and static SVG consume one ordered tree.
The entry is opt-in. Load it on demand and leave existing scene calls intact.
The selection belongs to this view and leaves the semantic document, the
persisted view schema and the default static output unchanged.

```ts
const { planView, serializeView } = await import("@sentropic/diagram-canvas/views");
const plan = await planView({ document, view }, {
  notation: "simple", layout: "architecture", title: "Orders",
  prefix: "orders-1-", locale: "en", collapsed: [],
});
const svg = serializeView(plan); // for export
```

A graph of cards and links can replace the document source. With a view,
keys are occurrence ids. With only a document they are semantic ids.
Supply a stable unique XML id prefix per instance, including a separator.
Keep the original source, selected options, and a set of collapsed ids in
each host. The first document profile determines these independent defaults.

| Input | Notation | Layout |
| --- | --- | --- |
| `process@1` | `simple` | `workflow` |
| `dataflow@1` | `simple` | `dataflow` |
| `state@1` | `simple` | `lifecycle` |
| `sequence@1` | `simple` | `sequence` |
| `erd@1` | `atlas` | `erd` |
| `archimate@2` | `archimate` | `architecture` |
| Other profiles, no profile, plain graph | `atlas` | `architecture` |
| Result of `readBpmn` | `bpmn` | `file` with DI positions, otherwise `workflow` |

With a BPMN file and a different notation, omitted layout or `file` selects
`workflow`. An omitted `collapsed` uses `file.closed` for a file, otherwise
the empty set. Pass `[]` explicitly to open everything. `label` is the link
font size in world units and defaults to 18.

### Localization

Set `locale` to `fr` or `en` (regional variants work). Authored content stays
as supplied. For other languages supply `labels` explicitly. `ViewLabels`
accepts the existing scene overrides, including `collapse(title)`,
`expand(title)` and `memberCount` with `one` and `other` templates using
`{n}`. The following keys control the other generated strings.

| Key | Value |
| --- | --- |
| `arrange`, `restorePositions` | Command button strings |
| `openCall` | Function from called card title to accessible action name |
| `linkCount` | Merged flow count template containing `{n}` |
| `fieldCount` | Function from field count to text |
| `gatewayNames` | Map by `parallel`, `choice`, `inclusive`, `event-gateway`, `complex` |
| `archimateElementTypes` | Map by ArchiMate type such as `application-process` |
| `layerNames` | Map by `motivation`, `strategy`, `business`, `application`, `technology`, `physical`, `implementation` |

## Replay

Load `@sentropic/design-system-themes/css/sent-tech.css` for all four
notations and `@sentropic/diagram-canvas/views/bpmn.css` for BPMN. Set
`data-st-theme="sent-tech"` and `data-color-mode="light"` or `"dark"` on
an ancestor. Supply Inter variable weights 100–900 as `--st-font-sans`.
Wait for the font before comparing captures. Keep the viewBox and scale
the outer SVG uniformly. For a responsive plan, pass the measured stage
width in CSS pixels as `containerWidth`. Below 600 px an Atlas workflow
or default architecture made entirely of steps and inline groups stacks
in one column. Reading order follows rank, then order, then source order.
The cards fill the column at the measured width. Titles wrap at 16 px,
subtitles and numbers at 13 px. A one-line title and subtitle take 76 px.
Consecutive steps connect downwards across a 28 px gap, with extra room
for labelled links. Open subprocesses and their folds use the same column.
Lanes, pools, phases and authored grids retain their layout. An absent width selects the wide plan for export and server rendering.

On desktop the SVG's intrinsic dimensions are its size at 100%. Keep
them when embedding a small drawing. The engine derives each notation's
ceiling from its leaf width, ordinary height and title size. The reference
is an Atlas card at `diagramScene.maxDisplayScale` (460 × 200 at 0.62,
with a 32-unit title). Text can add height to a leaf. Groups enclose
their children. To reduce the ceiling, set
`--st-component-diagramScene-maxDisplayScale` on the live reader or pass
`maxDisplayScale` when preparing a static drawing.

```css
main > svg { display: block; max-width: 100%; height: auto; margin-inline: auto }
[data-toggle], [data-call] { cursor: pointer }
[data-toggle]:focus-visible, [data-call]:focus-visible {
  outline: 3px solid var(--st-semantic-feedback-info)
}
[data-toggle] > rect.hit {
  fill: transparent;
  stroke: none;
  width: max(44px, 44px / var(--st-diagram-zoom, 1));
  height: max(44px, 44px / var(--st-diagram-zoom, 1));
  transform-box: fill-box;
  transform: translate(-50%, -50%);
}
```

The last transparent `rect.hit` is anchored at the glyph centre. Its size
comes entirely from CSS. Publish the positive uniform scale in screen CSS
pixels per world unit on the drawing wrapper after mount, replacement, each
resize (`ResizeObserver`) and each camera zoom. Read the effective transform
of the group containing the controls, or the outer SVG for a fit-only host.
For example, with `const m = svg.getScreenCTM()`, when `m` is available use
`wrapper.style.setProperty("--st-diagram-zoom", String(Math.hypot(m.a, m.b)))`.
Disconnect the observer on replacement or unmount. Keep this state local
to the instance. The visible glyph stays unchanged.

* Render `ViewPlan.root` in SVG namespace. Walk children in array order.
  The tag set is closed by `Shape`. Set defined attributes using SVG spelling,
  including hyphenated names, transforms, paint tokens and fragment references.
  Adapt attribute spelling to the host binding when needed. Put `content`
  in a text node. Never insert markup. Accept only engine plans, and treat
  application-provided graphs, token overrides and prefix as trusted.
* When a narrow plan supplies `legend`, render `legend.root` below the stage at
  the measured frame width in an open, foldable disclosure titled
  `legend.title`. Fit and zoom only the drawing. `serializeView(plan)` includes
  the legend below the drawing at reading size in static output.
* The engine has measured and wrapped every line. Preserve the font, baselines,
  viewBox, nested clipping and order of markers, rules, shafts, heads and pills.
  Scale the outer SVG uniformly. Keep theme variables on its ancestor.
  `facts` holds world geometry for inspection. It has no paint instructions.
* Use `data-card`, `data-container`, `data-toggle`, `data-link`, `data-head`,
  `data-outside`, `data-label` and `data-guide` as stable hooks. A toggle is
  present only for a container or foldable table. On click, Enter or Space
  toggle the nearest card id in the collapsed list and request a fresh plan.
  Keep descendant fold state. `plan.containers` includes hidden descendants.
  A component with `facts.boxes[i].hung` names its host by id and is
  display-only. It has no fold or navigation action.
* Delegate `click` and `keydown` on the wrapper. Accept only `Enter` and
  `" "` on keydown. Resolve `event.target.closest("[data-call]")` first,
  otherwise `event.target.closest("[data-toggle]")?.closest("[data-card]")`.
  For a handled action call `event.preventDefault()` synchronously, including
  Space to suppress scrolling. Use the card's `data-card` value as `id`.
  Keep role, tabindex, accessible name and expanded state from the plan.
  After a keyboard fold and the corresponding DOM commit, restore focus with
  `wrapper.querySelector('[data-card="' + CSS.escape(id) + '"] [data-toggle]')?.focus()`.
* Increment a request counter on every new request and unmount. Apply a
  result, focus change or error only if its counter is still current. Keep
  selection and camera state in the host. The complete output survives JSON
  round trip. The input file has Maps and should be retained in memory.

## Conformance

Import `viewFixtures` from `@sentropic/diagram-canvas/views/fixtures` in the
host test suite only. For each fixture, iterate `viewNotations(fixture.layout)`
from `@sentropic/diagram-canvas/views`. Use its title, graph, layout and label size, locale
`fr` and a unique prefix. Compare the root tree, ordered hooks, text and
geometry with the static serialization in light and dark at 1440 and 390 px.
Fold each container alone, then all, then restore. Compare exactly with
the initial drawing. Check keyboard activation and that two instances remain
independent. The executable DOM replay is `tests/views/gallery.mjs` and
`tests/views/build.mjs` bundles it with the font, theme and interaction CSS.
`tests/views/view.test.ts` checks plan invariants. The Chromium sweep drives
a real click, Space and Enter, checks focus and restoration, and measures
text, frames and link labels. Keep each pill inside the drawing with at
least 12 world units between its painted edge and any arrowhead.
If the preferred positions fail, test all collision boundaries and the
intervals between them along each segment. If no seat is available, the
label stays visible above the drawing and the corresponding entry in
`facts.links` has `label.fallback === true`. The viewBox includes that pill.

From diagram-canvas after building diagram-core, run
`node tests/views/build.mjs <output-directory>`, then
`CHROME=<chromium-executable> node tests/views/sweep.mjs <output-directory> <filter-regexp> [reference-html]`.
The generated index is self-contained. PNGs and comparison results go alongside it.

## Choosing a layout

Simple, Atlas and ArchiMate support all computed layouts. Process defaults to `workflow`
(lanes as rows), dataflow to `dataflow` (stages as columns) and state to
`lifecycle` (normal path and exceptions). Use `architecture` for nested zones.
The graph's `rank` and `order` supply stage and position. `parent` alone defines
containment. The layout selects each open frame's `headerSide` before the
adapter measures the available room. The host receives fully placed shapes.
Replan from the original source on every fold so the initial order survives.

For `sequence`, provide participants in order and links in message order.
Phase bounds are inclusive message indices. A self-call loops on its lifeline.
For `tree`, containment becomes a family of branches, so every displayed node
is a leaf. For `timeline`, group dated cards under their rows and supply
`start` in minutes relative to the axis base. For `class`, use row sections
for attributes and operations and `implements` for a shared contract trunk.
For `erd`, group table cards under domain cards. Each table uses its existing
engine document and entity reference in `pins`. The table and domain fold
independently. A collapsed table keeps its measured frame and header detail.

## Read-only BPMN

Use `viewNotations(layout)` to populate the selector. BPMN requires a
process or collaboration. Use `workflow` for steps, events, gateways, lanes
and pools, or `file` to follow the positions of an imported BPMN diagram.
Those are the only layouts that preserve BPMN flow and participant semantics.
Supply a BPMN file, a `process@1` document, or a graph of process elements.
Changing a table or a state graph to `workflow` does not make it a process.

Architecture describes components and dependencies. Data flow shows data
transfers. A life cycle shows states and transitions. None defines a BPMN
sequence flow. Tables, classes, trees, sequences and timelines also have their
own semantics. Requesting BPMN for any of these eight layouts rejects
`planView`. Live readers show a localized error and clear the drawing,
including when switching from a valid process. An imported file can still
switch between its original positions and the steps layout.

Load `@sentropic/diagram-canvas/views/bpmn.css` for the light and dark colours.
For dark mode set `data-color-mode="dark"` on an ancestor. Read a decoded BPMN
2.0 XML string with the async `readBpmn` export from the views entry. Keep
the result, including the original DI map and closed sub-process ids.

```ts
const file = await readBpmn(xml);
const options = { title: "Commande", prefix: "order-", locale: "fr" };
const initial = await planView(file, options);
const arranged = await planView(file, { ...options, layout: "workflow" });
```

* On opening, omit layout and collapsed ids. DI coordinates use 2.2 world units
  per BPMN pixel. Keep the original file as the source across commands.
  Expose each entry of `plan.commands` as a button using its localized label.
  On activation, replan with that entry's layout and the current folds.
  The file layout restores positions. Use `file.closed` to reset the folds too.
* A call arrow with `data-call` carries a local called element id, falling back
  to the card id. The reader accepts a letter or underscore followed by
  letters, combining marks, numbers, underscores, dots or hyphens. It rejects
  the call if neither id qualifies. Resolve it only against the host's allowed process ids.
  Never interpret this file-supplied value as a URL or assign it to `href`.
  Use the supplied accessible label. Command and call labels can be
  overridden with `arrange`, `restorePositions` and `openCall`.
* Each host replays `files` in both positions and each `bpmnFixtures` entry
  with its graph, collapsed ids and token overrides, notation `bpmn` and
  layout `workflow`. Check adjacent lane frames and separate pools in the
  serialized export and in the live tree. Literal file colours `#RGB` and
  `#RRGGBB` take priority. Other values are ignored, including paint servers.
  Pass metric and paint overrides in `ViewOptions.bpmn` before measurement.
* `file.xml` keeps the original string. The ordered `file.elements` array
  retains the qualified names, namespace bindings, attributes and mixed
  content of every element. Parent and child indices refer to this array.
  The half-open range `[start, end)` indexes the original string. Read
  expressions, timer bodies, extensions and qualified call targets here.
  Treat these values as untrusted text. The reader rejects unknown entities
  and every DOCTYPE declaration, including one without entities. It does
  no schema validation or external resolution.
* `file.diagrams` lists the planes in file order with their raw bounds,
  labels and waypoints. Files without planes have one fallback view.
  Use `await readBpmn(file.xml, index)` to select a zero-based plane.
  DiagramView supplies a chooser for multiple planes. On opening, authored
  shapes and routes keep their exact coordinates. Task text leaves the
  type icon clear. The centre of an edge label rectangle anchors plain text
  with a background stroke. The nearest clear position is used if its
  measured bounds overlap a shape, header, arrowhead or caption.
  `file.positions.labels` keeps the original bounds. The link label in
  `plan.facts.links` describes the painted text including its halo.
  Unplaced steps in a partial diagram can use the workflow layout.
* The graph is for display. `file.dataAssociations` keeps all source
  references in order and the actual target even when an arrow is drawn
  to an activity. A drawing-only edge may end on another route.
  The reader supports horizontal collaborations and the [Component] and
  [Reference] text annotation conventions. `file.diagnostics` identifies
  preserved fields, extensions, alternate representations, incomplete
  geometry and unresolved links by source index. DiagramView groups
  these notices by reason, tag and fields, with up to three example IDs.
  Override the localized reasons through `labels.importReasons`. Neither the graph nor the SVG is an editable
  BPMN document. No XML writer or process execution is provided.

## Failures

Catch rejections from both async calls. Keep the last good drawing and
present a localized error. For `error instanceof ViewLimitError` from the
views entry, use `error.limit` as the key into the exported `viewLimits`.
These budgets apply only when reading external BPMN XML. Graphs and
document projections supplied by the host undergo structural validation
without the reader budgets. A long annotation wraps and grows vertically.

| Key | Maximum per input |
| --- | --- |
| `bytes` | 2,097,152 UTF-8 bytes |
| `elements`, `attributesPerElement`, `xmlDepth` | 12,000 elements, 64 attributes per element, 64 levels including the root |
| `waypoints`, `coordinate` | 12,000 points, absolute DI values up to 100,000 before scaling |
| `cards`, `links`, `containment` | 12,000 cards, 12,000 links, 64 levels including the root card |
| `labelLength` | 2,097,152 UTF-16 code units per card title or link label |

Other failures reject with `Error`. The reader rejects malformed XML,
DTDs, unknown entities, characters outside XML 1.0, non-finite or missing
DI metrics and non-positive dimensions. Reading and planning check duplicate
card or link ids, cyclic containment and conflicting parent and attachment.
Planning also rejects explicit file layout without positions, non-positive
or non-finite BPMN `fontSize` or `strokeWidth`, invalid trees and unresolved
ArchiMate elements. Use the typed layout and notation ids. Do not rely on
English error strings as stable identifiers.

## Interactive component contract

Each framework package exposes the named component `DiagramView` and the
type `DiagramViewProps` at `./diagram-view`. Import the theme, the framework's
usual component styles and `@sentropic/diagram-canvas/views/host.css` (includes
BPMN). Load the component entry with the page that uses it. The existing
figure and the main barrels have no import of this entry.

Supply `scene` (graph, document source, parsed BPMN file or trusted XML)
and a stable, unique `prefix` such as `orders-`. Optional `title` defaults to
the localized viewport name. The component measures `containerWidth`
itself after mount and on resize. Other ViewOptions apply unchanged.
Use immutable inputs. A new scene resets uncontrolled state. English is the
fallback locale. A plain graph defaults to Atlas. Profile defaults and file
positions follow the table above.

* With `collapsed` omitted, the component owns the folds. With an array,
  the caller owns them. `onCollapsedChange(ids)` requests the next list in
  either mode. The global button opens all when any are closed. Use
  `labels.collapseAll`, `labels.expandAll` and `labels.realSize` to override
  these additional commands.
* `selected` is a card id or null. Omit it for local selection.
  `onSelect(id)` receives a card id and `onNavigate(id)` a local call id.
  All three outputs are callback props in all five bindings. Angular templates may also listen to the same
  names as outputs, for example `(onSelect)="select($event)"`. The application
  must match navigation against its own allowed ids. No URL is opened.
* Tab reaches the toolbar, scroll region, cards, fold and call controls.
  Enter and Space activate. Arrow keys pan. Plus and minus zoom. Press
  0 to fit the drawing or 1 to return to 100%. The reader centres small
  drawings and respects the same ceiling in full screen.
  Drag to pan, scroll on touch, use Ctrl + wheel to zoom. Fold focus follows
  the card. Changing the scene cancels an active drag.
* The opt-in synchronous registry in `views/host` uses the same validation,
  defaults, plans and commands as the async API. Server and client render the
  same shapes immediately. There are no outstanding requests to cancel.
  The live SVG uses a group role, with card names, tab stops and aria-current
  added for selection. Call arrows also have a centred `rect.hit`.
  The last committed plan survives a read or layout failure beside an alert.

To replay the adapters, from the repository root after building diagram-core
and diagram-canvas, run `node scripts/diagram-view/build.mjs react tmp/diagram-view`
then `node scripts/diagram-view/browser.mjs react tmp/diagram-view`. Substitute
the framework name. For Angular, compile the partial library first with
`ngc -p scripts/diagram-view/angular.json`. Set CHROME and INTER_FONT for local browser and font paths.
The optional final browser argument actions, mobile, 1440 or 390 splits a long run.
