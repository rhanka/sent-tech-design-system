# Dossier diagram options and the «dossier» preset

Single reference for every diagram option a consumer of the design system can
set — the Svelte host `DiagramSceneFigure`, the static Elements export
`renderDossierDiagramSvg`, and the layout vocabularies `ds-layout-hints@1` and
`@2` — plus the `dossierDiagramPreset` bundle that a decision dossier mounts
with no custom layout or label-alignment code.

## Is 16:9 on?

Two different things carry the words "16:9", and only the second is always
active:

1. **Composition aspect** — `ds-layout-hints@2`'s `aspect` word. Off by
   default: the default is `"free"`, and `"16:9"` only applies when the view
   declares `mode: "stage-columns"` with that word. Until
   `fix/aspect-reserve-gutters` (PR #409) lands (today the 16:9 slack σ is added inside
   the stage-column widths, leaving voids inside stretched zones —
   `packages/diagram-canvas/src/layout/compose.ts:1049-1053`), the recommended
   dossier value is **`"free"`**.
2. **Camera fit** — the fit box the figure zooms into is always 16:9 on wide
   viewports and 9:16 in the narrow portrait range, whatever the composition
   aspect. It changes the zoom, never the drawing
   (`packages/diagram-canvas/src/camera.ts:40-42`).

## The preset

`@sentropic/design-system-svelte` exports two frozen bundles:

```ts
import { dossierDiagramPreset, dossierLayoutComposition } from "@sentropic/design-system-svelte";
```

```svelte
<DiagramSceneFigure
  {...dossierDiagramPreset}
  {document} {registry} {presentation} {hints}
  title="Decision architecture" />
```

| Value | What it pins |
|---|---|
| `dossierDiagramPreset.fitToWindow: true` | The figure frames itself to the window (`max-height: calc(100vh - 24px)`, centred) — no host CSS. |
| `dossierDiagramPreset.legend: "right"` | The automatic link-style legend anchors at the right edge. |
| `dossierDiagramPreset.depthParityStart: 0` | Alternating zone depth surfaces start on the default parity. |
| `dossierLayoutComposition.aspect: "free"` | TODO(aspect-reserve-gutters): switch to `"16:9"` once the reserve moves to the outer gutters. |
| `dossierLayoutComposition.fanIn`/`fanOut: "separate"` | Shared-target links keep one arrow each — the readable default. |
| `legend` word absent | An undeclared legend lowers to `"host"`: the scene follows the figure's `legend` prop (`"right"`). Declare `"none"` on the view only to suppress it there. |

The composition words merge into the view's `stage-columns` declaration — the
vocabulary, never the engine hints, owns them:

```ts
const hintsV2 = {
  vocabulary: "ds-layout-hints@2",
  mode: "stage-columns",
  ...dossierLayoutComposition,
  grids: { root: { stage_columns: [...], transverse_bands: [...] } },
};
```

## Diagram language

Svelte, Vue and Preact figures and `renderSceneSvg` accept `locale` for a single figure or `hostLocale` for a page-wide setting. For server-rendered pages, pass the same tag to the figure on the server and in the client hydration props. A French page can pass `hostLocale: "fr-CA"` to all its figures and use `locale: "en"` for an English figure. Both `fr-CA` and `fr_CA` resolve to French. This applies to generic@2 and ArchiMate 2 diagrams.

With neither prop, a browser figure reads `<html lang>` after mounting. The server has no page element to read, so it uses the default English copy for the initial render. The language and text measurements can change once the browser reads the page.

Automatic legend rows use the figure locale first, then a recognizable supplied or authored legend title, then the host or browser page language, then English. Authored names and custom label strings remain caller-supplied.

For figures where folded zones and leaf cards use different title sizes, set `--st-diagramScene-measureLeafTitle: 1` on the figure or an ancestor before mounting to base the browser’s title measurement on a leaf card.

## `DiagramSceneFigure` props (`@sentropic/design-system-svelte`)

Scene inputs — `document` (the scene), `view` (optional retained source view
with fold groups), `registry`, `bindings`, `presentation` — are required or
scene-specific and never part of a preset.

