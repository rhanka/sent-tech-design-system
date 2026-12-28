# Changelog

## Unreleased

- **0.27.0** ships the French and English diagram labels and complete Atlas titles in dossier and Focus builds. It pins Svelte 0.76.0 and Canvas 0.37.0. Update CDN pins and integrity hashes together.

## 0.26.0

- **Focus kit: the unused icon barrel is stubbed out of the base kit.** The base kit `@sentropic/design-system-elements@0.26.0` no longer bundles the Svelte icon barrel's full glyph map; a bundled component that renders a glyph by name (or passes `Button`'s `icon` prop) now fails the kit build instead of shipping an empty icon. Hosts that load `dist/focus-kit/` from a CDN must move to `0.26.0` and refresh any integrity hashes together.

- **r7 arrows on composed dossiers (#519).** The Focus kit, `./dossier-mount` and the static dossier SVG draw composed `generic@2` architecture scenes that have a container and complete r7 text with the r7 routes of `@sentropic/diagram-canvas` `0.35.0`: links dock on facing sides and stay clear of zone walls. The static SVG now places labels on their routes like the live figure, without mid-word splits or leaders at phone widths. Other profiles and incomplete compositions keep their output. No API change. Hosts that load `dist/dossier/` or `dist/focus-kit/` from a CDN must move the pinned version to `0.26.0` and refresh any integrity hashes together.

- **Semver impact: MINOR (0.25.0 → 0.26.0).** The R0a entry below changes runtime behaviour and adds a published file, which is a new-feature-level change, not a patch: it removes Svelte `<style>` injection from the linked browser build, requires constructable stylesheets (`CSSStyleSheet.prototype.replaceSync` + `adoptedStyleSheets`), and adds `dist/browser/elements.css` to the build and the published tarball. It is not MAJOR: no existing API, attribute, event or export is removed or changed shape, and hosts on browsers with constructable stylesheets see no behavioural difference. **Migration note:** (1) *Style injection removed* — no `<style>` element is created at run time any more; a host CSP that allowed `'unsafe-inline'` for the old injection can now drop it (`style-src` without `'unsafe-inline'` is satisfied). (2) *`elements.css` required for light-DOM styling only* — the build emits the collected component CSS as `dist/browser/elements.css` (listed in `sri.json` with its sha384); a page that renders elements in the light DOM (not inside their shadow roots) must carry it as a `<link rel="stylesheet">` with that integrity value, because a document `<link>` cannot pierce a shadow root — shadow-root styling rides inside the JS payloads and needs no CSS file. (3) *Constructable stylesheets required* — browsers without `CSSStyleSheet.prototype.replaceSync` or `adoptedStyleSheets` (older Safari, legacy webviews) get no scoped component CSS. (4) *Unstyled fail-closed where unavailable* — where constructable sheets are unavailable the component renders UNSTYLED rather than falling back to an injected `<style>` element, so the page's CSP is never violated; hosts that must support such browsers should serve the elements behind a feature check or pin the previous version. Scope accuracy: the guard covers Svelte's `append_styles` injection in our components; two pre-existing non-Svelte `<style>` creation sites remain in lazy chunks (`@sentropic/bpmn-canvas`'s mount chunk and the dossier-styles fallback in the focus renderer) and are tracked for the §13.6 strict-CSP compliance pass on lazy engines.

- **3D framing lot R0a (§13.2): the linked browser build no longer injects `<style>` elements at run time.** Every component — custom-element wrappers and the regular components they render — now delivers its scoped CSS through constructable style sheets adopted into the render root (`adoptedStyleSheets`), constructed synchronously from the CSS text the build inlines at each former injection site. No `<style>` element is ever created and no runtime fetch is made, so the bundle is legal under the linked policies of §13.6 (`style-src` without `'unsafe-inline'`, `connect-src 'none'`). The build emits the collected component CSS as `dist/browser/elements.css`, listed in `sri.json` with its sha384 integrity value; a page that renders elements in the light DOM carries it as a `<link rel="stylesheet">` with that integrity value (see migration point 2 above — required for light-DOM styling only, shadow-root styling rides inside the JS payloads). The inlined offline packaging (the standalone Focus kit, `dist/shells`) is unchanged and keeps its hashed inline styles. Hosts that mount the bundle under a subpath are unaffected: the CSS rides inside the JS payloads, so no root-absolute asset URL is fetched.

## 0.25.0

- Import `@sentropic/design-system-elements/chat-code` to register the vanilla chat code-mode elements, with `./chat-code.css` for strict-CSP hosts.
- `<st-chat-permission-request>` renders the CLI’s own ordered `choices[]` (`choiceId`, label, effect, lifetime, scope, destination) and emits the `choiceId` unchanged. A reusable choice opens a terms review first and emits only on confirm (`reviewed: true`); `st-permission-review` reports review open or cancel and never answers. An incomplete request shows a read-only reason and “Answer on the device” with no button. `outcome` and `persistence` render delivery and the verified save separately.
- `<st-chat-permission-request>` treats `controlled = false` as loss of control: the choices lock and an open review closes with `reason: "control"` without answering (`undefined` keeps the default). Arrow keys, `Home` and `End` move between the choices and between Back and Confirm, as in the Svelte component. Without an `offerRevision`, a change to `device`, `session`, `operation`, `target` or `detail` closes an open review with `reason: "changed"`. Blank optional review terms read “Not reported”.
- `chat-code.js` now ships minified, and its build budget rises from 64 kB to 96 kB (owner decision, 2026-12-19) so the permission flow stays complete. The build measures 66,714 bytes. All other build checks are unchanged.
- Pin `@sentropic/diagram-canvas` to `0.34.1` for the new public `./archimate-sparx` subpath export.

## 0.24.1

- `<st-login-screen>` now works under `style-src 'self'` by adopting the bundled CSS in its shadow root.
- **Hosts supporting browsers without constructable stylesheets** must now serve the new `@sentropic/design-system-elements/login.css` export as `text/css` at `/login.css` or set `stylesheet-href` to its same-origin URL. These browsers previously used embedded styles and will render the element unstyled if the file is missing.

## 0.24.0

- Import `@sentropic/design-system-elements/login` to register `<st-login-screen>` for passkey sign-in.
- Pin `@sentropic/diagram-canvas` to `0.33.0` for shared fold controls and the updated ArchiMate profile in Diagram Core 0.22.0.

## 0.23.0

- Add `./explorer-static` to prepare ontology data, render standalone previews and export scriptless lineage views with a coverage ledger.
- Pin `@sentropic/diagram-canvas` to `0.32.0` for the explorer bridge to Diagram Core `0.21.0`.

## 0.22.0

- Restored two-up sibling cards inside narrow zones and subgraphs (`narrowZoneStacks`) whenever two cards fit inside the zone frame at the `0.30` readability threshold, stacking single-column otherwise and never overriding authored `stacks` or `grids`.
- Added nested subgraph support in `parseFlowchart` (untyped Mermaid `subgraph`/`end` blocks lowered to nested `generic@1` containers) and kept nested containers inside parent frames at narrow width with `zone-outside-zone` geometry diagnostics.
- Preserved `completeText: true` in `drawDossierDiagram` for `narrowCards: true` cards so PR 388 wrapping cards avoid false `card-overflow` refusals.

## 0.20.0

- Render `state@1` lifecycle diagrams in Focus dossiers through `diagramType: "state"`, laid out left-to-right while the machine fits the target column and top-to-bottom otherwise.
- Pin `@sentropic/diagram-canvas` `0.29.0` and `@sentropic/design-system-svelte` `0.72.0`, the first Svelte host that lays `state@1` out.
- Raise the Focus kit gzip budget from 323 KiB to 336 KiB: the lifecycle family adds about 8 KiB gzip. The raw budget stays at 1,280 KiB.

## 0.18.0

- Release the documented evaluation lineage lot (`buildDocumentedEvalLineage`, `evalLineageRelationTable`) from `0.17.0`, the next free minor above the published package. No API change from `0.17.0`.

## 0.17.0

- Add `buildDocumentedEvalLineage` and `evalLineageRelationTable` for relations with a record revision, typed label, status, and a line citation in the frozen source.
- Validate lineage proofs and keep planned relationships and symmetric comparisons in the table, outside derivation ancestry.

## 0.16.0

- Add precision–recall contract 1.1 with cited trial rows and comparable effort segments.
  Keep trials with undefined rates in the data table.

## 0.15.1

- Update DOMPurify to `^3.5.1` to address
  [GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) and
  [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j).

## 0.15.0

- Project evaluation evidence into a dataflow scene and complete provenance tables with `buildEvalLineage`.
- Explore keyed dataflow provenance in the portable Focus dossier mount.
- Add a synthetic offline dossier and report with an acceptance bar, exact D4 counts, and readable table fallbacks.

### Live Focus dossier diagrams

- Mount the published Svelte `DiagramSceneFigure` in every Focus dossier
  diagram section. Container clicks update the layout in place with the
  figure's own zoom, framing and fullscreen controls.
- Bundle the figure and its styles with the offline Focus kit. Use expanded
  SVG for printing and for standalone pages opened with JavaScript disabled.
  Keep the DOM-free expanded and folded SVG export.
- Show a link legend only when requested. Require a non-empty kicker and
  description on r7 cards and containers. In review mode, clicking the
  drawing opens a comment and the diagram controls stay interactive.
- Pin Svelte `0.68.0` and its matching review-core `0.2.1` with Diagram Canvas `0.26.0`. Align the Vue
  optional peer and Elements CDN examples with `0.15.0`.
- Enforce a Focus kit budget of 1,280 KiB raw and 320 KiB gzip across its
  HTML shell, JavaScript and stylesheet.

## 0.12.0

Workflow family guard in Focus dossiers: a `process@1` (or untyped
`flowchart` rendered as workflow) scene whose nodes denote components is
refused with a message naming the architecture profile to use, consuming
`@sentropic/diagram-canvas@0.16.0`.

### Added

- Family rule in the rendering skill (`skill/SKILL.md`): components and
  calls map to an architecture view (`generic@2` + `diagram-presentation@2`
  with r7 component cards and named call arrows), steps by actors map to
  `process@1`, states map to lifecycle when shipped, with one good and one
  bad example. The author declares the diagram family; no unvalidated
  simplified box diagram is accepted.
- `checkWorkflowFamilyGuard` in the Focus diagram-source validation
  (`resolveDossierScene` and `readDossierScene`). Deterministic French and
  English component vocabulary (`WORKFLOW_COMPONENT_TERMS`, with plurals
  including `bases de donnees`, `files`, `queues`, `caches`, `journals`) and
  call verbs (`WORKFLOW_CALL_VERBS`, e.g. appelle/calls, lit/reads,
  ecrit/writes, renvoie/returns), matched case- and accent-insensitively on
  whole words. Refusal threshold is explicit: a strict majority of node
  labels match the vocabulary, or any relation label is a call verb;
  existing workflow fixtures stay accepted.
- Empty `name` text falls back to `label` in the guard text lookup, so a
  labelled component node with an empty name is still refused.
- Exported `WORKFLOW_COMPONENT_TERMS` and `WORKFLOW_CALL_VERBS` from the
  diagram-source module for tests and tooling.

### Changed

- Updated `@sentropic/design-system-elements` CDN pin (`README.md`) and
  workspace optional peer pin (`@sentropic/design-system-vue`) to `0.12.0`.

## 0.11.0

Focus `r7` category colouring support, consuming `@sentropic/diagram-canvas@0.16.0`
and updating the bundled browser runtime (`dist/browser/elements.js`).

### Added

- Validate and forward optional view-level `palette` mappings (`category` ->
  palette slot, token, or CSS color) on `sentropic:diagram-presentation` (`v2`)
  extension payloads so Focus legends, cards, zones, and `renderDossierDiagramSvg`
  exports render matching category tints.

### Changed

- Updated `@sentropic/diagram-canvas` dependency pin to `0.16.0` and CDN pin in
  `README.md` to `0.11.0`.

## 0.8.0

`dataflow@1` qualitative pipeline / lineage diagrams in Focus dossiers
(Archify lot 4, L4d), consuming `@sentropic/diagram-canvas@0.12.0` (built on
`@sentropic/diagram-core@0.9.0`).

### Added

- Focus allowlist and `validateSceneDocument` bridge validation for inline
  `dataflow@1` scenes (no ports, no extensions, no Mermaid parser), laid out
  at `FOCUS_PROCESS_TARGET_WIDTH = 640` with the shared flow fast path.
- `renderDataFlowTable` lineage fallback (`Stage | Source | Flow / Payload |
  Target`) mounted under the SVG, with `.st-diagramDataFlowTable` styles
  matching the process table.
- Carry the `renderDossierDiagramSvg` export from `0.7.0` unchanged.

### Changed

- Updated `@sentropic/design-system-elements` CDN pin (`README.md`) and
  workspace optional peer pin (`@sentropic/design-system-vue`) to `0.8.0`.

## 0.7.0

Adds the pure, DOM-free `./diagram-svg` subpath export
(`renderDossierDiagramSvg`) for rendering standalone expanded and folded Focus
diagram SVGs on static pages without JavaScript.

### Added

- Exported `renderDossierDiagramSvg` (with `DossierDiagramSvgSection`,
  `DossierDiagramSvgVariant`, `DossierDiagramSvgResult`, and
  `DossierDiagramError`) from `@sentropic/design-system-elements/diagram-svg`,
  accepting Focus diagram sections (`{ id, alt | title, scene }`) across all
  Focus-accepted profiles (`generic@1`, `generic@2` with
  `diagram-presentation@2` and `ds-layout-hints@2`, `process@1`, `archimate@2`,
  `erd@1`) with narrow (< 900 px) and wide variants and `foldedSvg ===
  expandedSvg` when no container is present.
- Documented static `<details>` usage in `README.md` and added unit, parity,
  and Node smoke-pack coverage.

### Changed

- Updated `@sentropic/design-system-elements` CDN pin (`README.md`) and
  workspace optional peer pin (`@sentropic/design-system-vue`) to `0.7.0`.

## 0.6.0

ERD (`erd@1`) and architecture (`archimate@2`, `generic@2`) diagrams in Focus
dossiers (Archify lot 2, L2a–L2b), consuming `@sentropic/diagram-canvas@0.11.0`
(built on `@sentropic/diagram-core@0.8.0`).

### Added

- Focus allowlist and `validateSceneDocument` bridge validation for `erd@1`
  (with `SemanticPort` PK/FK records), `generic@2`, and `archimate@2`
  alongside existing `generic@1` (kept local to `foldableGenericProfile`) and
  `process@1`.
- Mermaid `erDiagram` subset parser lowering to `erd@1` with content-derived
  `relation:<from>.<to>` (`.2`/`.3` parallel) IDs checked by `validateDocument`
  and crow's-foot edge markers (`crow-one` / `crow-zero-or-one` / `crow-many` /
  `crow-zero-or-many`); canonical `erDiagram` sources without attribute blocks
  synthesise a default `id` primary key port per entity, while entities with
  attribute blocks must declare a single `PK` (composite primary keys are
  refused by `erd@1` with `erd-multiple-pk`).
- Collapsible accessible ERD summary table (`renderErdTable` from
  `@sentropic/diagram-canvas/focus-bridge`) mounted below `erd@1` SVG diagrams
  under `.st-diagramErdTable` and hidden in fullscreen mode.
- Opt-in `sentropic:diagram-presentation` (`v2` anatomy with optional `align`
  (`"left"` | `"center"`, renderer default `"left"`), `r7` connector styles,
  and auto link legend) and `sentropic:ds-layout-hints`
  (`v2`, `stage-columns`) handling for `generic@2` and `archimate@2` scenes.

### Changed

- Strict-CSP fallback CSS rules
  (`:where(.st-dossier__diagramDrawing:has(.st-diagramErdCard):not([data-st-theme], [data-st-theme] *))`
  and `:where(.st-diagramErdCard)`) in `dossier-page.css` so inline SVG entity
  cards resolve tokens and monospace typography on unthemed hosts when
  `style="..."` is stripped, without adding custom properties to non-ERD pages.
- Updated `@sentropic/design-system-elements` CDN pin (`README.md`) and
  workspace optional peer pin (`@sentropic/design-system-vue`) to `0.6.0`.

## 0.5.0

DE-3 Milestone 1 (`DE3-L1a`, `DE3-L2a`), consuming
`@sentropic/diagram-canvas@0.7.0` (built on `@sentropic/diagram-core@0.6.1`)
and updating the bundled browser runtime (`dist/browser/elements.js`).

### Changed

- Updated the pinned `@sentropic/diagram-canvas` dependency from `0.6.0` to
  `0.7.0` so Focus dossier `renderSceneSvg` renders adopt single-legend
  authority (`DE3-L1a`) and `3.5px` contrast-aligned `r7` links while keeping
  `process@1` (`2.5px`, `edgeStroke`) and `v1` (`1.5px`, `#64748b`) intact
  (`DE3-L2a`).

## 0.4.0

Process-flow simple boxes in Focus dossiers (Archify lot 1, L1d), consuming
`@sentropic/diagram-canvas@0.6.0` (built on `@sentropic/diagram-core@0.6.1`).

### Changed

- Focus diagram source resolution (`resolveDossierScene` and `readDossierScene`)
  now validates scenes through `validateSceneDocument` from
  `@sentropic/diagram-canvas/diagramSceneModel` while keeping `generic@1`
  bound locally to `foldableGenericProfile`.
- Untyped Mermaid `flowchart LR|TB|TD` sources lower to `process@1` simple
  boxes with content-derived `relation:<from>.<to>` (`.2`/`.3` parallel) IDs
  checked by `validateDocument`, with `TB`/`TD` carrying the validated
  `sentropic:process-flow` direction extension.
- Focus `process@1` diagrams pin `FOCUS_PROCESS_TARGET_WIDTH = 640`, keeping
  3 or fewer steps left-to-right and switching longer flows to top-to-bottom
  so 5-step process flows render at scale `>= 0.9` in the `72ch` column with
  visible straight/rounded connectors, no component icon, and no `+`/fold
  button.

### Added

- Collapsible accessible step table (`renderProcessTable`) below Focus
  `process@1` diagrams, styled for narrow and wide viewports (`390`, `820`,
  `1280` px) and hidden in fullscreen mode.

## 0.3.3

Focus static kit sizing fix (owner feedback 24/11,
track 01M85JMWB3YWBM69DAKPMZ9KX8). Vue consumers using the updated optional
BPMN peer require Elements `0.3.3`.

### Fixed

- Every `var(--st-semantic-*)` in the kit CSS (`dossier-page.css`,
  `engines/dossier.css`, `time-series-chart.svelte`) now carries the
  design-system light-theme literal as its fallback, so the Focus dossiers
  published as claude.ai artifacts render styled without a themed host.
- Focus diagrams render at their natural size and are never enlarged
  (`width: auto; max-width: 100%; height: auto` in
  `.st-dossier__diagramViewport > svg`, explicit `width`/`height`/`viewBox`
  on the SVG): a large diagram fits the column, a small one stays small. No
  media query in the kit CSS triggers above 599 px.

### Added

- A `Tout voir` toggle on every Focus diagram with the same behaviour and
  wording as the DiagramSceneFigure `Tout voir` mode: natural size by
  default, whole scene with no scroll in view-all, `Plein écran` offered
  while view-all stands, pinch zoom kept, Escape leaves fullscreen then
  view-all, keyboard and `aria-pressed` throughout, no animated motion.

## 0.3.2

Ships the `0.3.1` content, plus the publish workflow fix for the Chromium
singleton socket path. `0.3.1` was tagged (`elements-v0.3.1`) but never published
on npm because the `verify` job failed before publishing, which is why this
release is `0.3.2` and not a new minor (`0.4.0`) despite the added public
behaviour. Vue consumers using the updated optional BPMN peer require Elements
`0.3.2`.

### Fixed

- Roots the `chromium-suite.mjs` Chromium profile, TMPDIR and
  XDG_RUNTIME_DIR in a short directory: `RUNNER_TEMP` on GitHub runners,
  otherwise the repository `tmp/` (local rule: no system `/tmp`). The
  previous suite built its work dir under the GitHub workspace path, which
  made Chromium's singleton socket path exceed the Unix socket limit
  (`FATAL process_singleton_posix.cc Socket path too long`), so the
  `verify` job of `elements-publish.yml` failed twice before publishing,
  and the existing tag cannot be republished with the fixed workflow. The
  suite now fails early with a clear message if the resulting socket path
  would exceed 100 characters.
- Adds the same `chromium-suite.mjs` run, with the same pinned
  `browser-actions/setup-chrome` step and `CHROME_BIN` env as
  `elements-publish.yml`, to the pull-request CI as an
  `elements-browser-suite` job in `.github/workflows/verify.yml`, so the
  exact publish verification runs on every pull request that touches
  elements. This suite does not run in the pull-request CI otherwise,
  which is why it was never caught before.

## 0.3.1 (tagged, never published on npm)

Ships the `0.3.0` content, plus FA-D2 (#330), plus the publish workflow fix.
`0.3.0` was tagged (`elements-v0.3.0`) but never published on npm because the
`verify` job failed before publishing, which is why this release is `0.3.1` and
not a new minor (`0.4.0`) despite adding a public export and a runtime
dependency.

### Added

- FA-D2 (#330) adds r7 scene rendering and container folding (including in
  review mode) for Focus dossier diagrams in the static kit, exposes the new
  `./dossier-views` subpath export (`buildDossierViews`, `DossierDiagramViews`,
  `DossierViews`, `DossierDiagramError`), and adds the exact runtime dependency
  `@sentropic/diagram-canvas@0.5.0`.

### Fixed

- Adds the pinned `browser-actions/setup-chrome` step and `CHROME_BIN` env to
  the `verify` job in `.github/workflows/elements-publish.yml` so
  `chromium-suite.mjs` can run before publishing.

## 0.3.0 (tagged, never published on npm)

### Added

- FA-D1 (#322) ships the Focus static artifact kit for decision dossiers and
  reports. It includes a manifest with asset hashes and a helper for assembling
  a single offline HTML file with a hash-based CSP. Embedded hosts receive the
  current review root in `st-dossier-ready` after each render.
- EZ-1 (#321) adds `TimeSeriesChart` to the catalogue and ships the
  `<st-time-series-chart>` element. Multiple series share a UTC time axis. The
  element provides an accessible observations table, and
  `formatTimeSeriesMarkdown` formats the same rows for transcripts.
- FA-D3 (#332) integrates the review layer (`CommentLayer`, `ThreadPanel`,
  `OrphanList`) into the Focus dossier kit and `./dossier-mount` export, with
  explicit-aid B5 anchoring, hover and passthrough handling, and live
  `artifactVersion` tracking across re-renders. Reading remains unchanged when
  no review adapter is mounted.
- First publishes the `./bpmn` and `./bpmn-mount` subpath exports for the BPMN
  custom element and its embedded mount API (#267). Because `0.3.0` and `0.3.1`
  were never published on npm, Vue consumers using the updated optional BPMN peer
  require Elements `0.3.2`.
- Exposes the dossier mount via `./dossier-mount`, the Focus static kit via
  `./focus-kit`, `./focus-kit/manifest.json` and `./focus-kit/*`, the shell
  manifest via `./shells/manifest.json`, the sample envelopes via
  `./fixtures/*`, and the authoring instructions via `./skill/SKILL.md`.

### Changed

- The BarChart catalogue declares a text fallback in place of SVG.
- The dossier renderer uses `@sentropic/focus` 0.6.0,
  `DecisionDossierDocument` 1.1.0, `@sentropic/design-system-svelte` 0.43.2,
  and `@sentropic/design-system-review-core` 0.1.1.
