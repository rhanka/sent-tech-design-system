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
Process, state, sequence and dataflow profiles default to simple in this API.
ArchiMate defaults to its own notation and other profiles default to atlas.
For each drawing provide a stable, unique XML id prefix. Labels accept
the same localized overrides as a scene. Authored content stays as supplied.

## Replay

* Render `ViewPlan.root` in SVG namespace. Walk children in array order.
  The tag set is closed by `Shape`. Set defined attributes using SVG spelling,
  including hyphenated names, transforms, paint tokens and fragment references.
  Adapt attribute spelling to the host binding when needed. Put `content`
  in a text node. Only accept plans produced by the engine from trusted inputs.
* The engine has measured and wrapped every line. Preserve the font, baselines,
  viewBox, nested clipping and order of markers, rules, shafts, heads and pills.
  Scale the outer SVG uniformly. Keep theme variables on its ancestor.
  `facts` holds world geometry for inspection. It has no paint instructions.
* Use `data-card`, `data-container`, `data-toggle`, `data-link`, `data-head`,
  `data-outside`, `data-label` and `data-guide` as stable hooks. A toggle is
  present only for a container or foldable table. On click, Enter or Space
  toggle the nearest card id in the collapsed list and request a fresh plan.
  Keep descendant fold state. Restore keyboard focus by id. Enlarge transparent
  hit areas in screen space without changing the visible glyph.
* Discard superseded asynchronous results. Keep selection and camera state in
  the host. The complete output survives JSON round trip.

## Conformance

Import `viewFixtures` and `fixtureNotations` from
`@sentropic/diagram-canvas/views/fixtures` in the host test suite only.
For each pair, use the fixture title, graph, layout and label size, locale
`fr` and a unique prefix. Compare the root tree, ordered hooks, text and
geometry with the static serialization in light and dark at 1440 and 390 px.
Fold each container alone, then all, then restore. Compare exactly with
the initial drawing. Check keyboard activation and that two instances remain
independent. The neutral replay is in `tests/views/view.test.ts`. The Chromium
sweep includes the long names, text and line clearance checks.

From diagram-canvas after building diagram-core, run
`node tests/views/build.mjs <output-directory>`, then
`CHROME=<chromium-executable> node tests/views/sweep.mjs <output-directory> <filter-regexp> [reference-html]`.
The generated index is self-contained. PNGs and comparison results go alongside it.

## Choosing a layout

Set `layout` independently of `notation`. Process defaults to `workflow`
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

Load `@sentropic/diagram-canvas/views/bpmn.css` for the light and dark colours.
For dark mode set `data-color-mode="dark"` on an ancestor. Read a trusted BPMN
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
* A call arrow with `data-call` carries the called element id, falling back to
  the card id. On click, Enter or Space pass that id to the host's navigation
  action. Use the supplied accessible label. Command and call labels can be
  overridden with `arrange`, `restorePositions` and `openCall`.
* Each host replays `files` in both positions and each `bpmnFixtures` entry
  with its graph, collapsed ids and token overrides, notation `bpmn` and
  layout `workflow`. Check adjacent lane frames and separate pools in the
  serialized export and in the live tree. Colours in the file have priority.
  Pass metric and paint overrides in `ViewOptions.bpmn` before measurement.
* This reader targets horizontal collaborations with DI, including the
  `[Component]` and `[Reference]` annotation conventions. It skips unknown
  element types and rejects DTDs. It provides no XML editing or validation.