| Option | What it does | Default | Version | Source |
|---|---|---|---|---|
| `hints` | Authored order (`rootOrder`, `ordering[parent]`) and the other engine hints, including `composition`. | none (declaration order) | svelte 0.40.0 | `DiagramSceneFigure.svelte:185` |
| `metrics` | Runtime token numbers for the engine (gutters, caps, label sizes). | theme tokens | canvas 0.1.0 | `DiagramSceneFigure.svelte:187` |
| `rowPack` | Row-pack objective: `targetAspect` 1.78, `tallBias` 1.6, `emptyPenaltyWeight` 0.4, `orientationHysteresis` 0.08. | the four DS defaults | canvas 0.1.0 | `DiagramSceneFigure.svelte:188`; `layout/types.ts:127-140` |
| `targetWidth` | Nominal L-R7 report width; the measured path never re-packs on it. | 1440 | canvas 0.1.0 | `DiagramSceneFigure.svelte:190`; `diagramSceneModel.ts:249` |
| `measure` / `measureLines` | Injected card and line text measurers (the engine has no font source). | DS measurer | svelte 0.40.0 | `DiagramSceneFigure.svelte:192-194` |
| `collapsed` / `defaultFolds` | Controlled fold state / initial folds when uncontrolled. | view fold groups | svelte 0.40.0 | `DiagramSceneFigure.svelte:196-198` |
| `title` / `label` | Visible title / accessible name (`label` defaults to `title`). | — | svelte 0.40.0 | `DiagramSceneFigure.svelte:199-201` |
| `compact` | Compact figure rendering. | `false` | svelte 0.40.0 | `DiagramSceneFigure.svelte:202` |
| `fitToWindow` | Fit-to-window host framing (`max-height: calc(100vh - 24px)`, centred). | `false` | svelte 0.45.0 (DE-2 step 8) | `DiagramSceneFigure.svelte:204` |
| `labels` | Localized UI strings (navigator, zoom, fit, legend, « contains » fallback). | English | svelte 0.40.0 | `DiagramSceneFigure.svelte:205` |
| `iconBindings` / `strictIcons` | Entity→icon binding and unknown-icon strictness. | `true` | svelte 0.40.0 | `DiagramSceneFigure.svelte:206-207` |
| `depthParityStart` | Start parity of alternating zone depth surfaces (0 or 1). | 0 | svelte 0.42.0 | `DiagramSceneFigure.svelte:209` |
| `legend` | Automatic link-style legend anchor: `right`/`bottom`/`free-cell`/`auto`/`none`. | `right` | svelte 0.45.0 / canvas 0.5.0 | `DiagramSceneFigure.svelte:211`; `linkLegend.ts:33` |
| `legendLabels` | Custom labels per link-style key. | model labels | svelte 0.45.0 | `DiagramSceneFigure.svelte:213` |
| `palette` | View-level category palette (category → slot, token or CSS colour). | theme tones | svelte 0.59.0 / canvas 0.16.0 | `DiagramSceneFigure.svelte:215` |
| `resolveGlyph` | Custom icon glyph provider. | DS registry | svelte 0.40.0 | `DiagramSceneFigure.svelte:216` |
| `onFoldChange` / `onSelect` | Fold and selection callbacks. | — | svelte 0.40.0 | `DiagramSceneFigure.svelte:217-221` |
| `onLayout` | One call per layout pass with the engine result (warnings, refusals). | — | svelte 0.40.0 | `DiagramSceneFigure.svelte:223` |
| `onCameraChange` / `layoutCache` | Camera callback and shared layout cache (480 fold toggles leave the cache untouched). | owned cache | svelte 0.40.0 (DC-2b) | `DiagramSceneFigure.svelte:224-225` |
| `foldPresets` | Extra collapsed sets precomputed while idle (browser workers). | `[]` | svelte 0.68.0 | `DiagramSceneFigure.svelte:227` |
| `cameraTransitionMs` | Fold camera transition duration (0 disables). | theme duration capped at 100 ms | svelte 0.68.0 | `DiagramSceneFigure.svelte:229` |
| `contentSize` / `onSizeChange` | Published scene size for the host. | 0×0 | svelte 0.40.0 (DC-2b) | `DiagramSceneFigure.svelte:230-231` |
| `flows` (`fanOutMax`) | Numbered flows: max fan-out per node. | unbounded | svelte 0.41.0 / canvas 0.2.0 | `DiagramSceneFigure.svelte:170` |
| `scenario` / `activeStep` (+ defaults, callbacks) | Controlled flow scenario and step, highlight changes. | first scenario | svelte 0.41.0 (DC-2c) | `DiagramSceneFigure.svelte:171-177` |

