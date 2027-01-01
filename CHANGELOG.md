# Changelog

## Comment screens of Pages in Svelte

- Svelte 0.80.0, Elements 0.30.0 and Vue 0.70.0-next.2 use Review Core 0.4.1.
- Review Core `0.4.1` can load its selection engine without `innerText`. The Svelte review panel defaults to French when mounted on its own and accepts only string values from tab changes.
- The selection frame acknowledges each armed tool. `selectionPort` reports it through an optional `onArmed` callback, and the comment toolbar carries `data-armed="<kind>"` once its tool is acknowledged. A frame that never acknowledges works as before, without the attribute.
- `@sentropic/design-system-svelte` exports the comment screens of Pages: `ReviewCapture` (selection tools, overlay and draft dialog) and `ReviewPanel` (list, threads and replies), with `createDraftStore`, `approveCommentContext`, `hiddenCharactersMessage` and their types. Their stylesheet is also available as `@sentropic/design-system-svelte/review-screens.css`. The layout, labels and button order are those of Pages.
- The host passes `locale`, `createRetryKey` and `hasHiddenCharacters` to `ReviewCapture`.
- The panel can show up to three tabs: Questions, References and Comments. The host supplies the content of the first two with the `questions` and `references` snippets of `ReviewCapture`. With comments only, there is no tab bar.
- Svelte and Elements pin `@sentropic/design-system-review-core` `0.4.1`, whose `./selection` entry supplies the selection engine. Review Core 0.4.1 must be published before them.

## BPMN editing in the component packages

- Svelte 0.79.0, React 0.44.0, Preact 0.5.0, Angular 0.44.0, Vue 0.70.0-next.1 and Elements 0.29.0 use Diagram Canvas 0.40.0, so their DiagramView edits BPMN drawings and imports and exports BPMN files.
- The diagram deletion questions of the five framework packages use `ConfirmDialog`.
- Citation Svelte accepts Svelte `^0.79.0`.

## Unreleased — review-core 0.4.0 (selection engine)

- `@sentropic/design-system-review-core` (`0.3.0` → `0.4.0`) adds the `./selection` subpath export carrying the Pages portable selection engine with zero runtime dependencies and no `@sentropic/design-system-svelte` cycle:
  - Portable `pin:1:` anchor metadata (`encodePin`, `readPin`, `validAnchor`, `elementRef`, `ReviewAnchor`, `Covered`, `ElementRef`, `Point`) for block, text, rectangle and lasso selections.
  - Host port, geometry projection and localized labels (`selectionPort`, `geometrySource`, `locate`, `tableIndex`, `resolveItem`, `toggleElement`, `describe`, `describeItem`, `hoverLabel`, `roleLabel`, `limitedLabel`, and their types).
  - Child-frame survey and capture primitives (`survey`, `capture`, `measurement`, `brief`, `attach`, `detach`, `consume`, `method`, `rectOf`, `stringify`, `setTimeout`, `clearTimeout`), keeping interactive controls inside focus documents working while a click or text selection tool is armed.

## Unreleased — BPMN editing, Diagram Core 0.25.0 and Diagram Canvas 0.40.0

- Diagram Core 0.25.0 adds the `bpmn@3` profile and its model rules.
- Diagram Canvas 0.40.0 adds BPMN editing in the diagram view, with BPMN file import and export, and depends on Diagram Core 0.25.0.
- The diagram deletion questions of the five component packages use `ConfirmDialog`. Those packages are versioned at their own release.

## Svelte 0.78.0, Diagram Canvas 0.39.0 and badge colours

- Svelte adds bilingual ConfirmDialog with safe initial focus, keyboard confirmation, and a busy state that prevents repeated confirmation. Alerts, empty states, notifications, toasts, modal actions and chat actions use aligned layouts on narrow screens. Chat restores visible focus indicators, and MenuPopover fits menus near viewport edges.
- Badge adds the brand tone and reads contrast-adjusted tone colours from Tokens and Themes 0.23.4. The built-in light and dark themes supply distinct badge foregrounds and backgrounds.
- Diagram Canvas 0.39.0 keeps connector labels whole when diagrams are fitted and restores saved layout and notation choices in the DiagramView editor. It continues to use Diagram Core 0.24.0.

## Unreleased — Scene 0.2.0

- `@sentropic/scene` adds four optional features: a picture per baked model, freed with it; a `translucent` argument to `still`; `nativePixels` for subclasses of `ScaledRenderer`; and the shader texts of the still picture, by the `lay` entry, which `testing` re-exports. Without them, drawings are the same.
- The renderer frees a shared model’s atlas and geometry, or a shared mesh’s geometry, when the last batch using it is removed.

## Unreleased — Header in hosted pages

- In Svelte, React, Preact, Vue and Angular, Header can fold when a compatible host pins its own bar. The page button opens the page navigation, actions and account. The Header includes the shared host controller in all five packages.
- Header renders previously discarded children in React and Preact and default content in Vue and Angular, including on standalone pages. In Angular, text-only projection makes the page button available, and an author-supplied `id` identifies `<st-header>`.
- A direct frame without a compatible host shows the full bar after about 120 ms. The focused control is restored when the bar returns and focus is still on the body.
- Svelte's site AppShell accepts `hostMode="preserve"` and uses the Header sheet's positioning and colors over a transparent hero.

## Unreleased — DiagramView and diagram display sizes

- DiagramView is available in Svelte, React, Preact, Vue and Angular. Simple, Atlas and ArchiMate support architecture, workflow, data flow, sequence, lifecycle, tables, classes, trees and timelines. BPMN uses the workflow layout for processes and collaborations. The file layout preserves positions from an imported BPMN diagram.
- The optional editor opens beside retained Atlas and ArchiMate architecture views on desktop and fits the drawing to the available space. BPMN diagrams are read-only.
- DiagramView corrects class compartments and relation ends, separates folded BPMN message ports, pads wrapped ArchiMate type labels, and fixes table numbering, sequence icons, timeline times, dark link labels, phone title sizes and inactive fold controls.
- DiagramView follows the page language when no locale is supplied. DiagramSceneFigure shows its link and Roles legends below the drawing on phones.
- At 100%, DiagramView, DiagramSceneFigure and the static SVG renderers use the Atlas reference card as their display limit. A theme can lower the limit. Fit and fullscreen keep small drawings centred.
- Diagram Core 0.24.0 adds the generated `bpmn@2` profile, its registry entries and its binding.
- Core 0.24.0, Canvas 0.38.0, Svelte 0.77.0, React 0.43.0, Preact 0.4.0, Angular 0.43.0, Elements 0.28.0 and Vue 0.70.0-next.0 ship together. Elements includes the updated dossier and Focus diagram readers. Vue remains on the next channel.

## Graph 0.6.0

- Renamed Graph settings: `ENGRAM_RENDER_BACKEND` selects the WebGL render backend, `ENGRAM_LAYOUT` selects the scene layout, and `ENGRAM_FAST_LAYOUT` enables the copied fast layout. The DS adapter now reads only `SENTROPIC_FAST_LAYOUT`. The former setting names are no longer read.

## Unreleased — Scene 0.1.1

- `@sentropic/scene` uses native JavaScript private fields and methods for glyph caches, drawing buffers and canvas lifecycle handlers. The public `GlyphAtlas` and `GLRenderer` APIs, optional font fallbacks and caller-owned quality storage are unchanged. Keep the original instances when calling their methods.

## Unreleased — Sound 0.1.2

- `@sentropic/sound` adds `engine.connectEffect(source)` for caller-owned Web Audio nodes. They share the effects volume, compressor and ceiling. The engine counts only its own voices.
- One node gets one route. It lasts until the caller uses the returned function, the source fires `ended` or the audio context closes. It stays through `pause`, `open`, `end` and `close`, so the caller silences its own voices. Removing a route neither stops the source nor disturbs its other outputs. Another call with the same node restores a route that the caller disconnected, and returns the same function.
- Code that implements the `Engine` interface itself, such as a test double, must add the `connectEffect` method.

## Bilingual diagrams and complete Atlas titles

- Atlas cards keep the complete title, including at phone widths. The figure measures title lines and link labels at their painted sizes. A saved title policy still takes precedence.
- The diagram figure uses French or English for controls, automatically generated labels and accessible descriptions. Set `locale` to override the page, or `hostLocale` for server rendering. Authored text stays as written. Legends describe the links they identify and omit ambiguous automatic rows.
- In `@sentropic/diagram-canvas` 0.37.0, `edit`, `done` and `editorError` moved from `DEFAULT_SCENE_LABELS` to the result of `resolveSceneEditorLabels(locale, overrides)`. Both exports are available from `@sentropic/diagram-canvas/diagramSceneModel`.
- This release shipped Canvas 0.37.0, Svelte 0.76.0, React 0.42.0, Preact 0.3.0, Angular 0.42.0, Elements 0.27.0 and Vue 0.69.0-next.0. React and Angular now export `DiagramSceneFigure` for the same Atlas and ArchiMate scenes as Preact. Angular uses the Preact figure in the browser and renders the accessible description on the server. The Vue release remains on `next`.

## Unreleased — Preact 0.2.3

- `@sentropic/design-system-preact` 0.2.3 carries the same components and styles as the unpublished `preact-v0.2.2` tag. The release checks now wait for Chrome to close and retry profile removal after transient filesystem errors.

## Unreleased — Angular Modal defaults

- **Breaking change.** An open Angular `Modal` now locks body scrolling and ignores backdrop clicks by default, matching React, Preact and Vue. To retain the previous behavior, set `[closeOnOutsideClick]="true" [lockScroll]="false"` on `<st-modal>` and handle `(close)`.

## Unreleased — LevelMap

- Preact, Svelte, React and Vue export a controlled chapter map for star and tiered scoring. It supports finite and endless chapter navigation, replay, localized reward names, keyboard grid navigation and a dock for small viewports.
- `PaginationNav` adds an adjacent mode for icon-only Previous and Next controls. `Rating` adds compact inline rendering for read-only stars. Both modes are available in the LevelMap frameworks.
- The bilingual docs demonstrate the game host's progress and focus behavior with an original synthetic chapter map.

## Unreleased — Button labels