## `renderDossierDiagramSvg` (`@sentropic/design-system-elements`, since 0.7.0)

DOM-free standalone SVG strings for print, noscript and export, byte-identical
to the live Focus reader (`packages/elements/src/focus-diagrams/diagram-svg.ts`).

| Option | What it does | Default | Source |
|---|---|---|---|
| `section.id` | Non-empty section id (required). | — | `diagram-svg.ts:35,44` |
| `section.alt` / `section.title` | Alt text / title (`alt` wins). | `""` | `diagram-svg.ts:36-38,59-61` |
| `section.scene` | The scene, same input as the live Focus reader. | — | `diagram-svg.ts:39` |
| `wide` variant | Nominal-width SVG (1440; 640 for `process@1` scenes). | — | `diagram-svg.ts:19-24`; `diagram-layout.ts:16,255` |
| `narrow` variant | Recomputed for the narrow host column (< 900 px; target 390). | — | `diagram-svg.ts:21-23`; `diagram-layout.ts:19,317` |
| `expandedSvg` / `foldedSvg` | Both fold states, per variant. | — | `diagram-svg.ts:13-17` |

## `ds-layout-hints@1` (`@sentropic/diagram-core`, since 0.3.0)

The authored layout vocabulary of a view declaration — order, never geometry
(`packages/diagram-core/src/layout-hints.ts`).

| Option | What it does | Default | Source |
|---|---|---|---|
| `mode: "auto-pack"` | Measured row-packed layout (`layoutMeasured`). | required | `layout-hints.ts:22,76` |
| `mode: "layered-flow"` | Ranked flow; `generic@1` views without a typed presentation only. | — | `layout-hints.ts:23,122-150` |
| `ordering[parent]` | Sibling order under one semantic parent. | document order | `layout-hints.ts:78` |
| `rootOrder` | Declaration order of the root level. | idem | `layout-hints.ts:80` |
| `grouping` / `grouping_axis` | Recursive authored groups (or one root group along an axis) — mutually exclusive. | none | `layout-hints.ts:82-84` |
| `stretch` | Stretch the root level along the available axis. | absent | `layout-hints.ts:85` |
| future words | `lane-stack`, `matrix-grid`, `tree`, `direction`, `rotate_labels`: refused with their own code, never coerced. | — | `layout-hints.ts:24-26` |
| forbidden words | Spacing and coordinate overrides (`cardGapX`, `x`, `y`, `padding`, `zoom`, …): refused in every version. | — | `layout-hints.ts:28-40` |

## `ds-layout-hints@2` (`@sentropic/diagram-core` 0.6.0, executed by `@sentropic/diagram-canvas` 0.5.0)

`stage-columns` adds the composed placement; every `@1` word stays admitted
(`packages/diagram-core/src/layout-hints-v2.ts`).

| Option | What it does | Default | Source |
|---|---|---|---|
| `mode: "stage-columns"` | Stage columns + transverse bands composition. | — | `layout-hints-v2.ts:9` |
| `grids.root.stage_columns` | 1–16 named stage columns (or `"inherit"` inside an enclosing staged grid). | required | `layout-hints-v2.ts:67` |
| `grids.*.transverse_bands` | 1–24 bands of up to 32 entities. | required | `layout-hints-v2.ts:68` |
| `grids.*.peripheral_columns` | Start/end peripheral columns (`side`, `from_band`). | none | `layout-hints-v2.ts:69` |
| `grids.*.cells` | Per-entity placement: `column`, `to_column`, `to_band`, `justify`, `align`. | sequential | `layout-hints-v2.ts:70,57-63` |
| `justify` / `align` | `start`/`center`/`end`/`stretch`; `stretch` on containers only. | `start` | `layout-hints-v2.ts:10,59-62` |
| `stacks[entity]` | Container stack: `axis` (`row`/`column`) and `align`. | none | `layout-hints-v2.ts:74-77` |
| `aspect` | `"16:9"` grows the drawing toward 16:9 (fixed τ ladder, whole-unit slack σ); `"free"` keeps natural size. | `"free"` | `layout-hints-v2.ts:15,558` |
| `fanIn` / `fanOut` | `"comb"` merges shared-target/source links; `"separate"` keeps one each. | `"separate"` | `layout-hints-v2.ts:16,559-560` |
| `legend` | `"right"`/`"bottom"`/`"free-cell"`/`"none"`; undeclared lowers to `"host"`, following the figure prop. | undeclared (`"host"` after lowering) | `layout-hints-v2.ts:17,561` |
| reserved for `@3` | `compared_panels`, `loop_corridor`, `foldable`, `direction`, `rotate_labels`, mode `tree` — refused today. | — | `layout-hints-v2.ts:21-22` |
| superseded | `lane-stack`, `matrix-grid` — refused, superseded by `stage-columns`. | — | `layout-hints-v2.ts:23` |

## Automatic behaviour (not options)

| Behaviour | What it does | Source |
|---|---|---|
| Camera fit box | Fit frames the scene inside `W × min(W × 9/16, 0.85 × windowH)`; 100 % is `diagramScene.maxDisplayScale`, never zoom 1. | `camera.ts:40-42` |
| Readability floor | Below it the drawing keeps native scale and pans (`MIN_ZOOM` 0.75; floor 0.30; flow scenes at scale 1). | `camera.ts:18,206` |
| Narrow / phone | Below 480 measured px (phones 320–390) the layout restacks in portrait — single columns, two-card rows, full label wrapping; authored compositions stay nominal. | `layout/types.ts:199-205`; `DiagramSceneFigure.svelte:307-321` |
| Folds | A fold toggle re-runs the whole layout in a worker, keeps orientation inside the hysteresis band, animates ≤ 100 ms, applies at once under `prefers-reduced-motion`. | `DiagramSceneFigure.svelte` (module doc) |
| Foldable containers | `foldable` is declarable on abstract types and inherited by concrete subtypes. | diagram-core 0.8.0 |
| Card anatomy v1/v2 | v1 = frozen 460×200 (title 2 lines); v2 = compact 352×154, title one line first — pinned per view by `diagram-presentation@2`. | `diagramCardModel.ts:91-113,144-147` |
| Card fields | `kicker`, `title`, `subtitle`, `description`, `footer`; `align: "center"` on v2; complete containers keep kicker+title+description visible. | `diagramCardModel.ts:87,111,209-210,283,315` |
| Edge labels | 18 world px (token `diagramScene.edgeLabelSize`), localizable « contains » fallback, per-card line budgets. | `camera.ts:20`; `DiagramSceneFigure.svelte:155` |
| Theme | All numbers come from compiled theme tokens (`diagramScene.*`, `diagramTone.*`, `foundation.motion.*`); the category palette is overridable per view. | `DiagramSceneFigure.svelte:148-151,215` |
| WebGL | The opt-in WebGL pass lives in `@sentropic/graph` (0.4.0/0.5.0, merged, not yet published) and is out of scope for dossier diagrams: `ForceGraph` imports only the layout subpath, never the WebGL root, and `DiagramSceneFigure` renders SVG. | `ForceGraph.svelte:342` |

## Not yet available

| Topic | Status | Reference |
|---|---|---|
| Two-line card footer (long package names) | PR #393 open — today the footer has one reserved line (`allocatedLines.footer: 1`). | `diagramCardModel.ts:87,111` |
| Link labels centred on the line | PR #391 open. | — |
| Corner legend | PR #386 open — meanwhile `right` (default), `bottom` or `free-cell`. | `linkLegend.ts:33` |
| 16:9 reserve in outer gutters | Branch `fix/aspect-reserve-gutters` (PR #409) in progress: today σ is added inside stage-column widths (voids in stretched zones); `aspect-unreached` warning when 16:9 is not reached. Until then: `aspect: "free"`. | `compose.ts:1049-1053`; `plan.ts:32-37`; `measured.ts:4882-4891` |