- Keep visible Button labels to 15 characters. Angular, Preact, React (including Preact's React build), Svelte and Vue warn in development when a rendered label exceeds 15 characters. The label stays intact.
- The repository checks static labels in docs, examples, and Focus and dossier renderers. French and English examples use shorter labels where needed.
- Patch versions for Angular and React (`0.41.2`), Preact (`0.2.2`), Svelte (`0.75.2`) and the Vue next channel (`0.68.1-next.0`). Exact workspace pins move with them.

## Unreleased — Design System Svelte 0.75.1: pane signs

- `AgentRow` and `ScopePanel` replace visible decision severity words with colored signs. `AgentRow` also uses signs for agent liveness. Accessible names and tooltips retain text and can be localized. The Svelte and Vue packages export the `DecisionSignLabels` and `PaneSignLabels` types.
- `@sentropic/design-system-svelte` moves from `0.75.0` to `0.75.1` (tag `svelte-v0.75.1`, patch).
- The `@sentropic/design-system-citation-svelte` workspace peer range now starts at `^0.75.1` for the `0.75.x` line.

## Unreleased — floating comments, and pins that follow the page

- `@sentropic/design-system-svelte` `CommentLayer`, virtual frame path: `threadSurface="popover"` opens a comment and its thread beside the commented block, over the frame, and the side panel only when the reader asks for it. The default `"panel"` keeps the previous behaviour. Under 480px the thread is a band of the frame, clear of its pin when there is room. Pins that meet at the right edge of a narrow frame keep the order of their blocks, above the buttons of the layer. The layer is then a grid: the host gives it a height and the frame `height: 100%`.
- New optional props and context, all additive: `onPanelOpen` (the reader asked for the panel; needed when the host controls `panelOpen`), `controls="none"` with the exported `startCapture()` (the host shows its own buttons), `draft` and `setDraft` in the `composer` snippet, `layout` on `CommentComposer` (`floating`, `reply`) and on `CommentThread` (`surface`), `replyDraft` and `onReplyDraftChange` on `CommentThread`, whose `header` snippet also receives the state and its actions, `expanded` on `CommentPin`, and six optional label keys (`allComments`, `goToPassage`, `backToList`, `surfaceClose`, `discardOnCloseMessage`, `dateLocale`).
- `REVIEW_LABELS_FR` is the complete French pack of the review labels. Its `dateLocale` also writes the dates in French; without that key they follow the browser, as before.
- The frame source keeps the last place of every watched block: the agent reports only what changed, and each partial update removed the other pins. A pick that the page ends (Escape or timeout) also ends in the layer. Both apply to the default path.
- Several threads on one block are one pin with the total of their messages. It no longer has an offset outline behind it, which read as a second pin under the first; its accessible name and the list it opens still tell how many threads it holds.
- Panel cards keep their own height and resolved threads their full contrast. A message without edit nor delete action no longer keeps an empty box after its date.
- `@sentropic/design-system-review-core` agent: pins follow a dossier figure that fills the frame (`data-fullscreen`), images that arrive and animations that end. Blocks behind a surface that covers the frame are `hidden`, and the block that owns the surface takes its place. The last position of a scroll always reaches the shell.
- The agent sends one geometry message every 50 ms instead of the 30 per second that the shell accepts. The shell counts on arrival and closes the session of a frame that sends more: a shell busy for 150 ms during a scroll lost every pin. The protocol and the budget of the shell do not change.
- `@sentropic/design-system-elements` Focus kit: the standalone reader comments on its own page, so its base now leaves out the framed page path of `CommentLayer`. The base stays under its size limit, which does not change.
- No version bump. A host gets the pin fixes only with an agent built from this version of the core.

## Unreleased — readable comment pins

- `@sentropic/design-system-svelte` review pins now draw a comment glyph with the thread's message count (glyph alone for one message, a check badge when resolved, a ring when active) instead of the thread order number. Pin accessible names read in plain words ("Comment thread 1, 3 comments, …, on '…'") and keep the thread order in the spoken name so identically-worded pins stay distinct. The default `pinLabel` changes from "Thread {index}, {count}" to "Comment thread {index}, {count}": pass the old text through the `pinLabel` label to keep it. Host `pinLabel` templates using `{index}` keep working, and the `CommentPin` `index` prop stays for `data-pin-index`.
- Pins sit outside their anchor when the overlay or frame has room and otherwise drop to the corner below the anchor — never cut by the frame or page edge, in both direct and virtual-frame modes.
- Anchor labels without a text excerpt now read by block kind ("Paragraph", "Title", "List item", localized through the new optional `anchorParagraph` / `anchorTitle` / `anchorListItem` label keys) instead of the generic "Document passage" label. Hosts with an older pack that localized only `anchorElement` keep that wording for the new kinds. No version bump: the change rides the unreleased Svelte 0.75.0 train.

## Unreleased — Preact: interactive diagram figure

- `@sentropic/design-system-preact` exports `DiagramSceneFigure`, `DiagramCard` and `DiagramZone`, ported from the Svelte components: container folding (internal or controlled with `collapsed` and `onFoldChange`), zoom, pan, whole-scene view, full screen, keyboard access and server render. `document`, `view`, `presentation`, `collapsed`, `title`, `label` and `portrait` accept signals; the portrait toggle writes a host signal back and reports through `onPortraitChange`. Preact hydration of a server-rendered figure is not verified.
- Covered profiles: `generic@2` and `archimate@2`. Other profiles and numbered flows are refused with a visible message.
- The package now depends on `@sentropic/diagram-canvas` `0.36.0`. Its stylesheet adds the diagram rules composed from the Svelte baselines. No version bump.

## Unreleased — only containers fold on published diagram surfaces

- Focus dossiers: only a card that contains other cards has a fold toggle. The host no longer passes `foldableCards`, so leaf cards lose their toggle.
- Diagram editor: the reader shows the live scene figure at the authored geometry. The static SVG stays for server rendering, scripts disabled and print.
- Docs: the scheduling page paints its ArchiMate grouping with the engine, as a container that folds.
- Svelte and Vue pin the rule with the same three cases. Vue still has no `foldableCards` prop on purpose.

## Unreleased — process@1 swimlane model unpublished (docs-only, owner request 21/12)

- The never-validated `process@1` swimlane model is unpublished as a reference at the owner's request (21/12). Removed from every public surface: the docs-site page and its example scene, the navigation entry, the shipped authoring skill's workflow example and palette recommendation, the published captures under `docs/` (`docs/process-stage-lanes/`, `docs/diagram-narrow-stroke/process-parcours-*.png`), and the internal demo fixtures of the Elements Chromium suite. The `process@1` engine code and its guard tests are untouched; their purge is a separate, later lot.
- This entry supersedes the present-tense claims below: the "Unreleased" Archify process card sections (16:9 cards, option-B tint, corner number, stage lanes) and the Vue/Svelte release notes that present the model as a shipped, owner-decided feature describe history, not current guidance. In particular the claim that `packages/elements/skill/SKILL.md` recommends a palette in its workflow example no longer holds: that recommendation was removed with the unpublishing, and the skill now states the model must not be authored or recommended. Do not use the model as a reference or example.

## Unreleased — Diagram Canvas 0.36.0: shared notation adapters and headless decision dossier

- `@sentropic/diagram-canvas` `0.35.0` → `0.36.0` (tag `diagram-canvas-v0.36.0`, minor). One published version carries two sets of exports. No export is removed. Pins `@sentropic/diagram-core` `0.23.0`.
  - Notation adapters (#528), on the root entry: the notation adapters and the shared card, container and link plan that Svelte, Vue and the static SVG mount for atlas and ArchiMate (`src/presentation/notation.ts`: `sceneNotation`, `sceneElement`, `sceneLinks`, `sceneMarkers`, `drawElement`, `drawnLinks` and their types).
  - Decision dossier (#526), as two subpath exports: `./decision-dossier`, the headless controller, validation, labels, visual registry and YAML answer of the decision dossier, and `./decision-dossier/scene`, its diagram scene inputs.
- `0.35.0` is on npm without these exports, so the Svelte and Vue sources of #528 and the Svelte `DecisionDossier` component of #526 need the new version. Exact Canvas pins move from `0.35.0` to `0.36.0` in `apps/docs`, `packages/components-svelte`, `packages/components-vue`, `packages/diagram-codecs`, `packages/elements` and `package-lock.json`. Those four packages are not yet on npm at their current versions, so they keep them. This replaces the Canvas `0.35.0` pin named in the Elements `0.26.0` section below.
- The `slide-16x9.v1` contract fixture is regenerated: only the recorded Canvas version and its two derived digests change.

## Unreleased — Diagram Core 0.23.0: retype command and placement size locks

- `@sentropic/diagram-core` `0.22.0` → `0.23.0` (tag `diagram-core-v0.23.0`, minor). Adds the invertible `retype-entity` command (`src/commands.ts`, `COMMAND_KINDS`) and optional `w`/`h` size fields on `DiagramPlacementLock` (`src/diagram-placement.ts`) to support authored geometry retention through folds.

## Unreleased — Diagram Canvas 0.35.0: Portrait 9:16, folding and ArchiMate v2 routing

- `@sentropic/diagram-canvas` `0.34.1` → `0.35.0` (tag `diagram-canvas-v0.35.0`, minor). Ships Editor Stage 1 (`src/editor/core`, `src/editor/packs/archimate`, `src/editor/packs/r7`, `src/editor/scene`), Portrait 9:16 compact phone layout behind explicit opt-in flags, foldable cards and on-route labels (#514), and ArchiMate v2 corridor routing, restacking up to 480 px and single-line zone tab floors (#515). Pins `@sentropic/diagram-core` `0.23.0`.
- r7 arrows on wide composed dossiers (#519): authored `generic@2` compositions with at least one container and complete r7 text (kicker, title, and body or subtitle on every card and container) now use the native r7 connectors. Links dock on facing sides, directly facing neighbours are routed first, long runs keep 48 px from zone walls instead of hugging the bottom edge, and a gap widens only when its label needs the room. Scenes that already declare an r7 connector presentation, legacy callers and incomplete compositions keep their layout. `./focus-bridge` also exports `hasCompleteR7Entities` and `missingR7EntityFields`.
- Exact Canvas pins move from `0.34.1` to `0.35.0` in `apps/docs`, `packages/components-svelte`, `packages/components-vue`, `packages/diagram-codecs`, `packages/elements` and `package-lock.json`.

## Unreleased — Elements 0.26.0: Portrait 9:16 dossier mount and public layout subpath

- `@sentropic/design-system-elements` `0.25.0` → `0.26.0` (tag `elements-v0.26.0`, minor). Adds the public `./diagram-layout` and `./dossier-mount.css` subpath exports, enables foldable cards, on-route labels and ArchiMate Portrait 9:16 in the dossier mount (#514), reports missing diagram companions in `focus-kit`, and stops injecting `<style>` elements in the 3D R0a build. Pins `@sentropic/diagram-canvas` `0.35.0` and `@sentropic/design-system-svelte` `0.75.0`.
- r7 arrows (#519): the Focus kit, the dossier mount and the static dossier SVG draw composed `generic@2` architecture scenes with the Canvas `0.35.0` r7 routes. The static SVG places labels on their routes like the live figure, so phone widths no longer split words or draw leaders for these scenes. The standalone Focus kit CSS drops unreferenced foundation and terminal tokens to stay within its unchanged size budget.

## Unreleased — Diagram Codecs 0.11.1: aligned with Diagram Canvas 0.36.0

- `@sentropic/diagram-codecs` `0.11.0` → `0.11.1` (tag `diagram-codecs-v0.11.1`, patch). Aligns the `@sentropic/diagram-canvas` dependency pin to `0.36.0`. Skips `diagram-codecs-v0.11.0` on purpose: that tag already exists on `origin` (`69c50c13f`, pinned Canvas `0.33.0`) and was never published to npm (max published `0.1.1`).

## Unreleased — Vue 0.68.0-next.0: ontology-studio, Portrait 9:16 and ArchiMate parity

- `@sentropic/design-system-vue` `0.67.0-next.0` → `0.68.0-next.0` (tag `vue-v0.68.0-next.0`, dist-tag `next`, minor). Adds the `./ontology-studio` subpath export, Portrait 9:16 viewport controls and foldable cards (#514), the `archimate@2` Sparx painter, ERD and Archify process card parity, and `ThemeProvider` value validation. Pins `@sentropic/design-system-themes` `0.23.3`, `@sentropic/diagram-canvas` `0.36.0`, `@sentropic/graph` `0.5.0`, and optional Elements peer `0.26.0`. Exact `0.68.0-next.0` pins move in `apps/docs`, `packages/dataviz-vue`, and `package-lock.json`.

## Unreleased — React 0.41.1 and Angular 0.41.1: theme validator and typography fixes

- `@sentropic/design-system-react` `0.41.0` → `0.41.1` (tag `react-v0.41.1`, patch). Ships the `ThemeProvider` value validator and base typography review fix, pinning `@sentropic/design-system-themes` `0.23.3`. Exact `0.41.1` pins move in `apps/docs`, `packages/dataviz-react`, `packages/components-preact` (dev), `packages/dataviz-preact` (dev), and `package-lock.json`.
- `@sentropic/design-system-angular` `0.41.0` → `0.41.1` (tag `angular-v0.41.1`, patch). Ships the `Accordion` compiled-dist chevron fix, `ThemeProvider` value validator and base typography review fix, pinning `@sentropic/design-system-themes` `0.23.3`. Exact `0.41.1` pins move in `apps/docs`, `packages/dataviz-angular`, and `package-lock.json`.

## Unreleased — Design System Svelte 0.75.0 (Graph 0.5.0, Citation Svelte 0.1.0): studio views

- `@sentropic/graph` `0.3.1` → `0.5.0` (tag `graph-v0.5.0`). The `0.4.0` slot was reserved on purpose for the GL-0 WebGL primitive-parity lot (positioned frames and atlas text) and `0.5.0` for GL-3 (positioned r7 connectors); neither was ever tagged, so both ship together in `0.5.0`. On top of the GL lots, `0.5.0` carries the Studio transplant: the `./scene` projections, and the new `./studio`, `./studio/canvas` and `./studio.css` subpath exports (types included) that share the Studio controller, projections and canvas across adapters.
- `@sentropic/design-system-svelte` `0.74.0` → `0.75.0` (tag `svelte-v0.75.0`). Ships the commits merged since `svelte-v0.74.0` (including #514 Portrait 9:16/folding and #515 ArchiMate routing), among them the opt-in `./ontology-studio` entry (`OntologyStudio`, `GraphViewer`, `StudioRail`, `TimeScrub`, `StudioSearch`, `ReconciliationView`, `SelectionPanel`, `StudioInspector`), the diagram-editor editing capability, the chat code mode and the login screen. Its exact pins are `@sentropic/graph` `0.5.0`, `@sentropic/diagram-canvas` `0.36.0`, `@sentropic/design-system-themes` `0.23.3`, `@sentropic/design-system-review-core` `0.2.1`, `@sentropic/design-system-rich-text` `0.1.1` and, as a devDependency, `@sentropic/design-system-theme-dsfr` `0.2.2`. Exact `0.75.0` pins move with it in `apps/docs`, `packages/artifact-shell` (dev and peer), `packages/dataviz-svelte`, `packages/elements`, and `package-lock.json`; those consumers ship the new pin at their next version bump. The `packages/citation-svelte` peer range now also accepts `^0.75.0`.
- `@sentropic/design-system-citation-svelte` `0.1.0` (tag `citation-svelte-v0.1.0`) is published for the first time: the Svelte cited-source viewer (`CitedSourceViewer`, `bodies/MarkdownBody`, `bodies/PdfBody`) transplanted from `@sentropic/cited-source-viewer` 0.2.0, with `TRANSPLANT.sha256` riding in the tarball as its provenance register. It depends on `@sentropic/design-system-citation-core` `0.2.0` (on npm) and declares `pdfjs-dist` as an optional peer (`^4.10.38 || ^5.0.0`): the PDF engine imports `pdfjs-dist` lazily and only when a PDF source is opened, so Markdown and text sources never load it, and hosts that neutralise PDF rendering (an empty `pdfjs-dist` package, as engram does) can omit it. New publish workflow `citation-svelte-publish.yml`, modelled on `citation-core-publish.yml` with the first-publish bootstrap path.

## Diagram Canvas 0.34.1: public ArchiMate Sparx painter

- `@sentropic/diagram-canvas/archimate-sparx` is a new public subpath export (additive, patch). It re-exports the ArchiMate Sparx painter from `src/presentation/archimate-sparx.ts`: `renderArchimateSparxCard`, `renderArchimateEdgeSvg`, `archimateTextOverflow`, `archimateRelationOf`, `ARCHIMATE_SPARX_GEOMETRY` and their input/output types (`ArchimateSparxNodeInput`, `ArchimateEdgePaint`, `ArchimateTextOverflow`, `ArchimateRelationSpec`, `ArchimateSparxText`, `ArchimateSparxType`, `ArchimateSparxMetrics`, `ArchimateTextSlot`, `ArchimateRelationStyle`, `ArchimateHeadKind`). The module is DOM-free like the rest of the package. Requested by the ontologies consumer so it can switch to the npm package.
- Exact Canvas pins move from 0.34.0 to 0.34.1 in `apps/docs`, Svelte, Vue, Diagram Codecs, Elements and `package-lock.json`. Those consumers are not republished: they ship the new pins at their next version bump.

## Elements 0.25.0: chat code mode

- Elements 0.25.0 (minor) releases the chat code mode merged by #497 and #505: `<st-chat-permission-request>` in `@sentropic/design-system-elements/chat-code` renders the CLI's ordered permission choices, with a review step, a read-only fallback and outcome states. `chat-code.js` now ships minified, and its build budget rises from 64 kB to 96 kB (owner decision, 2026-12-19). The build measures 66,714 bytes. The checks for bundled Svelte, network calls, `innerHTML` and inline styles are unchanged. See `packages/elements/CHANGELOG.md`.
- Elements 0.25.0 pins Diagram Canvas 0.34.1. Vue's optional Elements peer moves to 0.25.0.

## Diagram Canvas 0.34.0: legible ArchiMate sheets

- `@sentropic/diagram-canvas/archimate-sheet` exports `routeArchimateSheet`, `fitArchimateSheet`, `archimateLegibleType` and `measureArchimateSheetFrames` for fitting and routing grids. Optional arrangement respects authored placement unless the caller requests an override.
- The subpath also exports `orderArchimateSheet`, `orderSheetCells`, `discoverTrays`, `allocateTrays` and `routeCrossings` for standalone ordering and routing analysis.
- `metrics: "legacy"` preserves the 0.32.0 card geometry and typography when passed to the card renderer and supplies the legacy base roles for sheet fitting. The subpath exports `ArchimateSparxMetrics` and `ArchimateSparxNodeInput`. The API additions preserve existing defaults.
- r7 scene card tints (#503): `convertR7Scene` maps an optional `palette.tints` category fill and legend to DS palette tones. The pale card fill is opt-in (`surfaceTint`), enabled only for scenes that declare `palette.tints`; untinted cards keep the theme card surface.
- Elements 0.24.3 pins Diagram Canvas 0.34.0. Vue’s optional Elements peer moves to 0.24.3.
- Exact Canvas pins move from 0.33.2 to 0.34.0 in `apps/docs`, Svelte, Vue, Diagram Codecs, Elements and `package-lock.json`.

## Unreleased — Design System Tokens 0.23.3, Themes 0.23.3 and Preact 0.2.1

- Themes applies base typography to each theme scope, exports `@sentropic/design-system-themes/styles/base.css`, and includes the terminal defaults (`withTerminal()`). It pins Tokens `0.23.3`.
- Tokens `0.23.3` has no content change. It is republished in lockstep with Themes `0.23.3`, because the `core-v0.23.3` tag publishes both packages at the same version. Skips `core-v0.23.1` (`fe5c78b27`) and `core-v0.23.2` (`4ebd619f6`) on purpose: both tags already exist on `origin`, both were tagged but never published to npm (max published `0.23.0`), and their `npm-publish.yml` verify jobs failed before anything was published (runs `50451492265` and `50940233966`). Root cause: the root `test` script ran `node --test scripts/*.test.mjs` with every guard file in parallel, so the Elements catalogue guard's `build:node` (whose `prebuild:node` deletes `packages/elements/dist/explorer-static`) raced the tarball guard's `npm pack`, whose `prepack` reads that folder. The root `test` script now runs the guards through `scripts/run-script-guards.mjs` — the runner the main CI licensing job already used — which completes the catalogue build before any sibling packs Elements.
- Preact `0.2.1` pins Themes `0.23.3` so its applications receive the scoped typography and terminal defaults. Skips `preact-v0.2.0` on purpose: that version is already on npm (published 2026-12-18 from tag `7d9c99fb5`) with the Themes `0.23.0` pin.
- The Office registry profiles (`1.0.2`) are regenerated to record their Themes `0.23.3` and Tokens `0.23.3` sources.

## Unreleased — Folded Focus diagram labels

- Diagram Canvas 0.33.2 retries label placement between folded `generic@1` groups using obstacle-aware detours and available dock slots.
- Elements 0.24.2 pins Diagram Canvas 0.33.2 for the Focus SVG renderer. Vue’s optional Elements peer moves to 0.24.2.
- Exact pins move in `apps/docs`, Svelte, Vue, Diagram Codecs and `package-lock.json`. Those packages are not republished: they ship the new pins at their next version bump.

## Diagram Canvas 0.33.1

- ArchiMate v1 cards now render at phone widths. The narrow breakpoint includes widths of 480 px or less. Desktop output is unchanged. ([#494](https://github.com/rhanka/sent-tech-design-system/pull/494))

## Unreleased — CSP-safe login styles

- Elements 0.24.1 styles `<st-login-screen>` through `adoptedStyleSheets`, with a same-origin `login.css` fallback set by `stylesheet-href`. No `<style>` element is filled at runtime, so the element works under a strict `style-src 'self'` policy. Vue’s optional Elements peer moves to 0.24.1.

## Unreleased — Design System Preact 0.2.0 (Hero, Themes 0.23.0)

- `@sentropic/design-system-preact` adds `Hero` with full and compact layouts, a decorative image and overlay, leading and action slots, and an optional accessible scroll link.
- `AppShell variant="site"` now renders `topChrome` followed by `main`, falling back to children when `main` is absent.
- The published `styles.css` grows from the 11 screen dependencies in 0.1.0 to 212 shared Svelte baselines, including the shell, typography, forms and Hero. Packaging tests check root selectors independently of child selectors.
- Themes moves from 0.16.1 to 0.23.0 and brings Tokens 0.23.0. The private Dataviz Preact workspace pins the new Preact package at 0.2.0.

## Unreleased — Shared diagram fold controls

- Diagram Core 0.22.0 allows assessments to contain assessments. This changes the `archimate2` profile digest. Canvas 0.33.0 and the docs app pin Core 0.22.0.
- Diagram Codecs 0.11.0 preserves connector arrowheads and label styling in Office SVG exports and checks imported XML against namespace and size limits. Use `parsePresentationXml` in place of `parseSvgXml`.
- Elements 0.24.0 adds the standalone `<st-login-screen>` custom element at `@sentropic/design-system-elements/login` and uses Canvas 0.33.0 for static diagrams. Vue’s optional Elements peer moves to 0.24.0.
- Folded generic and R7 containers show a kicker, child preview and member count (`labels.memberCount` and `memberCount`). Svelte and Vue use a small ghost IconButton. Static SVG includes the toggle stylesheet and allows visible overflow. ERD labels match their link strokes and ERD headers use the shared glyph.
- Canvas adds optional `linkBridges`, the routing types `NoTravelStrips` and `RouteGate`, and the ArchiMate exports `archimateRelationHeadHalfWidths` and `ArchimateSparxType`.

`@sentropic/diagram-canvas` 0.33.0 exports `foldToggleStyle`, `archimateFoldSide`, `headerToggleOffsets` and `FoldToggleProps` from `./diagramCardModel`. Svelte and Vue now pin this version so their packaged controls use the same geometry as the static renderer.

## Unreleased — Design System Svelte 0.74.0 (Diagram Canvas 0.32.0, Themes 0.23.0)

- `@sentropic/design-system-svelte` (`0.73.0` → `0.74.0`, tag `svelte-v0.74.0`). It is the first published version after `0.73.0`. The planned `0.73.1` and `0.73.2` patches were never published, and their changes ship here. Changes since `svelte-v0.73.0`:
  - **Packaging**: `dist/*.svelte` ships JavaScript (`scripts/package-dist.mjs`), the exports map accepts per-component deep imports (`"./*.svelte"`), `Icon` ships its token rules as a stylesheet and renders the package's own Lucide icon bodies, so `@lucide/svelte` moves to `devDependencies`. New gates: `test:dist` and `test:dev-mount`.
  - **Ontology Explorer (lot 1)**: `OntologyExplorerShell`, `ExplorerTree`, `EntityInspector`, `EntityCard` and the hover card, with the r1 review fixes and `HoverCard` contrast and text-size protection against host typography.
  - **Diagrams**: ERD deterministic orthogonal routing with IE crow's feet, phone layouts and field-name typography; Archify process cards (16:9, tint, corner number); one ArchiMate painter for live Svelte and static paths with bounded card text; R7 container padding resolved as a CSS length, fixed H2 corridors, wrapped connector labels and corner legends; diagram scene symbols re-exported for the website and `occurrenceRef` through `./focus-bridge`.
  - **Review**: localized authorship and compact-panel controls, French sponsor elision, wrapped sponsor names, and a thread panel that shrinks for the French filter chips.
  - **Themes**: `ThemeProvider` consumes the tenant theme value validator of Themes `0.23.0`.
- Dependency moves: `@sentropic/diagram-canvas` `0.30.0` → `0.32.0` (which pins `@sentropic/diagram-core` `0.21.0`), `@sentropic/design-system-themes` `0.22.0` → `0.23.0` (dependency and devDependency). The other exact pins are unchanged: `@sentropic/graph` `0.3.1`, `@sentropic/design-system-review-core` `0.2.1`, `@sentropic/design-system-rich-text` `0.1.1`, `@sentropic/design-system-theme-dsfr` `0.2.2` (dev). All of them are on npm.
- Exact `0.74.0` pins move with it in `apps/docs`, `packages/artifact-shell` (dev and peer), `packages/dataviz-svelte`, `packages/elements`, and `package-lock.json`. Those consumers ship the new pin at their next version bump. The `packages/citation-svelte` peer range now also accepts `^0.74.0`.
- The component index (`packages/component-index/generated`) is regenerated for the Svelte source version `0.74.0`.

## Unreleased — Elements 0.23.0

`@sentropic/design-system-elements` now exports `./explorer-static` for standalone ontology previews and scriptless lineage views. The export uses Diagram Canvas 0.32.0 and its bridge to Diagram Core 0.21.0. The optional Elements peer in Vue moves to 0.23.0.

## Unreleased — Ontology Explorer M2

`@sentropic/diagram-core` 0.21.0 adds the explorer and gap schemas, their SHA-256 digests, and the conversion and gap-joining functions used by Elements’ `./explorer-static` entry. Diagram Canvas and the docs app pin this version. Elements reads explorer data through the new `@sentropic/diagram-canvas/explorer-bridge` entry.

## Unreleased — Ontology Explorer lot 1: shell, entity card, hover card (Svelte reference)

First lot of the Ontology Explorer design (`scratchpad/rev/ontology-explorer-design-muse.md`, §§1.A, 1.C, 1.E, 5, Lot 1). Svelte is the reference adapter; no version is bumped here, and no React/Vue/Angular port is part of this lot.

- `@sentropic/diagram-canvas`:
  - `src/presentation/entityCard.ts` generalises the ERD card painter: `measureEntityCard()` then `renderEntityCardSvg()`, with **no row cap** (44-row entities measure fully; the *view* folds the tail into one `overflow` row, `maxVisibleRows` defaults to `component.lineage.cardMaxVisibleRows` for the lineage variant and to no cap for ERD), nested `group` and `subtype` rows (Barker box-in-box), measured 12-unit indents, and a variant paint table (`lineage`, `erd-crowsfoot`, `erd-barker`) that keeps every colour and size in `--st-*` tokens.
  - `src/presentation/hover.ts` implements DS-1…DS-3's framework-free half: `HoverPayload`/`HoverResult`/`HoverForFn` types, `HOVER_PAYLOAD_MAX_UTF8_BYTES` (2048), `trimHoverPayload()` (deterministic, canonical serialisation, trims trailing property rows → excerpt → title by whole code points, never `provenance`), `validateHoverPayload()` (schema + byte cap + identifier shapes rejected) and the `hoverForFromDocument()` stub.
  - `src/presentation/explorer.ts` builds the two explorer models: `buildExplorerTree()` (lineage lane → band, ERD frame, descendant counts, one bucket for entities the grouping forgot, diagnostics for dangling references) with its flat search index, `searchExplorerEntities()` (label + contract `searchTerms` only, case/diacritic-folded, 50-result cap with the pre-cap total) and `projectInspectorEntity()` (every section; an `href` survives only with an `http(s):` or `#` scheme, any other scheme is dropped **with a diagnostic**).
  - `src/presentation/ontologyTypes.ts` holds the shared types; `src/presentation/ontologySpacing.generated.ts` is the generated numeric mirror of the new tokens.
- `@sentropic/design-system-tokens` exports `createOntologyComponent(semantic)` for hosts that want to scope `component.lineage.*` and `component.hoverCard.*` to the explorer. The cards work with the shared theme alone. Labels and provenance use the tooltip foreground unless the host supplies `semantic.text.inverseSecondary` or a card override. `src/ontologySpacing.ts` supplies the geometry shared with the headless canvas through `scripts/sync-diagram-spacing.mjs`.
- `@sentropic/design-system-svelte`:
  - `OntologyExplorerShell` composes `AppShell` (no fork) and adds desktop collapse-to-rail for both side panes — the collapsed pane is `hidden` + `inert`, never unmounted, and focus returns to the exact node it left. `[` / `]` toggle the panes (ignored inside a text field), `Ctrl/⌘ K` re-opens a collapsed tree and then focuses the search, `Esc` peels the selection then the search. Landmarks, a labelled centre placeholder, a status strip carrying the entity count and every diagnostic, plus a per-view keyboard-help disclosure.
  - `ExplorerTree` wraps `TreeView` + `Search`: kind/count badges on group rows (`TreeView` gains the additive `kindLabel` and `count` props), a filtered flat result list instead of a DOM scan, and a refine row past the 50-result cap.
  - `EntityInspector` renders every section (title + kind, detail, property rows, provenance with anchors, slides, workbooks, neighbours as selection buttons that name their destination before their link label) and refuses to paint a non-`http(s)`/`#` href even when a host hand-builds the model.
  - `EntityCard` is the DOM twin of the measured model: the root declares the lattice as `--st-entityCard-*` custom properties (`width`, `headerHeight`, `rowHeight`, `padding`, `indentStep`, `keyWidth`, `fontSize`, `titleFontSize`, `kindWidth`, `gap`, `foldWidth`) and the stylesheet lays the rows out on it, so `header + rows × pitch` reproduces `model.height` to the pixel, the key and type columns include nested subtype attributes, the title and kind fit beside the fold control, a folded card measures and paints as its header alone, and the overflow row becomes a real `[data-entity-card-overflow-expand]` control when the host wires `onExpandOverflow`. `hoverFor` resolves lazily on the first hover/focus and is cached per occurrence (`view/occurrence`, and `view/occurrence/row` over an attribute row). `HoverCard` is the DS-1…DS-3 surface: hover **and** focus, validation for direct and custom payloads, a transparent 8 px hover area between trigger and tooltip for slow pointer travel (WCAG 1.4.13), `role="tooltip"` + an `aria-describedby` merged onto the **focused** occurrence and restored byte for byte (a host hint survives), `described: false` renders nothing at all, `Esc` dismisses, opacity-only token motion, and the truncation mark plus its visually hidden companion. `Tooltip` is untouched.
- `apps/docs`: new `/components/ontology-explorer` demonstration page over a synthetic 40-entity fixture (three lanes, six bands, four frames, one entity with two refused schemes, three hover payloads), with responsive measured cards that display the Barker subtype. The Chromium suite `test:browser:ontology-docs` checks the demo at 390×844 and 1440×900. The catalogue rows and the React/Vue/Angular ports land with the adapter lots, so the docs navigation guard keeps excluding these five names, like the review and survey kits before them.
- Tests: 40 canvas presentation cases (card measure + painter snapshots at 0/1/44 rows, nested group, overflow; hover trim property test over a fuzzed Unicode corpus with astral planes and golden bytes; tree/search/inspector projections), the Svelte shell/tree/inspector/card/hover suites, and token cases pinning the optional leaves and the geometry mirror.

## Unreleased — Archify process cards: 16:9, option-B tint, corner number (Diagram Canvas, next minor above `0.32.0`)

- `@sentropic/diagram-canvas`, the `process@1` / flowchart workflow profile, carrying the owner's 10/12 Archify decisions into the renderer:
  - **16:9 step cards.** `PROCESS_CARD_BOUNDS` snap the width to a multiple of 16 between `144` and `160` (`144 × 81` … `160 × 90`), and `measureProcessBox` derives the height from the width, so a step card is exactly 16:9 whatever rect a host hands in — a supplied width is snapped into the same bounds first (`180` measures `160 × 90`, never `180 × 101`), which is also what `measureProcessCardBox` returns on its own; the component card ratio (`460 × 200`) is never used for a workflow step. `dataflow@1` lineage nodes keep their shaped, text-driven box.
  - **`measureProcessStepBox` keeps its signature.** The card is measured by its own `measureProcessCardBox(title, subtitle, measureLines)`, exported next to it: `measureProcessStepBox(title, subtitle, numbered, measureLines)` keeps the four arguments it always had, so no consumer compared its third position to a function. `numbered` no longer reserves title width (the corner number never does) and the shaped box is otherwise unchanged.
  - **Option B surface.** A step card is tinted (`color-mix(in srgb, <role> 14 %, var(--st-semantic-surface-raised))`) only when the view declares a palette for its `category` — through the presentation `categoryTokens` or the figure `palette` prop, which wins. An engine-assigned fallback colour still frames the card but never tints it, so the profile stays neutral (option A) by default and reaches Archify's always-tinted look (option C) only when an author declares the palette — and the authoring skill now says so: `packages/elements/skill/SKILL.md` recommends a palette in its workflow example instead of shipping a palette-free one. `ProcessCategorySwatch` gains `tint` and `declared`; `processCardTint`, `declaredProcessCategorySwatch` and `processCategorySlotSwatch` are exported, and the card carries `data-process-surface="tint" | "neutral"`.
  - **Centred card, no icon, corner number.** The title block is centred horizontally and vertically in the whole card; the step number is a bare `12 px` text run in the top-left corner (`data-process-step-badge=""`) that never shifts or narrows the text, and an authored `stepNumber` may be a letter (`A`, `B`…). The inset is shape-aware: a square-cornered card keeps `x = 8`, and a capsule (`start`/`end`), a `decision` chamfer and a `source` slant push the number right until its em box clears their own outline, so no variant paints the number across its border. `createProcessFlowExtension({ numbered: false })` drops the generated numbers **and** the authored `stepNumber` values. The old pill badge, the title-width reservation and the badge-clearing text offset are gone.
  - **Branches stay side by side on a phone.** By default, a top-to-bottom diamond with two long titles measures `160 + 24 + 160 = 344` px and fits a 390 px column. At 320 px the layout narrows both cards to the smallest 16:9 size, keeping the branches side by side at `144 + 24 + 144 = 312` px. Only a band wider than the target at `144` px stacks into one reading column — the 48 px `NARROW_LABEL_RESERVE` gutter never decides it alone, because one reading column chains the branches, runs every bypass route down the same side and lands the routes on half-length final runs, which painted `32.889`-unit arrowheads on two of the four edges of that diamond. The opt-in `processRowWrap` Focus path still spends that gutter to wrap (the `parcours-remise` case whose labels had no room two-up) and keeps 16:9 cards.
  - **One painter for both hosts.** `renderProcessCardSvg` owns the `<svg>` card element; the Svelte `DiagramSceneFigure` and the Vue `DiagramProcessNode` both call it instead of duplicating the wrapper.
  - Tests: `tests/presentation/processCards.test.ts` (34 cases: exact 16:9 on the laid-out rects of an LR and a laned flow at 1440 and 390 plus the direct-measurement snap, neutral surface without a palette, tint from `categoryTokens`, tint from the `palette` prop with the prop winning, centring and corner-number geometry, authored letters, `numbered: false` dropping authored numbers, corner-number containment for all ten variants at both card sizes, six goldens — numbered, unnumbered, multiline + subtitle, lettered, partial palette, and a full `dataflow@1` lineage scene covering geometry, shapes and neutral fills — and dataflow left untouched), the new host fixtures of `components-vue/src/process-parity.test.ts` (lettered, multiline, partial palette, unnumbered, identical DOM on both hosts) and the re-pinned `process@1` digests of `profileIsolation.test.ts` (the `generic@2` digests are byte-identical to `main`).

## Unreleased — Consumer witnesses for every compiled dist (React, Vue, Angular, Preact)

- **No defect of the #448 class found, so the audit repaired nothing; the follow-up bullets at the end of this entry repair the three gaps it recorded.** The #448 follow-up asked whether the four compiled ports carry the failure class #448 fixed in Svelte. An audit of what `npm pack` really ships answers no: none of the four tarballs contains a `.ts`, `.tsx` or `.vue` source (only `.d.ts`), all 1246 shipped `.js` files parse with esbuild's `js` loader, no runtime CSS sub-request is left to a bundler, and `Icon`'s token rules already come from `dist/styles.css` — exported as `./styles.css` and protected by `sideEffects`. No runtime change, no version bump; the entry records the audit and the gates that keep the answer true.
- New `scripts/consumer-witness/`: `harness.mjs` (stage a built `dist/` as an installed `node_modules/@sentropic/design-system-*`, bundle it with the real esbuild of this workspace, execute the bundle against a DOM), `dist-consumable.suite.mjs` (the five checks below) and `dev-mount.mjs` (the browser witness).
- Each of `components-react`, `components-vue`, `components-angular` and `components-preact` gains `tests/packaging/dist-consumable.test.mjs` (package script `test:dist`) and a `test:dev-mount` script, both run by `verify.yml` in the shard owning the workspace. The suite pins, from the packed tarball: no TypeScript/SFC source and a plain-loader parse of every `.js`; `./styles.css` exported, kept by `sideEffects`, carrying `@layer st-icon` and the 2.25 default-stroke selector; the icon source is consumable, read over the exported entry graph — every `exports` target followed through relative imports — so a stale file a cached `dist/` leaves behind is reported by name rather than failed on (see below); and an esbuild bundle of `Accordion` (chevrons), `Button` + `Icon` and `DataTable` mounts with the expected attributes. Angular adds one check the others do not need: every `ɵɵngDeclare*` file in `dist/` is run through Angular's own linker, which is what a consumer's `ng build` does with partial compilation.
- Icon policy, asserted per package rather than assumed: React keeps `lucide-react@0.562.0` and Preact keeps `lucide-preact@0.562.0` — both ship zero `.ts`/`.tsx` files and an entry that parses as JavaScript, proven on the installed copy, not on a README. Vue and Angular ship no icon package at all (the glyphs are compiled into `dist/`); the suite forbids `lucide-vue-next` and `lucide` from reappearing in their shipped JavaScript.
- `dev-mount.mjs --framework <fw> [--mode vite|esbuild]` drives headless Chromium over CDP (9333 by default) in both modes, at 1440: a real Vite dev server on the installed package and a production esbuild bundle. It pins computed styles, which jsdom cannot: `st-icon` on the SVG, the default 2.25 stroke, an explicit `strokeWidth: 1.5` surviving, the `data-st-icon-stroke` marker, and a themed override taking effect. The screenshots taken after the change are byte-identical to the audit-time ones for seven of the eight framework/mode pairs; the eighth (`react` under the dev server) differs only because its audit-time artifact predates the final driver, and its pins match once the temp paths are discounted.
- Follow-up on the same branch — every finding this entry recorded as known is now repaired. `components-preact`'s `dist/styles.css` composes the package's whole export surface (211 Svelte baselines instead of 11) instead of the eleven components the two screens happen to render, so an import of `Accordion` or `DataTable` alone is styled like the other ports; the eleven original blocks remain a byte-exact prefix of the file, so nothing already styled moves. `tests/packaging/dist-styles-coverage.test.mjs` reads the shipped `dist/index.js`, the class literals each exported module renders and the selectors of `dist/styles.css`, and fails naming every exported component no rule matches, with four justified exceptions in `NO_OWN_CSS` (`Inline` and `Stack` are `Flex` wrappers whose layout rides inline styles in every port, `MenuTriggerButton` renders `IconButton`'s classes, `NavDrawer` renders no `st-` class). Preact's browser witness now matches React and Vue byte for byte.
- `components-angular`'s Accordion routes its chevron through the `Icon` component, as React, Vue and Preact do: `m6 9 6 6 6-6`, the `st-icon` class, and the 2.25 stroke declared on the element instead of a hand-written `<svg>`. The browser witness pins that path and stroke across the four ports. The captured pixels do not move, and that is the correct result: the audit's `1px` was `getComputedStyle` on the `<svg>`, which carried no `stroke-width`; the `<path>` inside already declared `2.25`. What changes is the contract — the class, the theming hook, the canonical path — not the rendering. `components-angular` also gains the `README.md` its three siblings had, including the `styles.css` import.
- `scripts/vue-sfc-build.mjs` deletes, before it emits, every `dist/` file no `src/` file derives: the pre-Vapor `dist/<Name>.js` names and the emits of deleted SFCs cannot survive a restored dist cache. `dist/vapor` and `dist/classic-3.5` are regenerated wholesale and skipped. Proved on a real build, which removed three planted files and kept all 247 live SFC emits.
- The component index is regenerated in this branch: the Angular delivery channel of the `accordion` contract digests `packages/components-angular/src/Accordion.ts`, which the chevron change edits. `npm run index:check --prefix packages/component-index` reports `448 artifact(s) fresh` on the committed tree; the four `dataviz-*` declaration builds the generator reads were built for the run.

## Unreleased — Svelte dist ships JavaScript, and per-component deep imports (next patch above `0.73.1`)

- `@sentropic/design-system-svelte`: patch entry, **version deliberately not bumped here** — hotfix #441 owns `0.73.0` → `0.73.1`, so this lands at the next patch above it (`0.73.2`, tag `svelte-v0.73.2`). Two packaging defects reported by a consumer (plume-sillage) against the published `0.73.0`:
  - **The shipped `.svelte` files were TypeScript.** `svelte-package` copies the preprocessed script block into `dist/*.svelte`, and `vitePreprocess()` leaves the annotations untouched unless `script: true` is passed, so all 249 published components declared `<script lang="ts">`. An esbuild-based consumer failed on the first one (`Expected ")" but found "?"` at `Accordion.svelte:44`, `function toggle(id: string, disabled?: boolean)`). `packages/components-svelte/svelte.config.js` now strips the TypeScript at packaging time — the script is transpiled and loses its `lang="ts"` attribute, `{#snippet name(param: Type)}` signatures are rewritten to their JavaScript form — while `svelte-package` keeps emitting `dist/<Component>.svelte.d.ts` from the TypeScript sources. The shared config keeps the TypeScript for `svelte-check`, which needs it; the packaging transforms run under `SENTROPIC_SVELTE_PACKAGE=1`, set by the package's `build` script. Seventeen components carried TypeScript *in template expressions* (`as` casts, non-null assertions, typed snippet parameters), which only parsed because `lang="ts"` was still declared: the typed snippet signatures are rewritten at packaging time, and the casts and assertions of fourteen of them moved into typed script helpers (`AppChrome`, `ArcDiagramChart`, `ChatThread`, `ChordDiagram`, `CommentLayer`, `CommentThread`, `DataTable`, `DependencyWheelChart`, `ListReportPage`, `MasterDetail`, `Menu`, `OverflowMenu`, `ScopePanel`, `SurveyForm`). Rendering is unchanged.
  - **Per-component deep imports were refused.** The exports map had no entry for `@sentropic/design-system-svelte/Button.svelte` (`Missing "./dist/Button.svelte" specifier`). It gains `"./*.svelte": { "types": "./dist/*.svelte.d.ts", "svelte": "./dist/*.svelte", "default": "./dist/*.svelte" }`, documented in the package README; every pre-existing entry is kept. The pattern also reaches nested entries (`presence-badge/LockPresenceBadge.svelte`).
  - New gates in `packages/components-svelte/tests/packaging/` (package script `test:dist`, run by `verify.yml` and `svelte-publish.yml` after the build). `dist-consumable.test.mjs` resolves the component deep import through the exports map under the `svelte` condition, checks the map still answers every earlier entry, compiles each of the 259 `dist/*.svelte` with `svelte/compiler` and no preprocessing — the layer an esbuild consumer hands the file to — bundles the deep import and the barrel with esbuild (esbuild never asks for the `svelte` condition, so that path is `default`), resolves the same deep import from a child process started without `--conditions=svelte`, and type-checks `consumer/consumer.ts` with `tsc -p` so the props and a generic declaration (`DataTableColumn<R>`) are inferred through the deep import. `snippet-transform.test.mjs` covers the signature rewrite, and `portable-build.test.mjs` the build launcher.
  - Review fixes on the same change: `{#snippet …}` signatures are located with Svelte's parser and rewritten from the TypeScript AST (`packaging/strip-snippet-types.js`) instead of by counting parentheses in the raw text, so a signature inside an HTML comment or a JavaScript string is left alone; the `build` script is a Node launcher (`scripts/package-dist.mjs`) that sets `SENTROPIC_SVELTE_PACKAGE=1` in the child environment, because the inline `VAR=1 command` prefix does not run under `cmd.exe`; and `Menu`'s `childList()` accepts a missing item again, so shrinking `items` under an open second-level submenu closes the panel instead of throwing.
  - **`Icon` broke the dev server of a Vite 6 consumer.** Reported by the same consumer (plume-sillage, T10a) against `0.73.0`: in `vite dev`, mounting `ObjectPage` → `Button` → `Icon` failed on `Icon.svelte`'s style sub-request (the virtual `?svelte&type=style&lang.css` module) and the page never mounted. Cause: Vite ≥ 6 stamps a `?v=<hash>` query on the modules it loads from `node_modules` — `@sveltejs/vite-plugin-svelte` registers `.svelte` in `optimizeDeps.extensions`, so every `dist/*.svelte` gets one — and plugin **6.x**'s `load-compiled-css` looks the compiled CSS up under the query-less filename, misses, and returns nothing; `vite:css` then reads the raw `.svelte` file and pipes it to PostCSS as a stylesheet. `Icon`'s `<style>` held `:global(...)` token rules only, and that raw Svelte text made PostCSS throw (`Unknown word`), a hard 500 on the style module. Every other component took the same path but silently lost its compiled CSS in dev. Plugin 7.x resolves the versioned id too, and the same layout mounts. Fixed in the package where it can be: `Icon`'s rules left the `<style>` block for `packages/components-svelte/src/lib/icon.css`, shipped as `dist/icon.css` and imported by the component, because nothing in that block needed Svelte's scoping — a stylesheet is read from disk and immune to the lookup miss. Scoped component CSS cannot be extracted that way (the scoping is the compiler's), so the rest of the catalog keeps its `<style>` block: **the dev-server requirement is `@sveltejs/vite-plugin-svelte` ≥ 7**, now stated in the package README.
  - New witness `packages/components-svelte/tests/packaging/dev-mount.mjs` (package script `test:dev-mount`): it stages the built `dist/` as a real `node_modules/@sentropic/design-system-svelte` beside the workspace's own dependencies, starts a real Vite dev server from the farm, and drives Chromium over CDP (`ST_CDP_ENDPOINT`, default `http://127.0.0.1:9333`) to mount `ObjectPage` with a `Button` holding an `Icon`. It asserts the page rendered, the `2.25px` default and `1.5px` explicit icon strokes, exactly one dev module for `icon.css`, the token rule carried by a sheet whose id ends in `/icon.css`, a theme variable following through at `3px`, and zero console, page, request and Vite-logger errors. Against the pre-fix `dist/Icon.svelte` it fails exactly the two pins that depend on the stylesheet.
  - `DataTable`: the second file the same consumer build failed on — `function alignClass(align?: "start" | "center" | "end")` at `208:27` of the published file — is already clean in this branch's output (`function alignClass(align)`, no annotation left anywhere in `dist/DataTable.svelte`), since the script transpile above covers it. The esbuild gate now bundles `DataTable.svelte` through its deep import in the same run as `Button`, so a regression there fails `test:dist` instead of a consumer.
  - **The package no longer puts `@lucide/svelte` in a consumer's build.** Fourth report from the same consumer (T10f): `Accordion` failed to mount with `Unexpected token '?'`, logged while loading its `@lucide/svelte` icon graph. Audited rather than assumed: `@lucide/svelte` 0.562.0 does ship 1667 `.svelte` files and all of them declare `<script lang="ts">`, but their script bodies are JavaScript (JSDoc only) — every one compiles and parses as JavaScript with `svelte/compiler` alone, under the consumer's svelte 5.53.2 as under this repo's 5.55.7 — so the dependency is not what threw. The published `dist/Accordion.svelte` is: the consumer's `vite-plugin-svelte` 6.1.0 pipeline served the file uncompiled, and line 50 (`function toggle(id, disabled?)`) is the fourth report of the same class as the three above, which the strip of r1–r3 fixes. The DS still renders its own glyphs, because a package should not hand a consumer another package's `.svelte` sources, and no `lang="ts"` file — not even an attribute over a JavaScript body, which a loader without a configured preprocessor or a consumer `svelte-check` walking `node_modules` trips on — belongs in that graph. `scripts/generate-lucide-icons.mjs` resolves the 112 lucide names our sources use (107 distinct drawings), copies each `[tag, attributes]` node out of lucide 0.562.0 into `src/lib/lucide/<name>.svelte` and writes a barrel keeping the lucide component names, so the 44 importing files changed by one specifier (`"@lucide/svelte"` → `"./lucide/index.js"`). `src/lib/lucide/Glyph.svelte` reproduces lucide's DOM exactly — same 24×24 attributes, same `lucide-icon lucide lucide-<name>` class, same `size` / `strokeWidth` / `absoluteStrokeWidth` / `color` props — so the rendering and any theme CSS keyed on those class names are unchanged: a 1440px capture of `Accordion` through a Vite 6 consumer (element PNG, DOM, every computed style and rect) is byte-identical to the published `0.73.0` render, and an SSR parity harness over all 112 names × 3 prop sets reports 0 differences against the real lucide components. `@lucide/svelte` moves to `devDependencies` (the tests still prove the `glyph` prop accepts a third-party lucide component), which also drops it from the transitive runtime closure of `dataviz-svelte` and `elements`: `LICENSE.THIRD-PARTY.md` is regenerated for the three packages, the glyph `d` data now being measured as copied third-party code (244 distinct paths, 288 occurrences, 103 source files).
  - The gates follow. `dist-consumable.test.mjs` deep-imports `Accordion.svelte`, asserts the bundle's inputs include `lucide/chevron-down.svelte` and none from `@lucide/svelte`, and adds "the shipped package imports no third-party `.svelte` source" (every quoted specifier in `dist/`, plus `@lucide/svelte` out of `manifest.dependencies`). `dev-mount.mjs` mounts `Accordion` (3 items, one open) with its chevrons, `DataTable`, and `ObjectPage` → `Button` → `Icon`, through both esbuild and a Vite 6 dev server: it pins the chevron's `lucide-icon lucide lucide-chevron-down` class, its `m6 9 6 6 6-6` path, its 18px box and 2.25px stroke, and asserts no module from `@lucide/svelte` is fetched. The unit suite pins the catalogue's glyph identities against the shipped barrel instead of against lucide.
- No consumer pin moves: `apps/docs`, `packages/artifact-shell` and `packages/elements` keep their exact `0.73.0` pins and follow with the next bump.

## Unreleased — Tenant theme value validator (Themes 0.23.0)

- `@sentropic/design-system-themes` (`0.22.0` → `0.23.0`): tenant themes arrive as JSON from apps, so token values are now validated as untrusted input before they reach the `{@html <style>…</style>}` injection in `ThemeProvider`:
  - New `validateTenantTheme(input)` (`{ ok: true, theme } | { ok: false, errors: [{ path, reason }] }`), `normalizeTenantTheme(input)` and `assertTenantThemeValues(input)`, with a closed per-kind grammar (hex/rgb/hsl/transparent/currentColor colours; px/rem/em/%/ch or bare lengths; font stacks; weights incl. variable 650; line heights; letter spacing; single and layered shadows; durations; cubic-bezier/easing keywords; z-index integers; opacity; field/focus/tabs/cursor/transition/transform enums; SVG path/viewBox/dasharray geometry; trusted-template select chevrons only). Every rejection names the token path.
  - Hardened after the r3 review: colour tokens (`color`, `*Color`, `*Colour`, `*Background`) are classified explicitly and never reach the font-stack grammar; every string rejects `\n`, `\r`, `\f` and every other C0/DEL control character (quoted font families included); numeric leaves are validated per kind (opacity 0..1, font weight an integer in 1..1000, sizes non-negative and finite, z-index integral); strings are capped at 512 characters and a theme at 4096 token values; unknown top-level properties are rejected, matching the JSON Schema's `additionalProperties: false`.
  - `selectChevron` is no longer a data-URI envelope: the value must rebuild byte for byte from one of six trusted templates (`buildChevron(colour, { template, position })`, colour validated as hex, position as a length then `center`), so no caller-controlled byte reaches the SVG. The backslash-before-quote exception is gone — `normalizeChevronValue` repairs that single legacy occurrence once and `validateTenantTheme` returns the normalised theme, so compiled CSS is well-formed and the chevron loads.
  - Hardened after the r4 review: numeric leaves are fail-closed through an exhaustive per-kind table (`NUMERIC_KINDS`), so a kind must opt in before it accepts a number (`color: 123`, `selectChevron: 42` and `fontFamily: 123` are rejected) and an accepted number must serialise to a form its kind's grammar matches; one traversal state is shared by the light and dark trees and bounds the whole theme at 4096 leaves and 8192 visited entries (object nodes included), stopping at once when either budget is exceeded, so 3,000 light plus 3,000 dark leaves and a tree of 10,000 empty objects are both rejected without unbounded work; diagnostics are capped (50 rejections, 8 named unknown properties plus one summary); and `assertTenantThemeValues` is now strict — it asserts the input is already canonical and rejects the legacy malformed chevron, while `validateTenantTheme` and `normalizeTenantTheme` keep the repair and return the normalised theme.
  - Legitimate extensions beyond the brief's list, each observed in shipped themes and covered by tests: `oklch()`, `color-mix()`, `linear-gradient()`, camelCase `var(--st-*)` references, `inherit` sizes, unitless SVG counts/widths, `outline-color` shorthands, text-enum `var()` aliases, `transition: all` + `border`/`background`/`opacity`/`outline-offset`, `indicatorMode: background`, negative lengths, multi-value box lengths, `ch` units.
  - New structural JSON Schema `schema/tenant-theme.schema.json`, exported as `./schema/tenant-theme.schema.json`.
  - `compileTheme`, `compileThemeStyleTag` and `compileThemeWithModes` validate values, validate the options through `validateCompileOptions`, and refuse any output containing `</style` (case-insensitive) as defence in depth. The selector is a fail-closed allowlist grammar (`:root`, a single class, a single `[attr="value"]`, a single `:not(…)` built from those two forms, and their simple combinations, plus comma-separated lists of those) instead of a three-character denylist, so `:root;`, `@media screen`, `/*x*/`, `\3a root` and `a{}` are all rejected. The `:not(…)` production exists because the docs mode CSS needs `:root:not([data-color-mode="light"])` (auto dark that an explicit light choice still beats) and `.app-shell-preview:not([data-color-mode="light"])`; it is non-recursive and takes class/attribute simples only, so `:root:not(:not(.a))`, `:root:not(.a, .b)`, `:root:not(.a > .b)`, `:root:not(.a){}` and `:root:not([data-x=1])` stay rejected. Docs mode CSS is covered by `apps/docs/src/lib/compile-modes.test.ts`, which fails if the grammar stops admitting those selectors (the layout would throw and no Angular island would mount).
  - All five `ThemeProvider`s (Svelte, Vue, React, Preact, Angular) validate the compile options before rendering and follow the documented graceful rejection: no style element, no throw, and any style they installed earlier is removed.
  - Tests: one per injection vector (`}`, `;`, `<`, `</style`, `url(`, `expression(`, `@import`, comments, newline and the other control characters, plus `javascript:`, `!important`), the rejected selector grammar, arbitrary SVG data URIs, the fail-closed numeric kinds (`color: 123`, `selectChevron: 42`, `fontFamily: 123`), colour classification, the bounded limits (3,000 light plus 3,000 dark leaves, 10,000 empty objects, the diagnostic caps), strict assertion versus normalisation semantics, structure/error-path cases, a sweep running every `packages/theme-*` through the validator (all valid) and the compiler (no `</style` in output), and host rejection cases in all five frameworks. No publication.
## Unreleased — Preact 0.1.0, first public release (ListReportPage, ObjectPage)

- `@sentropic/design-system-preact` `0.1.0`, first publication of the package (tag `preact-v0.1.0`, workflow `preact-publish.yml`):
  - `ListReportPage` ported from `packages/components-svelte/src/lib/ListReportPage.svelte` — the parity baseline — with `ListReportPageProps`, its sub-types (`ListReportPageColumn`, `ListReportPageRow`, `ListReportPageFilter`, `ListReportPageAction`) and `ListReportPageNavItem`; app title, filter bar, search, paginated `DataTable` and `SideNav`, same DOM structure, class names and aria attributes. `rowActions` is declared and inert, as in the Svelte, Vue and React ports.
  - `ObjectPage` ported from `ObjectPage.svelte`, with `ObjectPageProps` and its sub-types (`ObjectPageBreadcrumbItem`, `ObjectPageKpi`, `ObjectPageField`, `ObjectPageColumn`, `ObjectPageRow`, `ObjectPageEntityStatus`, `ObjectPageEntityStatusTone`): `Breadcrumb`, entity header with a status `Badge`, KPI strip, field sections, related rows. `onprimaryaction`/`onsecondaryaction` are wired; `ObjectPageKpi` carries `unit` (the Svelte spelling, not the React `delta`).
  - Both screens follow the package's signals-at-the-edge convention: `MaybeSignal<T>` on the collections and on `className`, read once with `useValue`/`unwrap`, so a consumer can drive them from a signal without changing the props.
  - `ThemeProvider`/`TenantTheme` parity with `@sentropic/design-system-react` confirmed and pinned by new tests: the same `TenantTheme` input, the same default `sentTechTheme`, the same `compileTheme(theme, { selector, namespace })` call and DOM output. No functional gap was found; the three new tests (custom tenant theme, default and overridden namespace, theme swap) make the contract fail loudly if it drifts.
  - Cross-port safety of `ThemeProvider`, both directions: the sheet is tagged with this port's own ownership attribute, `data-st-theme-preact="<id>"` — never `data-st-theme-provider`, which `-react`, `-vue` and `-angular` write *and adopt by*. A sheet carrying `data-st-theme-provider` with no `data-st-theme-namespace` attribute is the other ports' and is left byte-for-byte untouched (this provider inserts a sheet of its own beside it instead of rewriting a document it does not own); symmetrically, no other port's selector matches this one's sheet, so a port mounting after a Preact island can neither adopt nor overwrite it, and unmounting this provider can no longer remove a sheet another page still relies on. Pinned by mixed-port regression tests: the computed style of a foreign wrapper before mounting, during coexistence and after unmounting, plus both mounting orders × both unmounting orders on the Preact leg and on the React leg (`react/cross-port-theme.react.test.tsx`, run against the React build of this provider and the hand-written React provider).
  - `scripts/package-guard.mjs` validates dependency specs against an explicit registry allowlist (a semver version or range, a dist-tag, or an `npm:` alias to a registry package) instead of a denylist of schemes, so `foo/bar/baz` (a local directory) and `-owner/repo` (a Git dependency) are refused by construction, `devDependencies` included; the exact or `^`/`~` semver rule stays for the fields that reach a consumer. The local shapes npm classifies *before* it parses a version or a tag are refused ahead of that allowlist — an archive name (`archive.tgz`, `archive.tar.gz`, `archive.tar`, `archive.tar-gz` — the hyphenated spelling `npm-package-arg` 12 still reads as a local tarball — and `1.2.3+foo.tgz`, whose build metadata the semver grammar accepts) and any spec carrying a path separator or a colon, on the alias target too. Regression cases for all three filed counterexamples, plus the two r6 archive suffixes.
  - Tests: new `ListReportPage.test.tsx` (10 cases) and `ObjectPage.test.tsx` (8 cases) in the Preact leg, `ThemeProvider.test.tsx` extended to 9; the coverage manifest gains both rows (lot P8 in the note, attributed to the `other` category under lot `P4c` because `components-react` carries their declarations in `catalog.tsx` without publishing them, so they carry no React parity line).
  - Publishability: `private` removed, version `0.1.0`, `publishConfig.access: public`, `files` limited to `dist` (minus the build stamp), `LICENSE` and `LICENSE.THIRD-PARTY.md`, peers `preact` and `@preact/signals`. `scripts/package-guard.mjs` now guards those invariants instead of the scaffold's privacy, and the repository licensing gate covers the package (26 publishable packages, notices up to date).
  - Release wiring: `.github/workflows/preact-publish.yml` (verify, tag ancestry and version guard, Trusted Publishing with the declared first-publish `NPM_TOKEN` bootstrap, post-publish propagation check), `pack:smoke` coverage and shard selection in `scripts/{smoke-pack,ci-affected-workspaces}.mjs`, bootstrap declared in `scripts/verify-workflow-invariants.test.mjs`, and the package listed in `docs/release.md`.
- `@sentropic/dataviz-preact` (private, unpublished) moves its exact `@sentropic/design-system-preact` pin from `0.0.0-p0.0` to `0.1.0`; `package-lock.json` follows. No published package changes version, and no published tag is republished.

## Unreleased — Focus-bridge occurrenceRef re-export (Diagram Canvas 0.32.0)

- `@sentropic/diagram-canvas` `0.32.0` (next minor above `0.31.0`, no version is reused): `occurrenceRef` joins the `focus-bridge` re-exports from `@sentropic/diagram-core`, so the published `./focus-bridge` entry carries every symbol `@sentropic/design-system-svelte` re-exports from it. The exact pins move with the canvas: `apps/docs`, `components-svelte`, `components-vue`, `diagram-codecs` and `elements` pin canvas `0.32.0`, and `package-lock.json` follows. No consumer version changes in this entry: Elements `0.22.0` is already published pinning canvas `0.31.0` and is not republished, so its `0.32.0` workspace pin ships only with the next Elements bump. Publish order: `diagram-canvas-v0.32.0` first, then each pinning consumer at its next version tag.

## Unreleased — review-core 0.3.0 (agent-side reader-document challenge)

- `@sentropic/design-system-review-core` (`0.2.2` → `0.3.0`), agent side of `DS-REVIEW-CORE-0.3.0-SPEC.md`; no consumer pin moves (`svelte`/`elements` stay on `0.2.1`):
  - Evaluation-time capture: the agent reads the reader-document token once, in memory, from the `<meta name="sentropic-reader-document">` element immediately preceding its own script (`document.currentScript.previousElementSibling`, closed `v1.` + 43 base64url characters). Anything else — no script, no sibling, wrong element or name, a `v2.` value — captures nothing and degrades to token-less; the document is never searched by name and the token is never re-read.
  - New inbound `{ protocol: "stp.review/1", kind: "challenge", challenge: "<opaque>" }`, honoured in every non-disposed phase after the existing source/HTTPS/origin checks. The agent stores the value, treats it as an opaque string (non-empty, ≤ 128 characters, no alphabet check), echoes it byte-equal on one challenge-elicited READY and stamps it on every later frame-to-shell message; a rotated value supersedes the previous one atomically and a failing challenge changes no state.
  - Field placement: the pre-challenge READY keeps the exact 0.2.2 schema; `docToken` appears on the challenge-elicited READY only and nowhere else; the restoration announcement carries neither field; no pathname, origin, release or URL-bearing field is ever emitted. `targetOrigin` stays the bound shell origin.
  - `pageshow` with `persisted === true` discards the challenge, emits exactly one unbound restoration READY and silences every anchored message (geometry, picks, disarms) until the next CHALLENGE rebinds the same captured token; a non-persisted `pageshow` is inert, and fragments/`pushState`/`replaceState` have no effect.
  - A realm-global, non-security guard (`Symbol.for`) stops a second inlined copy of the agent from starting twice; the message and `pageshow` listener swap now happens at evaluation, so no window event is lost while the DOM init waits for `DOMContentLoaded`.
  - Public surface unchanged from `0.2.2`, as the spec adds no export, option or file: the library entry exports the same names, `startReviewAgent` takes `pickTimeoutMs` only and returns `{ dispose }`, and `FrameAgentOptions` is `now` / `pickTimeoutMs`. The reader token stays in the agent entry's module scope and is attached there to the challenge-elicited READY; no option, handle field or `FrameAgent` member carries it, and the entry-only helpers are stripped from the shipped declarations (`stripInternal`).
  - Tests: new `agent-challenge` suite (capture matrix on real jsdom adjacency, challenge store/echo/replacement, wrong-origin and malformed CHALLENGE, field placement and forbidden fields, restoration sequence, no network/storage/console use) plus the extended `agent-defer` (realm guard, evaluation-time listeners, reader-token placement on the shipped entry path), the new `public-surface` pin (exact exported names, handle keys and options, on sources and built declarations) and `agent-asset` (ASCII-case-insensitive `</script`, `<script`, `<!--`, pure-ASCII bytes with no NUL).

## Unreleased — Narrow two-up equal widths in canvas (Diagram Canvas 0.31.0)

- `@sentropic/diagram-canvas` `0.31.0` (carries the `measured.ts` fix to the published Elements `0.22.0`):
  - `narrowCards` no longer requires the absence of composition hints, so narrow zones/subgraphs keep two-up sibling cards at equal widths and stay inside the zone frame at the `0.30` readability threshold instead of forcing one-per-row.
  - Top-bottom flowcharts (`TB`) stack one card per row on the measured path so triage sits below intake; left-to-right (`LR`) keeps the two-up `narrowCardRows`. Wide (`1440`) layouts are unchanged.
- Pins move with the canvas: `apps/docs`, `components-svelte`, `components-vue`, `diagram-codecs` and `elements` pin canvas `0.31.0`. Elements stays `0.22.0`; `package-lock.json` follows.

## Unreleased — Narrow two-up in zones and nested subgraphs (Elements 0.22.0)

- `@sentropic/design-system-elements` `0.22.0`:
  - `narrowZoneStacks` keeps two sibling cards per row inside zones/subgraphs when two cards fit inside the zone frame at the `0.30` readability threshold, falling back to a single column otherwise (`diag-narrow-five-zones-no-stacks-dossier.json` unchanged and valid) and skipping containers with authored `stacks` or `grids`.
  - Nested containers/subgraphs keep inner frames inside their parent frames at narrow width (`390` px), with `diagramGeometryDiagnostics` checking `zone-outside-zone` and `parseFlowchart` lowering untyped `subgraph` flowcharts to nested `generic@1` containers.
  - `drawDossierDiagram` preserves `completeText: true` for `narrowCards: true` cards so wrapping cards are not falsely refused as `card-overflow`.

## Unreleased — review-core 0.2.2 (deferred agent self-start)

- `@sentropic/design-system-review-core` (`0.2.1` → `0.2.2`):
  - The browser agent no longer starts immediately when the bundle is inlined in `<head>`: while `document.readyState` is `"loading"`, the single start defers to `DOMContentLoaded` (`{ once: true }`), so the review root exists by then; once the document is `"interactive"` or `"complete"` it starts immediately. A start-once flag keeps a duplicate event from starting the agent twice.
  - The `dist/agent.js` bundle bytes carry no `<script`, `</script` or `<!--` sequence, so inlining them in a `<head>` script block cannot break the tag.
  - Tests: new `agent-defer` suite (loading defers to `DOMContentLoaded` then starts exactly once; interactive/complete start immediately, once) plus the `agent-asset` inline-safe-bytes assertion on the built bundle.
- Tag `review-core-v0.2.2` on the merged default-branch commit (publish before the next `svelte`/`elements` bumps, which move their exact core pins onto `0.2.2`).

## Unreleased — Icon-first buttons, FileUploader trigger parity, and UI action icons (Svelte 0.73.0, Vue 0.67.0-next.0, React 0.41.0, Angular 0.41.0)

- `@sentropic/design-system-svelte` (`0.72.0` → `0.73.0`), `@sentropic/design-system-vue` (`0.66.0-next.0` → `0.67.0-next.0`), `@sentropic/design-system-react` (`0.40.0` → `0.41.0`), and `@sentropic/design-system-angular` (`0.40.0` → `0.41.0`):
  - **Interaction principle & docs**: codify the icon-first rule in `docs/principles/interaction.md` (reconciled with line 6: secondary and repeated actions use `LabelledIconButton` with icon + tooltip + accessible name; visible text labels stay reserved for the single primary action of a surface and state labels) and document it on `IconButton`/`LabelledIconButton`.
  - **`FileUploader` trigger**: render through `Button` (`variant="secondary"`, default `size="md"`, optional `size?: "sm" | "md" | "lg"`) and remove `.st-fileUploader__trigger` density/typography CSS overrides so height, padding, and font size match `Button` at every size.
  - **`IconButton` touch target**: guarantee a ≥ 44 × 44 px (`2.75rem`) hit area via `::before` across all sizes (`sm`, `md`, `lg`) while preserving visual box sizes.
  - **`Icon` UI action set**: add `upload`, `copy`, `link`, `trash`, `more-horizontal`, `history`, `rotate-ccw`, `user-plus`, and `list-checks` using the existing Lucide source (`@lucide/svelte`, `lucide-react`, `lucide-preact`, and inline Lucide node data in Vue and Angular, with `<svg:rect>` support in Angular `Icon` for `copy`).
  - **Svelte README**: remove the unexported `@sentropic/design-system-svelte/styles.css` import from `packages/components-svelte/README.md` (and `apps/docs` getting-started) and document the real exports (`package.json`) plus `ThemeProvider` CSS scoping.

## Unreleased — Kernel K1–K3 for BPMN coverage (Diagram Core 0.20.0)

- `@sentropic/diagram-core` (`0.19.0` → `0.20.0`, lot `CE-48`): complete kernel mechanisms K1–K3 (`SPEC_EVOL_GD_BPMN_MODDLE_COVERAGE.md:283-338`) — K1 `<profileId>#<typeId>` `TypeRef` supertypes, `supplants` (`replaces`/`redefines`), depth-first left-to-right folding, and `StructSchema.targetTypes` subsumption; K2 typed `reference.targetTypes` with optional `allowExternal`; K3 XML `NCName` `LOCAL_ID` (retaining legacy leading digits from `origin/main` while enforcing strict `NCName` in `isExportableLocalId`), non-exported `~<base32>` synthesized keys (`isSynthesizedLocalId`), `global-id-space` `xsd:ID` uniqueness (`validateGlobalIdSpace`), and `external-reference` scalar + `external-import-namespace` (`external-reference-import-missing`) import validation. `diagram-canvas` and `apps/docs` pin `@sentropic/diagram-core@0.20.0`.

## Unreleased — Namespace-aware Office SVG import security guard (Diagram Codecs 0.10.0)

- `@sentropic/diagram-codecs` (`0.9.0` → `0.10.0`, lot `CE-22`): add `assertOfficeSvgImportable`, `parsePresentationXml`, `presentationElements`, `classifyImportFormat`, `refuseImport`, `OfficeImportRefusal`, `isEngramMetadata`, and `IMPORT_XML_LIMITS` in `svg-import-security.ts` with a single-pass linear XML tokenizer, lexical `xmlns`/`xmlns:*` `(namespaceURI, localName)` resolution, closed presentation namespace allowlist, `O(N)` XML bounds, refusal of `<!ENTITY>`/external or internal-subset DOCTYPE/unclosed constructs, blocked executable elements/attributes, CSS escape/comment decoding + external URI/`<style>` checks, duplicate `id`/`xml:id`/`data-engram-id` refusal, `.emf`/`.wmf` export-only refusal (`emf-is-export-only`), and `<metadata>` JSON validation. `fromOfficeSvg`, `readOfficeElements`, and `readOfficeManifest` validate and traverse the resolved tree directly; the unguarded legacy `parseSvgXml` export is deprecated and removed from the public API.
- `@sentropic/diagram-codecs` (`0.10.0`, follow-up): iterate `<metadata>` JSON arrays in `manifestIsUnsafe` with an explicit loop and declared entry caps (`import-metadata-invalid`) instead of spreading onto the call stack, and look up `ENTITIES` with `Object.hasOwn` on a null-prototype object so `Object.prototype` names (`&__proto__;`, `&constructor;`, `&toString;`, `&valueOf;`) refuse as `import-xml-syntax`.

## Unreleased — Focus proposed status (Diagram Canvas 0.30.0, Elements 0.21.0)

- `diagram-presentation@2` accepts `status: "existing" | "proposed"` on an entity entry; any other value is refused instead of ignored. A proposed entity reaches the renderer as the neutral `proposed` flag, which dashes the card border and the zone frame and adds the localised `Proposé` / `Proposed` mark to the legend, so a dossier says what exists and what is proposed. `existing`, or an absent status, stays solid.
- `@sentropic/diagram-canvas` `0.30.0` reads both spellings: `collectLegendEntityMarks` now recognises `proposed: true` beside the authored `status`, and `resolveScenePresentation` projects `status: "proposed"` onto that flag. Focus layouts rebuild each entity entry through an allow-list, so the flag is what survives to the renderer.
- The Focus Mermaid flowchart parser accepts the dotted links `a -.->|label| b`, `a -.- b` and `a -. label .-> b`, and refuses a solid `-->` that drops its `|label|`. A dotted link lowers to the dashed `exception` transition kind the `process@1` profile already paints, never to a document-level presentation block the process document does not validate.
- Tests: the `diagram-presentation@2` status validator, the rendered card and zone dash plus the legend mark on the proposed entity only, and the three dotted flow spellings.

## Unreleased — Sequence diagrams and lifecycle state machines (Diagram Core 0.19.0, Diagram Canvas 0.29.0, Svelte 0.72.0, Vue 0.66.0-next.0, Elements 0.20.0, Diagram Codecs 0.9.0, Dataviz Svelte 0.8.0, Dataviz Vue 0.11.0-next.0)

Both families land in the same release lot: Diagram Core `0.19.0` carries the
`sequence@1` and `state@1` profiles, Diagram Canvas `0.29.0` dispatches both
layouts and both renderers, and the hosts, Elements, codecs and Dataviz rows
move once for the two of them.

### Sequence diagrams

- `@sentropic/diagram-core` `0.19.0`: add the `sequence@1` profile — `participant` (`name`, `kind`, `order`, `subtitle`), `fragment` (`kind: alt | loop | opt | par`, `label`, `branchLabel`) and the `message` relation (`from`/`to` participants, `label`, `kind: sync | async | return | self`, authored `step`, optional `activate` and `fragment` reference). Additive: `generic@1`, the frozen `@1`/`@2` profiles and every r7 suite keep their bytes.
- `@sentropic/diagram-canvas` `0.29.0`: add `layoutSequence`/`sequenceGeometry` (horizontal lifeline columns from participant headers, monotonic message rows from the authored `step`, activation bars, `alt`/`loop` frames, zero crossings by construction) and `renderSequenceSvg`/`renderSequenceTable` (zero-DOM, strict-CSP and `file://` safe). Dispatch `sequence@1` in `layoutMeasured`, `layoutScene` and `renderSceneSvg`, and add the type to `shippedSceneRegistry`. Pins `@sentropic/diagram-core@0.19.0`.
- No token group: the drawing paints through the semantic roles (`text-primary`, `surface-subtle`, `border-strong`, `border-subtle`), so `tokens`, `themes` and the theme CSS bundles are unchanged. Font sizes and stroke width are literals, because the layout sizes its boxes from them.
- `@sentropic/design-system-elements` `0.20.0`: accept `sequence@1` in Focus dossiers (no extension, no ports) and skip the card-overflow sweep for the self-contained matrix. Pins `@sentropic/diagram-canvas@0.29.0` and `@sentropic/design-system-svelte@0.72.0`.
- `@sentropic/design-system-svelte` `0.72.0` and `@sentropic/design-system-vue` `0.66.0-next.0`: `DiagramSceneFigure` paints the sequence matrix in place of the card plane and keeps the chronological table as fallback. Pin canvas `0.29.0`; Vue pins Elements `0.20.0` as its exact optional peer.
- `@sentropic/dataviz-svelte` `0.8.0` and `@sentropic/dataviz-vue` `0.11.0-next.0`: republish with the exact Svelte `0.72.0` / Vue `0.66.0-next.0` pins. `diagram-codecs` `0.9.0`, `artifact-shell` and the Docs app move their pins only.
- Measured geometry: columns come from the rank after sorting (participants sharing an `order` no longer collide), text is measured at its painted size, headers and rows grow with their wrapped lines, and a self-call label on the last lifeline widens the viewBox. Async calls paint solid with an open chevron; only returns are dashed. Frames bound exactly the rows that name them, with a reserved header band that grows with a wrapped tag; a self-call label wraps before the next lifeline.
- Hosts: the sequence layer is sized from the geometry, the camera frames the whole drawing at reading size, and the figure takes the drawing's height. A Chrome witness in the `diagram first paint` job checks both hosts at 1440 px and 390 px.
- Documented with a neutral worked example: [Sequence diagrams](docs/diagram-library/SEQUENCE.md), and the Docs site now has a [sequence family page](apps/docs/src/routes/components/diagram-sequence) beside the architecture family page.

### Lifecycle / state machines

- `@sentropic/diagram-core` `0.19.0` adds the `state@1` profile: a `state` entity with `kind` `initial | normal | final | composite`, a `transition` relation carrying `event`, `guard`, `action` and `kind` (`normal | retry | error`), and a `substate` tree for composite regions. `formatStateTransitionLabel` renders the canonical `event [guard] / action` label. The notation block is embedded and the `diagram-notation@1` contract is unchanged, so the frozen `v1` and `r7` suites keep their bytes.
- `@sentropic/diagram-canvas` `0.29.0` adds `layoutLifecycle` and the `state` node kind. Placement ranks the forward path from the `initial` state, breaks retry cycles into a labelled corridor above the flow, draws self-transitions as arcs on the free side, turns a fork elbow inside the free gap between the two ranks so a wider sibling cannot be crossed, stacks transition labels per gap so a forward label and its retry never overlap, and applies the process `P-R1` rule: keep left-to-right while the machine fits the target column, otherwise stack top-to-bottom.
- Add the three lifecycle primitives to `./diagram-render`: a 16 px solid disc for `initial`, a 20 px bullseye for `final`, a pill for `normal` and a titled dashed frame for `composite`, plus `renderStateTable`, an accessible From / Event-Guard / Action / To fallback. Every paint is a semantic token with a light fallback, so light and dark approved references guard the geometry.
- Route every transition through free space only: the gap between two ranks, the corridor above the states, or the lane below the ranks it passes. A self-transition reserves its arc and label below its state, a rank skip leaves and returns through the gaps beside its ends, and a retry reaches a state sideways when a sibling sits above it, so no segment enters a state box in a rank that holds several states. A retry no longer takes part in the cycle search, so the forward path it returns to stays forward.
- A composite state is a titled frame whose `substate` children are laid out inside it, as a nested machine below the header band and inside the frame padding; the frame grows to hold them, so a composite is never an empty box with its children floating beside it.
- `DiagramSceneFigure` accepts `state@1` in the Svelte and Vue hosts, and a Focus dossier renders the family through `diagramType`. `@sentropic/design-system-svelte` moves to `0.72.0` above `origin/main` `0.71.0`. Elements `0.20.0` pins the new canvas and Svelte host, `@sentropic/design-system-vue` `0.66.0-next.0` raises its exact Elements peer, `diagram-codecs` `0.9.0` follows Canvas `0.29.0`, `dataviz-svelte` `0.8.0` follows Svelte `0.72.0`, and `dataviz-vue` `0.11.0-next.0` follows Vue `0.66.0-next.0`.
- Tests: profile and notation, geometry (pseudostate sizes, ranks, corridor clearance, self-loop arcs, label stacking), the `P-R1` orientation switch at 640 px and 390 px, the approved light and dark references, live-host coverage in Svelte and Vue, a seeded routing invariant (no segment enters a non-endpoint state box across generated multi-state ranks with loops, skips and retries), composite containment, and a docs example on neutral data.

## Unreleased — Citation validator contract types and guard (Citation Core 0.2.0)

- `@sentropic/design-system-citation-core` (`0.1.0` → `0.2.0`) completes lot 03b of the cited-viewer contract (§2.6): exports `CitationPolicyInfo`, `VerdictAction`, `ValueRef`, `StreamRef`, `ValidatorField`, `ValidatorGroup`, `ValidatorEntity`, `QueueItem`, `VerdictIntent`, `VerdictResult`, and `ValidatorHost` (types only), plus `guardValidatorEntity(input)` to validate untrusted `ValidatorEntity` bundles without throwing (field `value` string-or-null, closed three-key `stream`, 64-lowercase-hex `ValueRef.digest` when present, action and status enums).


## Unreleased — On-link labels (Diagram Canvas 0.28.0)

- `@sentropic/diagram-canvas` (`0.27.0` → `0.28.0`) centres `r7` link labels on their own connector at every width, including phone figures. Dense parallel routes spread into one lane per label and the figure grows taller when that is needed; a label never sits beside its path behind a leader line (`REQ-R7-33`).
- Svelte `0.71.0` and Vue `0.65.0-next.0` share label placement with `renderSceneSvg`. Elements `0.19.0` and diagram-codecs `0.8.0` use the new canvas pin. [Governance comparison](docs/link-labels-on-line/)

## Unreleased — Office / LibreOffice vector export, lot 1 (Diagram Codecs 0.8.0)

- `@sentropic/diagram-codecs` (`0.7.0` → `0.8.0`): add `toOfficeSvg`, an Office-safe SVG 1.1 export of a resolved scene. Every `var(--token, fallback)` colour is resolved to a concrete value and every arrowhead is an explicit filled `<path>`, so Microsoft Office and LibreOffice render the file faithfully; the output carries no `<style>`, `var()`, `foreignObject`, `mask`, `filter`, `clipPath` or `url(#…)`. One `<g>` per element in visual z-order, with `id="engram-…"`, `data-engram-kind`, and a `<title>`/`<desc>` naming the engram id — the object name and description both products keep. A `<metadata id="sentropic-engram">` block holds a JSON manifest (`sentropic.diagram-vector/1`, document digest, revision, element ids/kinds/boxes).
- `@sentropic/diagram-codecs` `0.8.0` adds `fromOfficeSvg`, which reads our own output or the file a product re-exported and returns a change list against the export baseline: renamed, moved with the box before and after, deleted, added (a shape with no engram id), and unverified when the manifest is gone. It matches by engram id, then by group id, then by a unique description, using a small tolerant XML scanner instead of a DOM; `canonicalSceneJson` and `sha256Hex` give the document digest.
- The LibreOffice round trip is covered by a test that runs only where `/usr/bin/soffice` exists (never in CI), writing every file under the checkout's `tmp/`. It records what each path keeps: the `.odg` LibreOffice saves holds our SVG byte for byte, so the ids and the manifest survive; its SVG re-export flattens the picture to paths, so they do not. Office 365 keeps the ids as object names after Convert to Shape. EMF, needed only for Office older than 2016, is lot 2.


## Unreleased — ERD card quality (erd@1) (Diagram Canvas 0.28.0, Svelte 0.71.0, Vue 0.65.0-next.0)

- `@sentropic/diagram-canvas@0.28.0` and `@sentropic/design-system-tokens@0.22.0` restyle erd@1 table cards per the owner rule: square corners (`radius 0`), no top accent bar, and a thick accent border on the left edge matching r7 cards. The header band keeps the title, PK/FK/UK chips, right-aligned field types, and zebra rows; an anonymised fixture reproduces the reported model shape.
- `@sentropic/diagram-canvas@0.28.0` removes the empty key gutter: PK/FK/UK badges render only on rows that have them, so field names start flush at the card padding on unkeyed rows.
- `@sentropic/diagram-canvas@0.28.0` draws self-referencing relations as an orthogonal loop on the card side, anchored beside the key badges for keyed tables, with crow's-foot cardinalities.
- `@sentropic/diagram-canvas@0.28.0` floors ERD relation labels at 12 CSS px under `fitToWindow` (measured at 1280 and 390 px), so role labels stay readable instead of shrinking to 8–10 px.
- `@sentropic/design-system-svelte@0.71.0` and `@sentropic/design-system-vue@0.65.0-next.0` apply the same ERD label sizing rule in the Svelte and Vue figures, with a parity test asserting identical rule sets.
- Workspace pins move with the train (Canvas `0.28.0`, Svelte `0.71.0`, Vue `0.65.0-next.0`) and `package-lock.json` plus the component-index artifacts are aligned; no source change beyond the ERD card quality lot.

## Unreleased — Site marketing primitives (Svelte 0.71.0, Themes and Tokens 0.22.0, Vue 0.65.0-next.0)

- `@sentropic/design-system-svelte` `0.71.0` adds the Svelte site marketing primitives the public website needs to rebuild with DS components only (owner decision 2026-11-06, Svelte first): the full-bleed `Hero` (gradient overlay, optional scroll cue, `leading` and `actions` snippets), the full-width `Section` band (tokenised tone and spacing, 5rem anchor offset below the fixed header), the Badge gradient icon chip (`tone="brand"`, `shape="square"`, `size="lg"`), 62 new `Icon` names covering every site glyph, and the AppShell `variant="site"` SiteConfig keys `headerBackground` (`solid`/`hero-transparent` fixed header with inverted logo) and `mobileMenu` (right-side `NavDrawer` burger below 48rem).
- `@sentropic/design-system-themes` and `@sentropic/design-system-tokens` `0.22.0` (lockstep) add the Forge semantic gradients (`primary`, `accent`, `hero`, `subtle`, each light and dark) and the Hero, Section and Badge component tokens; `forge.css` is regenerated.
- `@sentropic/design-system-vue` `0.65.0-next.0` moves only its themes pin to `0.22.0`. Workspace pins follow in `apps/docs`, `artifact-shell`, `dataviz-svelte`, `dataviz-vue` and `elements` (pin moves only, no version bump), with `package-lock.json` and the component-index artefacts aligned.
- Hero and Section are recorded as Svelte source of truth in the parity and contract baselines. The Badge site variant, the Icon site names and the AppShell SiteConfig keys are Svelte-only follow-ups recorded in the component-index README ("Svelte only, Vue follows"); the Vue port follows first, then React and Angular.
- Tag order after merge (each waiting for the previous `post-publish-check` to turn green): `core-v0.22.0`, `svelte-v0.71.0`, then `vue-v0.65.0-next.0`.

## Unreleased — Dossier diagram preset (Svelte 0.71.0)

- `@sentropic/design-system-svelte` (`0.69.0` → `0.70.0`): add the « dossier »
  preset so a decision dossier mounts `DiagramSceneFigure` with no custom
  layout or label-alignment code. `dossierDiagramPreset` (frozen prop bundle:
  `fitToWindow: true`, `legend: "right"`, `depthParityStart: 0`) is consumed
  via spread, and `dossierLayoutComposition` carries the recommended
  `ds-layout-hints@2` composition words (`aspect: "free"` with a TODO tied to
  `fix/aspect-reserve-gutters` (PR #409) — today the 16:9 slack lands inside the
  stage-column widths — plus `fanIn`/`fanOut: "separate"`; the `legend` word
  stays undeclared so it lowers to `"host"` and follows the figure prop).
  Tests: `DiagramSceneFigure.dossierPreset.test.ts` asserts the preset values
  and that a `stage-columns` governance scene renders through the preset with
  no layout refusal. Add the English option reference
  `docs/diagram-dossier-preset.md` (props, Elements export, `@1`/`@2`
  vocabularies, automatic behaviour, open PRs).
- Align the exact `@sentropic/design-system-svelte` pins in `apps/docs`,
  `elements`, `artifact-shell` and `dataviz-svelte`, regenerate
  `package-lock.json` and the component-index artifacts (parity baseline and
  entries), move the svelte version guards to `0.71.0` (frame-layer browser
  suite, Elements `dossier-review` and browser suite, Vue `MenuCascade`), and
  retarget the diagram-canvas release guard at the dossier preset train.

## Unreleased — Aspect reserve in stage-columns gutters (Diagram Canvas 0.28.0, Diagram Core 0.18.0)

- `@sentropic/diagram-canvas` (`0.26.0` → `0.28.0`) spends the `16:9` σ reserve in the gutters between stage columns — real space that moves the columns apart — and, for a lone stage column with no boundary, in the scene margin (half the share each side, so the frame gains exactly the share and the drawing stays centred). The reserve never widens a column: zone boxes stay at content plus inset. When the target aspect cannot be reached within the cap, the reserve is dropped entirely and the scene keeps its natural size (`aspect-unreached` still reports the miss). A cell spanning several stage columns defaults to `center` so its box keeps content width instead of stretching to the span, and on fresh v2 scenes a zone header wider than its content wraps instead of widening the column (r7-migrated scenes keep their source-anchored measures).
- `@sentropic/diagram-core` (`0.16.0` → `0.18.0`) documents the `LayoutCell` placement contract in `layout-hints-v2`: an authored `justify` on a cell avoids the stretch default; multi-column cells centre at content width.
- Tests: `tests/layout/h2/aspect-reserve-gutters.test.ts` pins a 3-column synthetic scene across free/`16:9` × auto/`center`: every zone box stays at content + 2 × 16, columns stay at one-card width, no reserve is paid when `aspect-unreached`, a multi-column zone centres at content width, and an over-wide header wraps without widening the column. Workspace pins (`elements`, `components-svelte`, `components-vue`, `diagram-codecs`, `apps/docs`) follow Diagram Canvas 0.28.0. PR 393 landed Canvas 0.27.0 on `main` first, so this lot takes the next free minors: Canvas 0.28.0 and Core 0.18.0. The composed grid report carries the grid's total width — the unreached-reserve assertion reads it — and after the origin/main merge the Elements grants-architecture wide viewBox is re-pinned for the header wrap.
# Unreleased — Diagram Canvas CI stability

- Assert the fold-click budgets per click on the real governance scene (`readme-overview`, 39 cards, 11 containers, 50 links) instead of a thread-CPU total over a synthetic fixture. Every fold state that opens one container, plus the all-folded and all-open presets, is timed wall-clock after a warm-up pass, with the host's own layout cache: each click must stay under 1 s, and the median must hold the 100 ms target scaled only by the fastest click that run achieved. No cumulative absolute bound. The two budgets that still overrun — the cold first render at 1489 ms and opening all 11 containers at ~700 ms, both dominated by the per-click document hashing in `src/layout/cache.ts` — are carried as `test.todo` with their measured values.
- Run the Chromium fold-click witness in Verify: the diagram-canvas shard sets up Chrome and runs `tests/browser/fold-click.browser.test.mjs` for both live hosts, instead of the numbers being reported by hand outside CI.
- Verify routing equivalence on three presets, two single toggles and one double toggle with a fixed candidate budget per state. Compare every request across all 45 states with `SENTROPIC_FOLD_EQUALITY_FULL=1 npm --workspace @sentropic/diagram-canvas test -- tests/layout/label-detour-equivalence.test.ts` from the repository root after building the workspace dependencies.

## Unreleased — Documented evaluation lineage (Elements 0.18.0)

- Record and display the revision, typed relationship, status, and source lines for each documented relation in a shared dataflow scene and Focus annex.
- `@sentropic/design-system-elements` moves from `0.17.0` to `0.18.0` (next free minor above the `0.17.0` published from `origin/main`); `@sentropic/design-system-vue` follows its exact optional peer pin.

## Unreleased — WebGL r7 connectors (GL-3)

- `@sentropic/graph` `0.5.0` draws positioned connectors with world-unit widths, rounded elbows, dash patterns, scaled heads, and rectangular cut-outs. Isolated r7 SVG comparisons measure the resting and emphasized shaft widths against the two-unit card border. The `0.4.0` slot reserved for GL-0 was never tagged, so GL-0 and GL-3 ship together in `0.5.0`, which also carries the Studio transplant: the `./scene` projections and the `./studio`, `./studio/canvas` and `./studio.css` subpath exports (types included).

## Unreleased — Two-line package footers (Diagram Canvas 0.28.0, Svelte 0.71.0, Vue 0.65.0-next.0)

- Wrap package names in card footers onto a second measured line when needed, including names introduced by a label such as `repo:`. Prefer `/` and `·`, then a hyphen, before character breaks. The same metrics size and render cards in Svelte, Vue, and static SVG exports.
- Apply the same wrapping to the unfolded container footer, so a zone shows the whole package name whether it is folded or open.
- Keep one-line card geometry for captions explicitly marked as historical. Grow cards to show the complete package name when it takes more than two lines, preserving row alignment.
- Align exact workspace dependency pins and the lockfile with the new package versions. Dataviz Vue 0.9.0-next.0 carries the Vue 0.63.0-next.0 pin, whose exact Elements peer is 0.18.0. PR 409 takes the next free Canvas minor (0.28.0) above the 0.27.0 slot this entry first claimed.

## Unreleased — WebGL r7 primitive parity

- `@sentropic/graph` `0.4.0` adds an opt-in WebGL pass for positioned square frames and atlas text with configurable typography and color. Isolated comparisons against r7 SVG primitives catch one-device-pixel shifts and title weight or color regressions. The `0.4.0` tag was never pushed: the version was reserved for this lot (GL-0) and the next one (GL-3, `0.5.0`), and both ship in the published `0.5.0`.

## Unreleased — Evaluation score provenance (Elements 0.15.0)

- Trace results through cached outputs, extraction, verification and replay with `buildEvalLineage` and the existing `dataflow@1` profile.
- Add a portable Focus dossier and report, provenance tables, and an acceptance bar and D4 table recipe for Svelte, React, Vue and Angular hosts. Use Diagram Canvas 0.26.0.

## Unreleased — Live Focus dossier diagrams (Elements 0.15.0, Vue 0.62.0-next.0, Dataviz Vue 0.8.0-next.0)

- `@sentropic/design-system-vue` raises its exact optional Elements peer from `0.13.0` to `0.15.0` for Focus dossier diagrams. The Docs app and generated component index use the new Vue minor.
- `@sentropic/dataviz-vue` moves from `0.7.0-next.0` to `0.8.0-next.0` to publish its exact Vue `0.62.0-next.0` dependency. The Docs app pins the new adapter version.
- After Svelte 0.68.0 and its dependencies are available on npm, publish Elements, Vue, then Dataviz Vue.

## Unreleased — Two-card portrait diagrams

- `@sentropic/diagram-canvas@0.27.0` pairs adjacent cards and collapsed containers in automatic rows at phone widths, with single rows for boxes that cannot share the available width at the readability floor. Card fields wrap in full and the boxes grow vertically.
- `@sentropic/design-system-svelte@0.69.0` and `@sentropic/design-system-vue@0.63.0-next.0` select the portrait layout from the measured figure width when no target width is supplied. Portrait framing fits horizontally and scrolls taller drawings inside the figure. The wide 16:9 layout is unchanged.

## Unreleased — Fold click perf (Diagram Canvas 0.25.0, Svelte 0.67.0, Vue 0.60.0-next.0)

- `@sentropic/diagram-canvas` (`0.24.0` → `0.25.0`):
  - Prune impossible label detours before constructing routes while preserving candidate order. Reuse route searches during conflict repair when the routing grid, preceding routes and remaining dock stubs match.
  - Bound the south-U-only tail of the outer gutter loop in `layoutMeasured` (`src/layout/measured.ts`): once gutter widening has converged (no gutter request or release), at most 4 further full place+route+label passes run for pending south-U headroom, then the current pass is kept. The 24-round cap and the gutter-driven rounds are unchanged. No existing layout suite (dc2a, r7, process, dataflow, h2) needs more than 1 such pass, so every golden and snapshot is unchanged.
  - Tests: new `gutter-rounds.test.ts` pins the loop rule (`continueGutterRounds`: gutter-driven rounds unchanged up to the 24-round cap, at most 4 south-U-only passes); new `fold-click-scene.ts` synthetic fixture (10 containers, 60 cards, 39 links: 29 labelled flows + 10 dashed/arrow structural links, no client content) and `fold-click-perf.test.ts`, run in the serialised `cache-performance` fork: the cold `folded -> components` preset click (4 of 10 containers open) stays under 1000 ms in Node (measured medians 585-652 ms), the folded state under 600 ms, and a fold state laid out twice is identical (precondition of the host memo).
- `@sentropic/design-system-svelte` (`0.66.0` → `0.67.0`) & `@sentropic/design-system-vue` (`0.59.0-next.0` → `0.60.0-next.0`), pins `@sentropic/diagram-canvas@0.25.0`:
  - `DiagramSceneFigure` computes new fold layouts in a browser worker and keeps the current frame interactive while the worker runs. A separate idle worker warms optional `foldPresets` and visible one-click states in a shared, bounded result cache. The host supplies exact line measurements to preserve the scene geometry and resets the cache when layout inputs change. Vue retains keyboard focus when the numbered scene replaces the active fold toggle.
  - Tests: `DiagramSceneFigure.foldPerf.test.ts` in both hosts (preset click = exactly one engine run; revisits = zero engine runs, layout side `layoutScene` + `resolveSceneAtPaintZoom` under 50 ms at the median, measured 3-18 ms per click). The Svelte one lives in `src/` (outside the packaged `src/lib`) and, like the other host tests that import canvas fixtures, is excluded from `tsconfig.json` and type-checked through `tsconfig.parity.json`. The DC-2b mounted contract now asserts that 480 fold toggles leave the shared layout cache untouched (no hits, no misses) instead of 480 cache hits. Version guards (`MenuCascade.test.ts`, `frame-layer.browser.test.mjs`) follow the new versions.
- Align workspace pins (`apps/docs`, `artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `diagram-codecs`, `elements` — the last two move their `diagram-canvas` pin only, no version bump), `package-lock.json`, and component-index artifacts. Tag order after merge (each waiting for the previous `post-publish-check` to turn green): `diagram-canvas-v0.25.0`, the existing `elements-v0.13.0` and `diagram-codecs-v0.6.0` versions, `svelte-v0.67.0`, and `vue-v0.60.0-next.0`.
## Unreleased — Decision timelines (Svelte 0.66.0, Vue 0.59.0-next.0)

- Add `StatusMatrixTimeline` and `SwimlaneTimeline` to the Svelte and Vue packages. Both take the same ordered moments, lanes and entries and link to the corresponding moment details.
- The matrix uses native table headers for lanes, months and moments, with five distinct status marks. The swimlane aligns cards to a shared axis on wide screens and stacks lanes with two cards per row in narrow containers.
- Size the swimlane to its available width in flex layouts. Add an icon disclosure for the matrix legend and expose moment descriptions on status marks.
- Add bilingual examples, workspace tests, and generated component-index entries and contracts. The docs and private component index move to `0.11.0` and `0.3.0`, respectively.
- Release Dataviz Svelte `0.6.0` and Dataviz Vue `0.7.0-next.0` with the new exact component pins and Dataviz Core `0.5.1`. Bump the private artifact shell to `0.2.0` and sync the docs and lockfile.

## Unreleased — ArchiMate connector registry (Diagram Core 0.16.0, Diagram Canvas 0.24.0)

- Add the eight ArchiMate marker shapes to the closed connector registry, including the existing filled arrow. Relation occurrences can set an optional `startArrowhead` alongside the target `arrowhead`.
- Export `diagram-view-schema@5` and its SHA-256 digest, including link style defaults and relation presentation overrides such as labels. The exact pins for `@1` through `@4` retain their canonical bytes.
- Validate `@5` connector overrides on relation occurrences and preserve explicit stroke weights during folding and unfolding.
- Pin Diagram Canvas `0.24.0` and the docs workspace to `@sentropic/diagram-core@0.16.0`, and move all active workspace consumers to Canvas `0.24.0`.

## Unreleased — Complete container cards and depth contrast

- `@sentropic/diagram-core` `0.15.0` adds optional `generic@2` container attributes `kicker` (60 characters) and `description` (300 characters). Existing scene documents keep schema version `1.1` and retain their own container subtype schemas for these attributes. Presentations pinned to the published `generic@2` digest continue to use that declaration.
- `@sentropic/diagram-canvas` `0.22.0`, Svelte `0.63.0` and Vue `0.56.0-next.0` keep the kicker, full title and description visible in both container states. The width adjusts to fit a two-line title and a single-line description where space permits. Longer copy wraps, and layout reserves its full height. `text.body` and `text.detail` feed the description, and existing `text.subtitle` descriptions use the available frame width.
- Tokens and themes `0.21.0` increase adjacent container fill contrast to at least `1.18:1` in both Sent Tech modes using the existing depth surfaces. Elements `0.13.0` and diagram-codecs `0.6.0` adopt the new canvas pin. [Light and dark previews](docs/container-complete-cards/)

## Unreleased — ArchiMate element notation (Diagram Canvas 0.17.0, AN-L4)

- Add `measureArchimateBox`, `renderArchimateNodeSvg`, and `renderArchimateTable` to the `./diagram-render` export.
- Render all 61 ArchiMate 3.2 concepts with shared type marks, expanded and collapsed boxes, layer colour tokens, and standalone SVG fallbacks.
- Cover both themes and junction operators with 124 SVG snapshots. Align exact workspace consumer pins and the release guide with `@sentropic/diagram-canvas@0.17.0`.

## Unreleased — review-core 0.2.1 (agent script-asset export)

- `@sentropic/design-system-review-core` (`0.2.0` → `0.2.1`):
  - Expose the browser agent as a script asset, not an ESM import: `./agent` resolves through the `default` condition (no `import` condition) to the self-contained IIFE `dist/agent.js` (22,753 bytes / 7,344 bytes gzip, global `StReviewAgent`, no network requests of its own), with `./agent.js` as the same asset path; `types` still describes the `StReviewAgent` global shape. Importing the bundle yields no named exports, and a second start would duplicate the agent.
  - Document the loading contract in the README: serve the file from the content origin and load it with `<script defer src>` carrying the response CSP nonce — never `import` it (the child CSP forbids an inline starter, so loading IS the start signal, exactly once per frame).
  - Tests: new `agent-asset` suite asserts the exports map (no `import` condition on `./agent`, `./agent.js` asset path) and the once-only self-start (single window/document-guarded call in source, single guarded start plus zero ESM exports in the bundle).
- Tag `review-core-v0.2.1` on the merged default-branch commit (publish before `svelte-v0.61.0`, which pins the exact core version).

## Unreleased — Combobox selection callbacks (Svelte 0.61.0, Vue 0.54.0-next.0)

- `@sentropic/design-system-svelte` (`0.60.0` → `0.61.0`, pins exact `@sentropic/design-system-review-core@0.2.1`):
  - Fix `ComboboxProps`: also omit `onselect` from the inherited `HTMLInputAttributes`, so `onselect={(value: string) => …}` no longer collides with the native `EventHandler<Event>` select type under `svelte-check`.
  - Fix `selectOption`: notify `onselect`/`onchange` with the full option (`(value, option)`) BEFORE writing the input value, so consumers whose options derive from the input (server search) still see the selection. The value argument stays first for compatibility.
  - Tests: new `ComboboxServerSearch` suite (type-checked fixture: single-string `onselect` handler; behaviour: options recomputed from the input, callback receives the full option while the typed query is still current, input then shows the label) plus the `frame-layer` browser pin updates.
- `@sentropic/design-system-vue` (`0.53.0-next.0` → `0.54.0-next.0`): mirror the ordering fix only (no typing defect there — Vue uses emits, not inherited input attributes): `select`/`change` now carry the full option as second emit argument, emitted before the input is overwritten. Behaviour tests cover mouse and keyboard selection.
- Align workspace consumer pins (`artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `apps/docs`), `package-lock.json`, component-index artifacts, and `docs/release.md`. Tag order after merge (each waiting for the previous `post-publish-check` to turn green): `review-core-v0.2.1`, `svelte-v0.61.0`, `vue-v0.54.0-next.0`.

## Unreleased — Live-host `r7` stroke ratio (`rapport fixe + défilement`)

- `@sentropic/design-system-svelte` (`0.59.0` → `0.60.0`) & `@sentropic/design-system-vue` (`0.52.0-next.0` → `0.53.0-next.0`):
  - Paint `r7` connector shafts, leaders and legend swatches in world units on the live hosts (`vector-effect: none` on `data-connector-mode="r7"`, no `non-scaling-stroke` on `r7` paint), so the validated `3.5/2` resting and `5/2` emphasis ratios hold in every zoom/fit state, collapsed and expanded; heads resolve at the paint zoom through the shared `resolveSceneAtPaintZoom` helper (the numbered-flows Vue host now uses it too); the `0.30` readability floor keeps native scale with scroll instead of shrinking further.
  - `v1` and flow/process connectors keep their screen-constant paint (`REQ-R7-28`).
  - Tests: live-vs-static ratio parity across zooms, Svelte/Vue parity, no `non-scaling-stroke` on `r7` shafts; themed live-host captures at 390/1280, collapsed/expanded (`docs/live-host-stroke-ratio/`).
- Align workspace consumer pins (`artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `apps/docs`), `package-lock.json`. No `diagram-canvas` change (slot `0.17.0` not consumed).
## Unreleased — Diagram `r7` Category Tones & Configurable Palette

- `@sentropic/design-system-tokens` & `@sentropic/design-system-themes` (no version bump, `0.20.0`):
  - Add `diagramTone` component tokens across `category1..category8`, `primary`, `info`, `success`, `warning`, and `error` (`accent`, `border`, `zoneSurface`, `zoneBorder`) in both light and dark modes (secondary text keeps the theme base contrast within `0.15`, never below `3`), and regenerate compiled theme CSS files.
- `@sentropic/diagram-canvas` (`0.15.0` → `0.16.0`):
  - Add `categoryTone` (`./categoryTone` subpath) mapping category tokens and `palette` overrides uniformly across legend swatches, card accents/borders, and zone surfaces/frames (expanded and folded) while preserving `REQ-R7-28` neutrality on `v1` and legacy tones.
  - Add view-level `palette` support (`category` -> slot, token, or CSS color) in `SceneLayoutInput` / `resolveScene`.
  - Emit `diagramTone` CSS defaults in the `r7` `svg:root` style branch of `renderSceneSvg`, coexisting with the fixed world-unit stroke rapport (no `vector-effect` on `r7` shafts, leaders, and swatches) and the narrow-restack paint (`data-pans`, west shift).
- `@sentropic/diagram-codecs` (`0.4.0` → `0.5.0`):
  - Align `@sentropic/diagram-canvas` dependency pin (`0.16.0`).
- `@sentropic/design-system-elements` (`0.10.0` → `0.11.0`):
  - Validate and forward view-level `palette` in `diagram-presentation@2` extension payloads for Focus diagrams and static `renderDossierDiagramSvg` exports.
- `@sentropic/design-system-svelte` (`0.58.0` → `0.59.0`) & `@sentropic/design-system-vue` (`0.51.0-next.0` → `0.52.0-next.0`):
  - Paint category `tonePaint` / direct category tones on `DiagramCard`, `DiagramZone` (expanded and folded), `DiagramFlowNode`, and `diagram-render` SVG helpers, and forward `palette` in `DiagramSceneFigure`.
- Align workspace consumer pins (`theme-devmtl`, `dataviz-svelte`, `dataviz-vue`, `artifact-shell`, `apps/docs`), `package-lock.json`, component-index artifacts, provenance digests, third-party notices, and `docs/release.md`.

## Unreleased — Elements 0.12.0 (workflow family guard)

- `@sentropic/design-system-elements` (`0.11.0` -> `0.12.0`, after the
  category-tone lot, consuming `@sentropic/diagram-canvas@0.16.0`):
  - Refuse a `process@1` (or untyped `flowchart` rendered as workflow)
    diagram whose nodes denote components, with a message naming the
    architecture profile to use (`generic@2` + `diagram-presentation@2`
    with r7 component cards and named call arrows). Refusal threshold is
    explicit and tested: a strict majority of node labels match the
    deterministic French and English component vocabulary (with plurals
    including `bases de donnees`, `files`, `queues`, `caches`, `journals`),
    or any relation label is a call verb; an empty `name` falls back to
    `label`. Existing workflow fixtures stay accepted.
  - Document the family rule in `skill/SKILL.md` with the decision table
    (components and calls -> architecture, steps by actors -> `process@1`
    workflow, states -> lifecycle when shipped) and one good and one bad
    example. The author declares the diagram family; no unvalidated
    simplified box diagram is accepted.
  - Bump `@sentropic/design-system-elements` to `0.12.0`, align the
    `@sentropic/design-system-vue` peer pin, `package-lock.json`,
    `README.md`, and `docs/release.md`.
## Unreleased — Svelte 0.58.0 (Pages pinned-comments bridge PR 2)

- `@sentropic/design-system-svelte` (`0.56.0` → `0.58.0`, reserving `0.57.0`
  for the narrow+stroke lot) with an exact
  `@sentropic/design-system-review-core@0.2.0` dependency:
  - Add the virtual frame source for `CommentLayer` (`anchorSource`, plus
    the `frame` snippet and the `createReviewFrameSource` adapter):
    mutually exclusive with the DOM root, block-level element anchors only
    (legacy text/region anchors stay list-only via the shared admission
    rules), and a read-only picking guard (`canComment`, default `true`).
    The layer joins watched handles to its own threads, clusters by full
    section key in stable parent order, and reuses `CommentPin`,
    `layoutPins`, the panel, composer, authorship, and mode toggle. The
    remote path has no synthetic `HTMLElement`, cross-frame `Range`, or
    parent Highlight registration; `reveal` scrolls the child, focus
    returns to the activating pin on panel close, and threads keep
    open/resolved visual and accessible states.
  - Strict-CSP overlay: pins are focusable `CommentPin` buttons inside SVG
    `foreignObject` slots positioned with numeric `x`/`y`/`width`/`height`
    attributes (clamped in frame); hover/flash are SVG rects; the cluster
    popover, capture control, and composer live in shell flow. No `style`
    attribute, runtime `<style>` tag, or CSSOM mutation anywhere in the
    layer/composer/panel/authorship subtree on this path, so the layer
    works under a parent CSP of `script-src 'self'; style-src 'self'` with
    no `unsafe-inline` (CSP3 checks `style-src-attr`/`style-src-elem` CSS
    text only, never SVG geometry attributes; presentation comes from
    external classes allowed by `'self'`). Actor colours move from a
    per-actor inline custom property to a finite 8-tone external palette
    (visible behaviour change), and the dead avatar-group inline variable
    is removed. The existing root/slot entry points and their tests are
    unchanged.
  - Tests: `comment-frame-source` unit coverage against the real
    `ReviewFrameHost` (chunking, admission, over-budget, capture/cancel,
    reveal, flush), jsdom coverage for coordinates, clustering,
    read-only guard, capture-to-create, keyboard activation, and zero
    `style` attributes, plus a two-origin Chromium witness under the
    actual parent CSP (installed 0.58.0/0.2.0 archives in SSR and client
    builds with one effective core, pins within 2 CSS px, two picks in
    one section, keyboard activation, open/resolved, clipping, desktop
    and compact layout, zero violations).
- Align `artifact-shell`, `dataviz-svelte`, and `apps/docs` pins on
  `@sentropic/design-system-svelte@0.58.0`, `package-lock.json`,
  `docs/release.md`, and `component-index` artifacts.
- Tags `review-core-v0.2.0` then `svelte-v0.58.0` on the merged
  default-branch commit, after `svelte-v0.57.0` (narrow+stroke) is
  published: the svelte publish refuses while the exact pinned core
  `0.2.0` is absent from the registry.

## Unreleased — narrow restack + fixed stroke ratio (Diagram Canvas 0.15.0, Elements 0.10.0, Svelte 0.57.0, Vue 0.51.0-next.0)

- `@sentropic/diagram-canvas` (`0.14.0` → `0.15.0`):
  - Narrow phone restack (F1/F2): composed staged grids with more than one
    stage column re-solve single-column below the phone width (folded inputs
    included); process@1 TB fan-outs wider than the target stack lanes/chains.
  - Western detour bound (F3): below the phone width the painted scene shifts
    so the viewBox western edge sits at `xmin >= -2`; wide keeps authored
    coordinates.
  - Fixed stroke rapport (defect B): r7 shafts, leaders and legend swatches are
    world-unit geometry (no `vector-effect`), `3.5/2` resting and `5/2`
    emphasis hold folded, expanded, narrow and wide; heads, clearances and
    cutouts are sized at the paint zoom; a scene the readability floor cannot
    fit keeps its native width with `data-pans` so the page scrolls it.
  - v1 and flow paint pinned (`REQ-R7-28`).
- `@sentropic/design-system-elements` (`0.9.0` → `0.10.0`):
  - Dossier page takes the full available width; the `~72ch` reading measure
    applies to prose blocks only, diagrams/tables/options/answer use full width.
  - Dense expanded diagrams keep native width and scroll horizontally
    (`svg[data-pans]`), `Tout voir` stays the opt-in fit.
  - Pins `@sentropic/diagram-canvas@0.15.0`.
- `@sentropic/design-system-svelte` (`0.56.0` → `0.57.0`) and
  `@sentropic/design-system-vue` (`0.50.0-next.0` → `0.51.0-next.0`):
  cascade only, pinning `@sentropic/diagram-canvas@0.15.0`
  (Vue also peers `@sentropic/design-system-elements@0.10.0`).
- Align `artifact-shell`, `dataviz-svelte`, `dataviz-vue`, `diagram-codecs`,
  `apps/docs`, `package-lock.json`, component-index artifacts, and
  `docs/release.md`. Tag order after merge (each waiting for the previous
  `post-publish-check` to turn green): `diagram-canvas-v0.15.0`,
  `elements-v0.10.0`, `svelte-v0.57.0`, `vue-v0.51.0-next.0`. No tag in this lane.

## Unreleased — review-core 0.2.0 (Pages pinned-comments bridge PR 1)

- `@sentropic/design-system-review-core` (`0.1.2` → `0.2.0`):
  - Add the cross-origin frame bridge (block-level anchors only): the
    browser agent as a separately loadable asset (`./agent`,
    `dist/agent.js`, 22,630 bytes / 7,334 bytes gzip, self-contained IIFE,
    no network requests of its own), the typed parent port controller
    (`ReviewFrameHost`), and the shared DOM resolver plus validators
    (`resolveBlockTarget`, `captureBlockAnchor`, `measureBlockRect`).
    The agent learns the expected parent origin and bound release from the
    handshake (`hello`/`ready`/`bind`/`ack` on `stp.review/1`), never from
    inline configuration. The element codec is reused unchanged.
  - Port contract `watch`/`arm`/`cancel`/`reveal` and
    `geometry`/`picked`, with the agreed budgets (32 KiB per message,
    8 watch keys or 64 geometry entries per message, 128 active keys,
    30 geometry messages/s with a burst of 4, one outstanding handshake per
    frame with a 3 s timeout and one retry). No DOM or port setup happens
    at library import, so SSR imports stay side-effect free; no
    compile-kit dependency.
  - Parent-side edition guard: anchors whose `v` differs from the session
    release resolve to their stable block only through `aid`; `sel`-only
    locators stay unattached and legacy text/region anchors stay list-only
    (fine `pos` selections and legacy location requests are deferred).
    Stable-id validation is codec-aligned (length-only, exact equality,
    never selector interpolation).
  - Residual risk, stated explicitly: any script in the child realm can
    forge geometry and picks (it sees the handshake and can race the
    port); the parent trusts anchors and rects for pin placement only,
    never content, and a human composer confirmation stays the only
    integrity barrier before a row is created — no auto-submit path may
    ever be added.
  - Tests: unit coverage for validators, limits, the version guard, and
    duplicate/missing ids, plus a real-browser two-origin Playwright
    witness (sandboxed cross-origin iframe, handshake, watch/arm/pick/
    reveal, flood closes the port, wrong origin refused, pin within
    2 CSS px of the independent measurement).
- Tag `review-core-v0.2.0` on the merged default-branch commit (publish
  before `svelte`, which pins the exact core version).

## Unreleased — EG0 fixture swap (Diagram Core 0.13.0)

- `@sentropic/diagram-core` (`0.12.0` → `0.13.0`):
  - Replace the synthetic M1 stand-in under `fixtures/archimate-m1/` with the
    real Engram EG0 corpus (`engram:archimate-m1-corpus/1`, digest
    `df455dd3b51e44990b2d899a400a4d974474a7f2e09e364130af801d3287b251`),
    mirrored byte for byte from `rhanka/engram` commit
    `708ed51e88769f6423492cc3e36f5949e4e98ca1`
    (`tests/fixtures/pinned-sources/archimate-m1/{manifest,valid,refused}.json`).
  - The M1.1 loader reads past the corpus schema 2.0 major (preserved for
    inspection; this build writes 1.1) and judges shape, pins, and relations;
    tampered bytes still refuse at the raw-hash gate before parsing.
  - Align `@sentropic/diagram-canvas` and `apps/docs` pins on
    `@sentropic/diagram-core@0.13.0`, `package-lock.json`, and
    `docs/release.md`. No tag (publish train runs after merge).
- `@sentropic/design-system-skills` (no version bump): the `./author-diagram`
  leaf reports `eg0: "engram-eg0"` against the real corpus.

## Unreleased — Svelte 0.56.0 & Vue 0.50.0-next.0 (portfolio pane)

- `@sentropic/design-system-svelte` (`0.55.0` → `0.56.0`) and
  `@sentropic/design-system-vue` (`0.48.0-next.0` → `0.50.0-next.0`):
  - Add `AgentRow` (compact one-line agent row: `StatusDot`, declared `role`
    defaulting to `agent`, ellipsed `name`, folded-children `childCount`
    badge, bubbled `Bloquante`/`Attendue` decision badge, pin marker,
    chevron toggle separate from the name button, keyboard accessible, light
    and dark) with the `mostSevereDecision` helper (red over yellow).
  - Add `ScopePanel` (bottom Décisions/Tracking tabs filtered by the selected
    portfolio/workspace/agent scope, CONTROLLED `scope` and `activeTab`
    props with change events, empty state distinct from `Indisponible`, per
    decision direct answer or full dossier), composing `Tabs`, `Badge`, and
    `EmptyState`.
  - Harden `Tabs` (Svelte) with opt-in `controlled` parity with Vue:
    `activeValue` stays the initial tab by default (existing consumers keep
    clicking), and only wins over internal state when the parent opts in
    with `controlled` (ScopePanel), so controlled parents keep the drawer
    on the same tab.
  - Add `agent-row` and `scope-panel` docs pages, catalog entries, and
    component-index artifacts (svelte source-of-truth, vue match).
  - Bump `@sentropic/design-system-svelte` to `0.56.0` and
    `@sentropic/design-system-vue` to `0.50.0-next.0`, align the
    `artifact-shell`, `dataviz-svelte`, `dataviz-vue`, and docs pins,
    `package-lock.json`, `docs/release.md`, and component-index artifacts.
  - Fix the pane API contract in parity (Svelte/Vue): `AgentRow` third action
    `Ouvrir la conversation` (opt-in, named per agent, keyboard reachable)
    and `expanded` sync (`bindable` Svelte, `update:expanded` Vue);
    `ScopePanel` rows-per-tab input, `answer`/`open-dossier` intents with
    named actions, and post-answer focus (same scope list, next pending
    decision or the `Décisions` heading, content-tracked both sides);
    `Drawer` `contained` mode bounding panel and backdrop inside a
    positioned parent (default `fixed` unchanged, `REQ-R7-28`); contracts
    documented on the DS site pages.

## Unreleased — Engram pivot M1 part 1 (fixture, placement, authoring skill, ArchiMate notation, first paint)

- `@sentropic/diagram-core` (`0.11.0` → `0.12.0`):
  - M1.1: synthetic neutral accepted/refused ArchiMate fixture pair plus
    raw-byte manifest under `fixtures/archimate-m1/` (stand-in for the
    unpublished Engram EG0 artifact, TODO), with the packed `./fixtures/archimate-m1/*`
    subpaths and a hash-before-parse loader comparing G0/native pins via
    `familyPinForProfile` and `bindingRowFor`.
  - M1.2: `ds:diagram-placement/1` locks with a compare-and-swap view-head
    manifest (`project-view-manifest.ts`); foreign-view and unknown-occurrence
    locks refuse.
- `@sentropic/diagram-canvas` (`0.13.0` → `0.14.0`, pins `@sentropic/diagram-core@0.12.0`):
  - M1.4a: ArchiMate notation slice (`archimate-symbols.ts`, standard
    silhouettes, upper-left icons, base layer hues pinned in the specimen)
    painted without the decorative duotone diamond in the static SVG
    renderer; strokes reuse published icon/text tokens (exact hues arrive
    with the R4a token set).
  - M1.4b: `projectArchimateM1Scene` first-paint helper mapping the authored
    scheduling graph to scene cards; unknown symbols report their ref and
    emit no card (diagnostic only).
- `@sentropic/design-system-skills` (`0.3.2` → `0.4.0`):
  - M1.3: dependency-free `./author-diagram` leaf answering the scheduling
    question through the fixture port (unknown pins refuse, other families
    stay drafts); `design diagram` CLI command gated by the
    loader-equivalent SHA-256 check (an altered `valid.json` is refused).
    Deviation: no `@sentropic/diagram-core` dependency, respecting the
    layering guard and `skills-publish.yml` — raw-byte hash verification
    stays in the diagram-core M1.1 loader, mirrored host-side by the CLI
    and Docs hosts per the leaf port contract.
- `@sentropic/design-system-svelte` (`0.54.0` → `0.55.0`, pins `@sentropic/diagram-canvas@0.14.0`):
  - M1.4a: `DiagramCardHeader` paints the ArchiMate standard mark without the
    diamond. Demo route-local in docs (`components/diagram-scheduling`), no
    barrel or catalogue change.
- Cascade pins without version bumps (`elements`, `components-vue`,
  `diagram-codecs`, `artifact-shell`, `dataviz-svelte`, `apps/docs`),
  `package-lock.json`, `docs/release.md` aligned. No tag (publish train
  runs after merge, base first: core, canvas, skills, svelte).

## Unreleased — process@1 stage lanes + dataflow@1 (Diagram Core 0.11.0, Diagram Canvas 0.13.0, Svelte 0.54.0, Vue 0.48.0-next.0, Elements 0.9.0)

- `@sentropic/diagram-core` (`0.10.0` → `0.11.0`):
  - Keep the `dataflow@1` profile from `origin/main` (`stage`, `node` with
    `source | transform | store | sink | document` kinds, `flow` with
    `label | payload | frequency` and `stream | batch | reference` kinds,
    `inStage` tree containment) executing `diagram-notation@1` through a
    `flow-node` / `data` (`data | document`) notation block, registered in
    `m3ProfileRegistry`, `allProfilesRegistry` and `shippedExecutorBindings`
    (`scoped-constraints@1`). `DIAGRAM_NOTATION_PIN` unchanged.
  - Allow an optional `category` key on `process@1` steps for role colours from
    the category palette.
- `@sentropic/diagram-canvas` (`0.12.0` → `0.13.0`, pins
  `@sentropic/diagram-core@0.11.0`):
  - Keep the `dataflow@1` flow path from `origin/main` through `layout/process.ts`
    (DFS cycle-break, global step ranking, barycentre stage bands, `P-R1`
    orientation, dashed `reference` flows) and dedicated shapes in
    `renderProcessBoxSvg`: cylinder with top rim (`store`), folded-corner
    rect (`document`), mirrored parallelograms (`source` / `sink`), rounded
    rect (`transform`) — no component-card chrome, shared colour model.
  - Add `renderDataFlowTable` (`Stage | Source | Flow / Payload | Target`)
    re-exported from `focus-bridge`, enable `r7` thin labelled arrows with
    an automatic link legend for `dataflow@1` scenes, and keep `v1` bytes
    unchanged (`REQ-R7-28`).
  - Stage lanes for laned `process@1` flows: one horizontal band per declared
    stage, steps ranked inside their lane, lanes stacked along the flow, with
    few crossings.
  - Centred step cards without icon, with step number and category tint, sized
    to their text.
  - Role colours assigned by first-seen order onto the category slots (sharing
    one assignment across `renderSceneSvg`, Svelte and Vue, so two roles never
    share a colour); the configurable category palette wins when present.
  - Thin `2.5px` `r7` arrows with pill edge labels and a role legend from the
    category palette, shared by `renderSceneSvg`, Svelte and Vue.
  - Add synthetic 6-step and 14-step fixtures across 5 stages.
- `@sentropic/design-system-svelte` (`0.53.0` → `0.54.0`) and
  `@sentropic/design-system-vue` (`0.47.0-next.0` → `0.48.0-next.0`, `next`
  dist-tag, optional `elements@0.9.0` peer pin aligned):
  - Render `dataflow@1` nodes through the shared flow paint path at 1:1
    (`isFlowScene`) with the lineage table fallback and no card chrome.
  - Render `process@1` stage lanes, pill labels, thin process edges and the
    role legend.
  - Align the `@sentropic/diagram-canvas@0.13.0` pin.
- `@sentropic/design-system-elements` (`0.8.0` → `0.9.0`, pins
  `@sentropic/diagram-canvas@0.13.0`):
  - Admit inline `dataflow@1` scenes in Focus dossiers (no ports, no
    extensions, no Mermaid parser), lay them out at
    `FOCUS_PROCESS_TARGET_WIDTH = 640` with the flow fast path, and mount
    the `renderDataFlowTable` lineage fallback under the SVG.
  - Carry the `renderDossierDiagramSvg` export unchanged.
- Fixtures and captures: synthetic ETL lineage in `docs/dataflow-l4d/`
  (`before` as `generic@1` cards, `after` as `dataflow@1`, at 390 and 1280 px).
  (The synthetic process-lane captures formerly in `docs/process-stage-lanes/`
  were removed when the never-validated `process@1` model was unpublished on
  the owner's request, 21/12.)
- Align downstream pins without version bumps (not published in this train):
  `@sentropic/diagram-canvas@0.13.0` in codecs, `@sentropic/design-system-vue@0.48.0-next.0`
  in dataviz-vue, `@sentropic/design-system-svelte@0.54.0` in `artifact-shell`,
  dataviz-svelte and `apps/docs` (plus `@sentropic/design-system-vue@0.48.0-next.0`
  in `apps/docs`), `package-lock.json`, and `docs/release.md`.
## Unreleased — Diagram `dataflow@1` profile with document and store shapes (Archify lot 4, L4d)

- `@sentropic/diagram-core` (`0.9.0` → `0.10.0`):
  - Add the `dataflow@1` profile (`stage`, `node` with
    `source | transform | store | sink | document` kinds, `flow` with
    `label | payload | frequency` and `stream | batch | reference` kinds,
    `inStage` tree containment) executing `diagram-notation@1` through a
    `flow-node` / `data` (`data | document`) notation block, registered in
    `m3ProfileRegistry`, `allProfilesRegistry` and `shippedExecutorBindings`
    (`scoped-constraints@1`). `DIAGRAM_NOTATION_PIN` unchanged.
- `@sentropic/diagram-canvas` (`0.11.0` → `0.12.0`, pins
  `@sentropic/diagram-core@0.10.0`):
  - Route `dataflow@1` through `layout/process.ts` (DFS cycle-break, global
    step ranking, barycentre stage bands, `P-R1` orientation, dashed
    `reference` flows) and render dedicated shapes in
    `renderProcessBoxSvg`: cylinder with top rim (`store`), folded-corner
    rect (`document`), mirrored parallelograms (`source` / `sink`), rounded
    rect (`transform`) — no component-card chrome, shared colour model.
  - Add `renderDataFlowTable` (`Stage | Source | Flow / Payload | Target`)
    re-exported from `focus-bridge`, enable `r7` thin labelled arrows with
    an automatic link legend for `dataflow@1` scenes, and keep `process@1`
    legend suppression and `v1` bytes unchanged (`REQ-R7-28`).
- `@sentropic/design-system-elements` (`0.7.0` → `0.8.0`, pins
  `@sentropic/diagram-canvas@0.12.0`):
  - Admit inline `dataflow@1` scenes in Focus dossiers (no ports, no
    extensions, no Mermaid parser), lay them out at
    `FOCUS_PROCESS_TARGET_WIDTH = 640` with the flow fast path, and mount
    the `renderDataFlowTable` lineage fallback under the SVG.
  - Carry the `renderDossierDiagramSvg` export from `0.7.0` unchanged.
- `@sentropic/design-system-svelte` (`0.52.0` → `0.53.0`) and
  `@sentropic/design-system-vue` (`0.46.0-next.0` → `0.47.0-next.0`, `next`
  dist-tag, optional `elements@0.8.0` peer pin aligned):
  - Render `dataflow@1` nodes through the shared flow paint path at 1:1
    (`isFlowScene`) with the lineage table fallback and no card chrome.
- Fixtures and captures: synthetic ETL lineage only;
  `docs/dataflow-l4d/` holds `before` (`generic@1` cards) and `after`
  (`dataflow@1`) captures at 390 and 1280 px.
- Align workspace pins (`artifact-shell`, `dataviz-svelte`,
  `dataviz-vue`, `diagram-codecs`, `apps/docs`), `package-lock.json`,
  `packages/elements/README.md`, component-index artifacts, and
  `docs/release.md`.

## Unreleased — ArchiMate Layer Colour & Geometry Tokens (`AN-L3`)

- `@sentropic/design-system-tokens` (`0.19.0` → `0.20.0`) and `@sentropic/design-system-themes` (`0.19.0` → `0.20.0`):
  - Add `diagramArchimate` world-unit geometry tokens (`nodeWidth`, `nodeMinWidth`,
    `nodeMinHeight`, `collapsedMinHeight`, `borderWidth`, `activeBorderWidth`,
    `iconSize`, `iconInset`, title/subtitle typography, `cornerRadiusBehaviour`,
    `cornerRadiusService`, `chamferMotivation`, `cubeDepth`, `headerHeight`,
    `groupingTabHeight`, `containerPadding`, `junctionDiameter`, `groupingDashArray`,
    `gapDashArray`, `fontFamily`) and light/dark ArchiMate 3.2 layer colour tokens
    (`business*`, `application*`, `technology*`, `physical*`, `motivation*`,
    `strategy*`, `implementation*`, `grouping*`, `location*`, `junction*`) via
    `archimateColorsOf(semantic)` in `createComponent`.
  - Keep canonical ArchiMate base layer hues adapted only at the margin to each
    theme's light/dark polarity and surfaces while guaranteeing WCAG AA contrast
    (`>= 4.5:1` text/fill and `>= 3:1` border/fill and icon/fill) across all
    shipped themes, with `diagramScene.linkEmphasisStrokeWidth` kept at `5px`.
  - Regenerate compiled theme CSS (`sent-tech.css`, `forge.css`, `entropic.css`,
    `devmtl.css`) and keep `diagram-anatomy/v1` and `v2` snapshots untouched.
- Bump `@sentropic/design-system-tokens` to `0.20.0`,
  `@sentropic/design-system-themes` to `0.20.0`,
  `@sentropic/design-system-svelte` to `0.52.0`, and
  `@sentropic/design-system-vue` to `0.46.0-next.0`, and align workspace pins
  (`theme-devmtl`, `artifact-shell`, `dataviz-svelte`, `dataviz-vue`,
  `apps/docs`), `package-lock.json`, `component-index` artifacts, notices, and
  `docs/graph-dataviz-m1-provenance.json`.

## Unreleased — Diagram Core 0.9.0 (ArchiMate AN-L1)

- `@sentropic/diagram-core` (`0.8.0` → `0.9.0`, `REQ-R7-02`):
  - Publish `diagram-notation@2` (`DIAGRAM_NOTATION_V2_PIN`, keeping `diagram-notation@1`
    pin `b4bfa717...` and `archimate2Profile` digest `1ffa38c1...` byte-identical):
    adds `notation-node`, `notation-group`, `notation-junction` roles, closed `shape`
    and `layerToken` slots, `strokeStyle`, dual-end `startEnd`/`endEnd` marker slots,
    `endLabelAttribute`, and `nestable` relation flags.
  - Implement `validateNotation`, `validateViewNotation`, and `resolveNotation`
    executors across `diagram-notation@1` and `diagram-notation@2`, and bind
    `archimate2Notation` (all 61 concrete concepts and 12 relationships) in
    `notationForProfile("archimate@2")`.
  - Extend `withFlowTypes` for single-profile `archimate@2` documents (`flow-step`
    refining `flow` with optional `label`; `flow-scenario` refining `grouping`).
  - Admit `notationAllowsHolds` (`diagram-notation@2` non-empty `holds`) in `validateView`
    fold bindings and projected endpoints so non-`grouping` ArchiMate parents (e.g.
    `node` nesting `system-software`) fold cleanly while keeping `@1` (`process@1`
    `lane`) untouched (`REQ-R7-28`).
- Bump `@sentropic/diagram-core` to `0.9.0`, align the `@sentropic/diagram-canvas`
  dependency pin (`@sentropic/diagram-core@0.9.0`), `package-lock.json`,
  `view-schema-pin-receipt.json`, and `docs/release.md`.

## Unreleased — Elements 0.7.0 (`renderDossierDiagramSvg`)

- `@sentropic/design-system-elements` (`0.6.0` → `0.7.0`):
  - Export pure, DOM-free `renderDossierDiagramSvg(section)` from
    `@sentropic/design-system-elements/diagram-svg`, returning standalone
    `{ expandedSvg, foldedSvg, narrow, wide, title }` SVG strings byte-identical
    to the live Focus reader across all Focus-accepted profiles (`generic@1`,
    `generic@2` + `diagram-presentation@2` + `ds-layout-hints@2`, `process@1`,
    `archimate@2`, `erd@1`), with `< 900 px` narrow and wide variants.
  - Document static `<details>` usage without JavaScript in
    `packages/elements/README.md` and wire `./diagram-svg` into package
    exports, dist import-closure, tarball and smoke-pack manifests.
  - Bump `@sentropic/design-system-elements` to `0.7.0`, align the
    `@sentropic/design-system-vue` peer pin, `package-lock.json`, `README.md`,
    `docs/release.md`, and component-index artifacts.

## Unreleased — Elements 0.6.0 & Diagram Canvas `archimate@2` (Archify lot 2, L2a–L2b)

- `@sentropic/diagram-canvas`:
  - Support `archimate@2` measured hierarchical layout (`grouping` containers,
    `groupingContainment`, the 11 ArchiMate relation types, and `junction`
    operator labels) in `readMeasuredGraph` and `semanticParentOf`.
  - Re-export `renderErdTable`, `DIAGRAM_PRESENTATION_V2_CONTRACT_PIN`,
    `lowerLayoutHintsV2`, `validateAnyLayoutHints`, and v2 presentation/hint
    types from `@sentropic/diagram-canvas/focus-bridge`.
- `@sentropic/design-system-elements` (`0.5.0` → `0.6.0`):
  - L2a: admit `erd@1` in the Focus allowlist via `validateSceneDocument`
    (keeping `generic@1` local), add Mermaid `erDiagram` subset lowering with
    `relation:<from>.<to>` IDs, mount accessible `renderErdTable` under the SVG,
    and add strict-CSP styles for `.st-diagramErdCard` and `.st-diagramErdTable`.
  - L2b: admit `generic@2`, `archimate@2`, opt-in `diagram-presentation@2`
    (`v2`, optional `align` (`"left"` | `"center"`, renderer default `"left"`),
    `r7`, auto link legend), and `ds-layout-hints@2`
    (`stage-columns`), keeping `generic@1` and `ecosystem:*` default bytes
    unchanged.
  - Bump `@sentropic/design-system-elements` to `0.6.0`, align the
    `@sentropic/design-system-vue` peer pin, `package-lock.json`, `README.md`,
    `docs/release.md`, and component-index artifacts.

## Unreleased — Diagram Core 0.8.0 (engram findings)

- `@sentropic/diagram-core`:
  - Make `foldable` declarable on abstract entity types (`abstract: true`)
    and inherited through `supertypes` and document `typeDefinitions` in
    `createTypeResolver` (`ResolvedType.foldable`), accept folding on concrete
    subtypes in `validateView`, and report `type-definition-conflict` when a
    subtype sets `foldable: false` against an inherited `foldable: true`.
  - Report structured diagnostics (`type-definition-conflict` in
    `validateProfile` and `attribute-type-mismatch` in `validateAttributeValue`)
    when a `collection` declares or carries non-scalar `struct` items instead
    of throwing `TypeError`.
  - Memoise `digestProfile(profile)` in `createTypeResolver` per profile
    identity/shape (with O(1) invalidation on shallow/array edits and
    `document.revision` bumps) so validation of a 73-node fixture against an
    ~80 KB profile completes within budget.
- Bump `@sentropic/diagram-core` to `0.8.0`, align the `@sentropic/diagram-canvas`
  dependency pin (`@sentropic/diagram-core@0.8.0`), `package-lock.json`, and
  `docs/release.md`.

## Unreleased — DE-3 Milestone 3 (REQ-R7-34, DE3-L6)

- tokens and diagram-canvas (`REQ-R7-34`, `DE3-L6a1` / `DE3-L6a2` / `DE3-L6b` /
  `DE3-L6c`):
  - Remove `16:9` `sigmaBands` vertical slack injection (`plan.ts`, `V-S1`) and
    drop folded root column `sigmaCols` when no expanded occupant remains
    (`F-6`, `measured.ts`).
  - Omit `I-13` span-only empty staged bands (`items: []`) before sizing across
    `layoutStagedGrid`, `layoutInheritedGridScope`, and `findFirstEmptyRootCell`,
    clamping `to_band` spans to the last active band `<= bandEndDecl` and
    exposing `omittedBandIds` (`compose.ts`, `V-S6`).
  - Keep `gapMinBlock = 72` (`A9`) and `v1` `gapMax = 240` (`REQ-R7-28`), and add
    `DIAGRAM_SCENE_SPACING.gapBlockMaxR7 = 144` (`packages/tokens/src/diagramSpacing.ts`)
    to cap pass-2 vertical non-zone channel widening under `zoneRule`
    (`measured.ts`, `V-S8`).
  - Remove unconditional bottom `uExtra` pre-allocation on composed `r7` scenes
    (`measured.ts`, `V-S4`), reserving south U-channel headroom only when an
    otherwise unplaced inner label requires it, while preserving `v1` and
    `composition === undefined` (`DE-2`) bytes verbatim.
  - Span tall `free-cell` legends across adjacent empty vertical cells in the
    same column before inflating band height (`compose.ts`, `V-S3`).
  - Keep `"stretch"` band/peripheral alignment by design (`REQ-R7-28`) and add
    `T-30` upward peripheral frame-header alignment when the upper cell is free
    (`compose.ts`, `measured.ts`, `V-S2`).
  - Add PR `#327` `P2` hardening (`#4` multi-fold & narrowed `inherit` `F-3`,
    `#5` per-level orientation retry gating, `#6` `authoredBase` / twin parity
    checks), the 14-scene H2 vertical-economy Vitest gate, and
    `verticalEconomyFindings` in `tools/diagram-first-paint/geometry.mjs` +
    `browser.mjs`.
- Bump `@sentropic/design-system-tokens` to `0.19.0`,
  `@sentropic/design-system-themes` to `0.19.0`, `@sentropic/diagram-canvas`
  to `0.11.0`, `@sentropic/diagram-codecs` to `0.4.0`,
  `@sentropic/design-system-svelte` to `0.51.0`, and
  `@sentropic/design-system-vue` to `0.45.0-next.0`, and align workspace pins
  (`theme-devmtl`, `elements`, `artifact-shell`, `dataviz-svelte`,
  `dataviz-vue`, `apps/docs`), `package-lock.json`, `component-index`
  artifacts, notices, and `docs/graph-dataviz-m1-provenance.json`.

## Unreleased — DE-3 Milestone 2 (DE3-L1b, DE3-L2b)

- diagram-canvas, Svelte and Vue `DiagramSceneFigure` (`DE3-L1b` + D2D M1
  feedback): compact legend anatomy (`MIN_WIDTH = 160`, `PADDING = 12`,
  `ROW_HEIGHT = 24`, `SWATCH_WIDTH = 44`, `CORNER_RADIUS = 8`), localized
  defaults (`LegendLocale`: `"en"` / `"fr"`), `collectLegendEntityMarks`
  (`proposed`, `folded-zone`), pocket auto-placement (`findLegendPocket`,
  `"auto"` / `"pocket"` anchors without inflating `free-cell` or mutating
  `diagram-core` `ds-layout-hints@2`), painted `[data-legend-key-swatch]` on
  `r7` `legend-key` nodes (with `entity.attributes.name` fallback), combined
  link styles and category swatches in `r7` `authored` legend frames
  (`combinedLegend`), and no fold toggle on `r7` `form: "legend"` frames.
- tokens and themes (`DE3-L2b`, `D-DE3-1`): set `linkEmphasisStrokeWidth` to
  `5px` (keeping default `r7` links at `3.5px`) and `edgeCornerRadius` to
  `16px` across regenerated theme CSS (`sent-tech`, `entropic`, `forge`, and
  `devmtl`).
- diagram-canvas, diagram-codecs, Svelte and Vue `DiagramSceneFigure`
  (`DE3-L2b`, `D-DE3-1`): trimmed connector shafts (`endTrim` /
  `pullbackWorld`), 5 weight-tiered clamped polygon arrowheads
  (`resolveConnectorHead` in `layout/connectorHead.ts`, omitted `marker-end`
  for headed `r7` edges, `[data-connector-part="head"]`, `data-edge-tip`,
  `data-edge-pullback`), `r=16` elbow bends, `5px` emphasis links in
  scene/SVG/Svelte/Vue/draw.io `r7` export (`v1` byte-identical), and updated
  `tools/diagram-first-paint` browser/geometry gates.
- Bump `@sentropic/design-system-tokens` to `0.18.0`,
  `@sentropic/design-system-themes` to `0.18.0`, `@sentropic/diagram-canvas`
  to `0.10.0`, `@sentropic/diagram-codecs` to `0.3.0`,
  `@sentropic/design-system-svelte` to `0.50.0`, and
  `@sentropic/design-system-vue` to `0.44.0-next.0`, and align workspace pins
  (`theme-devmtl`, `elements`, `artifact-shell`, `dataviz-svelte`,
  `dataviz-vue`, `apps/docs`), `package-lock.json`, `component-index`
  artifacts, notices, and `docs/graph-dataviz-m1-provenance.json`.

## Unreleased — @sentropic/diagram-canvas 0.9.0 & @sentropic/diagram-core 0.7.0

- diagram-canvas (`DE3-L7` / `REQ-R7-35`): centre inner content horizontally
  inside `forcedSize`- and `run.stretch`-widened non-inheriting expanded zones
  and nested sub-zones (`seatBox`), preserving `packedSizes`, header-floor-only
  zones, `stage_columns: "inherit"` axes, `v1` byte identity, and `F-4`
  `subtreeMemo` cache parity.
- diagram-core & diagram-canvas: refuse `align: "stretch"` on column stacks
  containing leaf cards at both `validateLayoutHintsV2` and `layoutScene` /
  `layoutMeasured`, and guarantee every `status: "refused"` layout result
  carries at least one `Diagnostic` alongside `refusals`.
- Bump `@sentropic/diagram-core` to `0.7.0` and `@sentropic/diagram-canvas` to
  `0.9.0` with exact workspace pins in `diagram-canvas`,
  `design-system-elements`, `design-system-svelte`, `design-system-vue`, and
  `diagram-codecs` plus `package-lock.json`.

## @sentropic/design-system-svelte 0.49.0 — Survey v2 questionnaire (S-3b)

- **S-3b (PR #349)**: upgrade the keynote survey kit to `SurveyDefinition` v2 (`schemaVersion: 1 | 2`, backwards-compatible with v1) with `entry` framing (`enterprise | personal | both`, `fast` / `deep` modes), `themes`, question tiers (`core`, `deep`, `closing`), `ai_effect` question type (`DEFAULT_AI_EFFECT_OPTIONS`, `DEFAULT_AI_EFFECT_NEUTRAL_ID`, `DEFAULT_AI_EFFECT_NON_SUBSTANTIVE`, `resolveAiEffectOptions`), scoped answers (`ScopedAnswerValue`, `isScopedAnswerValue`), and `fromKeynoteQuestionnaire` v2 support (`keynote-poll/questionnaires@2`).
- **S-3b (`LikertScale`, `SurveyQuestionCard`, `SurveyForm`, `Textarea`, `survey-flow`, `survey-storage`)**: add `scaleKind="bipolar"` with neutral midpoint (`neutralOptionId`), symmetric step badges (`−−`, `−`, `0`, `+`, `++`), and visually separated `nonSubstantive` option (`"I don't know"`) inside one `radiogroup`; add per-question `contextual` orientation toggle on `SurveyQuestionCard`; implement two-screen entry framing, `deep_themes` milestone, dual-answer side-by-side `both` mode, `ai_effect` rendering, optional closing `Textarea` with character counter, `aria-describedby` linking (`errorText` / `helperText`) on `Textarea`, 30 min v2 draft persistence, and magic-link return / validation hardening.
- Align `@sentropic/design-system-svelte` `0.49.0` pins in `dataviz-svelte`, `artifact-shell`, and `apps/docs` (keeping `@sentropic/diagram-canvas` `0.8.0`), regenerate lockfile and `component-index` artifacts, and update `docs/graph-dataviz-m1-provenance.json`.

## Unreleased — @sentropic/diagram-canvas 0.8.0 (focus-bridge subpath)

- diagram-canvas: publish `@sentropic/diagram-canvas/focus-bridge` subpath
  re-exporting `validateSceneDocument`, `layoutScene`, `renderProcessTable`,
  `shippedSceneRegistry`, `shippedSceneBindings` and scene types without DOM
  or side effects.
- design-system-elements: switch Focus dossier diagram imports to
  `@sentropic/diagram-canvas/focus-bridge`.
- Bump `@sentropic/diagram-canvas` to `0.8.0` and update exact pins in
  `design-system-elements`, `design-system-svelte`, `design-system-vue`, and
  `diagram-codecs` plus `package-lock.json`.

## @sentropic/design-system-svelte 0.48.0 — Survey kit (S-1..S-4)

- **S-1 (PR #347)**: add `LikertScale` (4–7 steps, `@container` auto/stacked/horizontal layout, `aria-describedby` poles); add `card` variant (`>= 48 px` touch targets), `columns={2}` / `horizontal` `@container (min-width: 520px)` layout, `$bindable` `value`, validation/error wiring (`description`, `required`, `invalid`, `errorText`) to `Radio`/`RadioGroup` and `Checkbox`/`CheckboxGroup`, plus `exclusiveValues`, `minSelections`, `maxSelections` and live status region on `CheckboxGroup`.
- **S-2 (PR #348)**: add `SurveyQuestionCard`, `SurveyNav` (with explicit partial-submit confirmation `Modal` and `>= 44 px` controls), and `SurveyPrivacyNotice` (`auto` / `card` / `collapsible`, `sticky` side card); add `Stepper` `compactMobile` (`< 25rem` container query) and `Input` `aria-describedby` linking for `helperText` / `errorText`.
- **S-3 (PR #345)**: add `SurveyForm` and `survey-types`, `survey-storage`, `survey-flow` helpers (`fromKeynoteQuestionnaire`, `shuffleSurveyOptions`, salted `hashSurveyEmail`, 30 min draft TTL, 24 h explicit offline submission queue, magic-link flow without draft resume bypass, optional passkey prompt).
- **S-4 (PR #346)**: add `SurveyResults` and `survey-results-model` (16:9 projection/standard SSE snapshot room view, client privacy thresholds `minCellSize = 5`, `minSegmentSize = 10`, `lowNThreshold = 120`, `ForceGraph` co-response network, segmented `BarChart` / `Table` breakdowns); add `BarChart` `labelPlacement` (`"auto" | "margin" | "after-value" | "inside-bar" | "above-bar"`) and `labelFontSize`; add `GraphLegend` `size` (`"sm" | "md" | "lg"`), `variant` (`"overlay" | "inline"`), and typed edge colours.
- Align `@sentropic/design-system-svelte` `0.48.0` pins in `dataviz-svelte`, `artifact-shell`, and `apps/docs`, align `theme-devmtl` `tokens`/`themes` `0.17.0` pins with its committed `devmtl.css`, regenerate lockfile and `component-index` artifacts, and update `docs/graph-dataviz-m1-provenance.json`.

## Unreleased — DE-3 Milestone 1 (DE3-L1a, DE3-L2a)

- diagram-canvas, Svelte and Vue `DiagramSceneFigure`: suppress auto-generated
  link legend when a scene already carries a visible authored `form: "legend"`
  node (`data-authored-legend=""`), and pre-reserve scene legend rectangles in
  label clearance (`DE3-L1a`).
- tokens and themes: add `diagramScene.linkStroke` (`semantic.text.primary` /
  `#0f172a` light, `oklch(96% 0.005 250)` dark) and raise default `r7`
  `linkStrokeWidth` / `linkRelatedStrokeWidth` from `2.5px` / `3px` to `3.5px`
  across regenerated theme CSS (`sent-tech`, `entropic`, `forge`); keep
  `emphasis` at `3.5px` (`D-DE3-1` open) (`DE3-L2a`).
- diagram-canvas, diagram-codecs, design-system-elements, Svelte and Vue
  `DiagramSceneFigure`: align `r7` resting link strokes, `<marker>` fills,
  legend swatches, rendered bounds and draw.io `r7` export to `linkStroke` and
  `3.5px` while preserving `process@1` (`2.5px`, `edgeStroke`) and `v1`
  byte-identity (`DE3-L2a`).
- Bumped minors for changed defaults and pins: `tokens` `0.17.0`, `themes`
  `0.17.0`, `diagram-canvas` `0.7.0`, `diagram-codecs` `0.2.0`,
  `design-system-elements` `0.5.0`, `design-system-svelte` `0.47.0` (above
  PR #350's `0.46.1` Stepper patch), `design-system-vue` `0.43.0-next.0`.

## @sentropic/design-system-svelte 0.46.1 — Stepper horizontal alignment fix

- Stepper: centre horizontal step connectors on the step bubbles and join the
  last step cleanly (PR #344).

## Unreleased — DC-2c.1

- diagram-core: additive relation refinements, authored flow types, validation,
  deterministic indexing and process-mapping fixtures.
- diagram-canvas: ordered parallel routes, fold/fan-out/obstructed bundles,
  arrow and badge placement, one-pass repair, flow-aware cache keys and a pure
  shared interaction/static-mark model.
- tokens: frozen flow geometry and contrast-tested colours in shipped modes.
- Svelte and Vue DiagramSceneFigure: badges, hover/focus/selection, scenario navigator,
  keyboard, controlled props, focus repair and token-sized targets.
- Both hosts pass a shared case table, normalized DOM comparison, SSR and
  interaction budgets. Controlled proposals wait for props before updating
  readouts, announcements or filters; plain links retain their scenario-filter
  appearance. Compatibility layout and label diagnosis refuse invalid flows.
- Animated direction, owned state and detail controls follow in DC-2c.2.
- Planned package minors: tokens/themes 0.14.0, diagram-canvas 0.2.0 and Svelte 0.41.0.
# 0.41.0-next.2 — Vue V8 review corrections

- Guard Vue and dataviz publication on npm dependency and peer availability;
  include rich-text and the V8 subpaths in packed-consumer checks.
- Restore Composer capture-phase key interception, attribute forwarding,
  accessible tooltips, optional editor peers and the DS Icon token contract.
- Reject VNode/component content props in favor of the documented named slots;
  see `packages/components-vue/bench/CONTRACT-CHANGES.md` for migration examples.
- Share WebFrame with dataviz-vue and preserve `.once` and merged listeners.
- Pin rich-text 0.1.1 so published optional editor/collaboration peers reach
  consumers; verify registry-resolved tarball installs without those peers.
- Preserve Svelte fold-toggle SVG attributes while composing DS Icon, initialize
  initially open Modal/Drawer, and retain caller dialog labels and scrolling.
- Reject missing or duplicate ancestor/descendant attribute forwarding and cover
  full-profile paragraph edits and synthetic trailing paragraphs in native Vapor.
