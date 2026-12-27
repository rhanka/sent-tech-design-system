# @sentropic/design-system-elements

JSON-render standard, lots L2/L6: thin Svelte custom-element wrappers over the
catalogue components of the sentropic design system. One ESM browser bundle
registers four elements (lot L6 imposes the Focus renderer defaults
F-R0–F-R7 on the dossier engine chunk; see below):

| Element | Catalogue component | Engine chunk (§6.6) |
| --- | --- | --- |
| `<st-bar-chart>` | `BarChart` | none — in the core chunk |
| `<st-bpmn-canvas>` | `BpmnCanvas` | `chunks/bpmn-canvas-*.js` validates F1, then `chunks/bpmn-mount-*.js` loads the view |
| `<st-decision-dossier>` | `DecisionDossier` | `chunks/focus-renderer-*.js` (lazy, first mount) |
| `<st-time-series-chart>` | `TimeSeriesChart` | none — in the core chunk |

Each wrapper: shadow DOM `open`, envelope validation through the L1
validator, the §4.5 error panel on refusal (never a blank element), props
mapping to the underlying component, and component callbacks translated to
§4.6 `st-intent` events. Every component in the bundle is compiled with
`css: "injected"` (§6.2 known risk: styles ship inside the chunk).

## Login screen

Import `@sentropic/design-system-elements/login` in your external JavaScript
entry to register `<st-login-screen>`. Serve these two files from the page's
origin with the `text/css` content type.

| Package export | Example public URL |
| --- | --- |
| `@sentropic/design-system-themes/css/sent-tech.css` | `/assets/sent-tech.css` |
| `@sentropic/design-system-elements/login.css` | `/assets/login.css` |

```html
<link rel="stylesheet" href="/assets/sent-tech.css">
<script type="module" src="/assets/app.js"></script>
<st-login-screen data-st-theme="sent-tech" locale="en"
  stylesheet-href="/assets/login.css"></st-login-screen>
```

```js
// app.js
import "@sentropic/design-system-elements/login";

const login = document.querySelector("st-login-screen");
login.addEventListener("st-passkey", () => startPasskey());
login.addEventListener("st-provider", event => startProvider(event.detail.id));
```

The document theme supplies the tokens. The element adopts the bundled CSS
inside its shadow root. Where constructable sheets are unavailable, it links
the same CSS in the shadow root using `stylesheet-href`. Omitted, invalid
or cross-origin URLs fall back to `/login.css` on the page's origin.
Both paths work with `style-src 'self'` and `script-src 'self'`.

Serve the CSS files before your SPA catch-all route. If the fallback URL
returns `index.html` instead of `text/css`, the browser rejects the sheet
and the login screen appears unstyled, even if the response status is 200.

See the [standalone elements packaging contract](https://github.com/rhanka/sent-tech-design-system/blob/main/packages/elements/docs/packaging-contract.md)
for the rules covering login and future entries such as `/chat-code`.

## Offline ontology explorer

The Node-only `./explorer-static` entry reads `ontology-explorer@1`.
Use `format: "m3"` for the validated lineage profile, nested bands,
refinement, field docks and grouped routes. The index and ledger retain
records outside the drawing window. ERD views are separate from this drawing.

```js
import { prepareExplorer, renderEntityCard, renderHoverCard }
  from "@sentropic/design-system-elements/explorer-static";

const plan = prepareExplorer(document, { scope: "catalogue", gaps });
const archive = plan.render().html;
const control = plan.render("control").html;
const preview = plan.render("preview").html;
const card = renderEntityCard(document, entityId, { rail: true });
const description = renderHoverCard(payload);
```

### Static workspace

Use `prepareExplorerShell` for the M4 lineage workspace. The archive has
local record links, a permanent index for browser Find and a complete
ledger. The frame control has native level filters and no links. Both have
zero script bytes. The two rails collapse independently. The inspector
shows the initial selection. Following a record link keeps that selection
and jumps to the article, even with both rails shut.

```js
import { prepareExplorerShell, renderExplorerPage }
  from "@sentropic/design-system-elements/explorer-static";

const a = prepareExplorerShell(document, {
  slot: "first", locale: "en", selection: { entityId }, leftCollapsed: true,
});
const b = prepareExplorerShell(document, {
  slot: "second", locale: "fr", rightCollapsed: true, headerOnly: true,
});
const two = renderExplorerPage([a.part, b.part]).html;
const frame = prepareExplorerShell(document, { control: true }).render().html;
```

Combine only intact parts from the generator, with distinct slots or scopes
and one delivery mode. The compositor writes one main landmark and one CSP
style hash. Labels support English and French. Authored content keeps its
original language. `headerOnly` omits drawing rows while retaining the full
tables. Set `query` at build time to include a result list. The search uses
labels and explicit search terms. `plan.matches.total` counts all matches
before the 50-entry cap. `plan.tree` includes hidden and folded members.

The build checks the used declarations from the compiled Sent-Tech theme.
Shell outlines use the interactive border role. The compiled theme still
fails the graphics threshold on SVG outlines, so the workspace retains
the verified fallback colors. Run `node --test scripts/explorer-theme.test.mjs`
and `node tests/browser/explorer-shell.mjs` from this package after building.
The browser check accepts an existing output directory and uses Chromium
and Poppler to compare the full and reduced styles, check keyboard order
and Find, and extract printed records with the disclosures closed.

### Interactive lineage exports

Use `renderExplorerDelivery` with the same lineage, gap manifest and optional
evidence as the workspace. Supply a drawable lineage. Use the static shell
to read diagnostics for empty or rejected inputs.

```js
import { writeFileSync } from "node:fs";
import { renderExplorerDelivery }
  from "@sentropic/design-system-elements/explorer-static";

const options = { gaps, gapManifest, evidence, headerOnly: true };
for (const mode of ["preview", "module"]) {
  const page = renderExplorerDelivery(document, mode, options);
  writeFileSync(mode + ".html", page.html);
  writeFileSync(mode + ".json", JSON.stringify(page.manifest, null, 2));
  for (const asset of page.assets) writeFileSync(asset.name, asset.body);
}
```

Open the preview by itself. It inherits script authorization from its
host and pins the embedded stylesheet. Serve the module page and both
assets from the same HTTP origin with JavaScript and CSS MIME types.
Keep the exact bytes and filenames for SHA-384 integrity checks.
The manifest records the policy, prepared source, theme and per-part
UTF-8 sizes, gzip-9 sizes and SHA-256 hashes. HTML size includes embedded
assets only. Blocked scripts leave native filters, record tables and
source disclosures available.

Press Ctrl or Command + K to search labels and search terms. The count
includes results beyond the first 50. Use the arrows, Home and End to
move between results and Enter or Space to inspect one. Brackets toggle
the directory and inspector. Follow a neighbour, open Sources, then use
Back to inspector and Return. Escape dismisses the description before
clearing selection and search. Step controls share Fit, Read and Magnify
with the native size controls.

The compact script and external module use one reviewed closure.
`scripts/check-explorer-js.mjs --pack` checks both language goals, the
expression allowlist, the independent byte pin and the packaged entry.
Run `node tests/browser/explorer-delivery.mjs` after the Node build for
the local browser checks. Provide a capture directory as its argument
to save the pages, manifests and screenshots. The targeted
`explorer-delivery.test.ts` test writes the synthetic size series when
`EXPLORER_SERIES` points to that directory. Local checks leave transport
qualification and host capacity to the operator.

### Citations and optional evidence

The shell lists sources in each full record and ledger row. Archive numbers
jump to the matching entry and back. In a control each number opens a native
disclosure. Both forms keep addresses inert and print the evidence in Chromium.
Pass the same optional `evidence` to `renderEntityCard` or render a single owner.

```js
import { prepareExplorerShell, renderCitationsBlock, validateExplorerEvidence }
  from "@sentropic/design-system-elements/explorer-static";

const owner = { view: "lineage", kind: "entity", id: entityId };
const evidence = {
  version: "1.0", sources, citations,
  bindings: [{ owner, section: "provenance", index: 0, citationIds: [citationId] }],
};
const check = validateExplorerEvidence(document, evidence);
if (!check.ok) throw new Error(check.path + " " + check.message);
const shell = prepareExplorerShell(document, { evidence });
const block = renderCitationsBlock(document, owner, { scope: "source-list", evidence });
```

Use citation-core's `SourceProvenance[]` and `ResolvedCitation[]` with opaque
IDs. The zero-based index addresses the original array before recovery.
Bind `provenance` on entities, lineage links and ERD relationships, then
`slideRefs` and `workbookRefs` on entities. Use the ERD view ID as `view`
for that view's members. The strict check covers the attachment. Check the
document separately. Static export retains plain references and reports
invalid enrichment in diagnostics. Blocked addresses never become opens.
The attachment accepts up to 1,024 code points per identifier and 16,384
per display string. The synthetic example lives in `scripts/explorer-citations.mjs`.

In a DOM host import `captureCitationAnchor(root, target, version)` and
`resolveCitationAnchor(root, key, version)` from
`@sentropic/design-system-elements/explorer-review`. Pass a single instance
as the root and its revision as the version. Capture returns an encoded key
or null. Plain references have no durable anchor. A repeated citation ID on
the same owner uses the source revision and original position to distinguish
occurrences. Resolution requires a unique explicit anchor and returns
`status: "orphan"` when it disappears. The static file ships no review code.

### Legacy exports and shared projection options

Flat legacy documents keep the pinned `m1` writer. Declared level numbers,
optional lanes, nested bands, default folds or refinement select M3
automatically. Set `format` explicitly for reproducible exports. M3 derives
a scope from the document and host `slot` (default `"0"`). Supply distinct
slots or explicit scopes for repeated instances.

Pass `collapsedBands` and `collapsedEntities` as arrays of source IDs.
Omitting the band selection inherits `defaultCollapsed`. A lane with
`optional: true` starts hidden. The native checkbox switches between the
two prepared drawings and their ledger entries without scripts or CSS
`:has()`. The alternate drawing has no focusable cards or card links.
Use the shared index to reach its records. An explicit `shownLevels` list
selects a single projection without a checkbox. Use `[]` to hide all optional
levels or `[8]` to show level 8 with its own static card links.
The ledger gives link dispositions and
counts in each state. The immutable `plan.figure` exposes geometry, ordered
paint and hit bytes. The M3 manifest pins their sizes and SHA-256 digests.

For a stored companion, pass both `gaps: { contract, gaps }` and the
independent `gapManifest: { documentSha256, contract }` saved with the source.
Keep the header outside the closed document. See the
[synthetic producer](scripts/explorer-companion.mjs) and
[validation rules](../diagram-core/README.md#ontology-explorer-input).
The returned `plan.manifest` records the source and schema digests and accepted
contract. Inspect `plan.diagnostics` for the original source pointers.

Cards group declarations by status. The pane lists every scope, level,
basis and source. Red breaks indicate uncovered targets, dots indicate
partial coverage, amber hatching and a question mark identify missing
evidence, and a neutral dash indicates inapplicability. Same-level gaps stay
on their owner. The route and ledger swatch preserve the link’s match pattern.
M3 reserves space for coverage labels at the dock. M1 places numbered rows below the tracks,
including separate within-level and cross-level omissions. Accepted companions
also add a coverage key to the legend.
Trusted, in-memory examples can also use the older
`{version:"1.0", items:[{linkId, laneIds, label}]}` option.

Open the static archive
as a direct document. Its cards link to full records. The script-free
control and enhanced preview use native level radios and contain no
hrefs. In both frame variants each card is a focusable SVG button.
With scripts withheld, activating a card leaves the document in place.
Read the index, ledger and full records using native disclosures.

All modes start at Read size. Pan inside the drawing or choose Fit for
an overview. The modes share geometry and painted content. `plan.svg`
is the archive drawing and `plan.render(mode).svg` includes the wrappers
for that mode. Control and preview have byte-identical drawings.

Preview inherits script authorization from its host. When ready, click,
tap or press Enter or Space on a card or Inspect button to open its
record in the rail. Keyboard activation focuses Return. Return restores
focus to the initiating control. Source addresses remain inert.

Open [the synthetic operator file](fixtures/ontology-explorer/preview.html)
directly through the intended preview route. Follow **Preview check** and
compare the file against `fixtures/ontology-explorer/manifest.json`.
Record the observed status sequence and any errors locally. Host
compatibility requires a positive selection in that host.

After building Canvas and the Elements Node and browser entries, run
`node scripts/check-explorer-js.mjs --pack` and
`node tests/browser/explorer.mjs` from this workspace. Set `CHROME_BIN`
to a Chrome executable if Playwright's Chromium is unavailable. Pass an
existing directory as the browser script's first argument to save evidence.
Evidence runs require Poppler's `pdftotext` to verify the generated Chromium
PDFs. All browser runs check the rendered text in print mode.
For an intentional fixture change, review the controller independently,
update its pinned digest only if needed, run
`node scripts/check-explorer-js.mjs --write`, and review the regenerated
fixture and manifest before checking the packed copy. The manifest uses
pinned fflate for reproducible gzip sizes across Node builds. The native
zlib controller and core budget checks also run independently.

## Focus artifact kit

The `./focus-kit/manifest.json` export lists the fixed payload by relative
path, MIME type, byte size and SHA-256. Copy the files exposed under
`./focus-kit/<path>` next to the canonical `dossier.json` and serve
`index.html`. The SHA-256 of the manifest's canonical bytes identifies the
renderer.

Applications with their own page can import `mountDossier(host)` from
`@sentropic/design-system-elements/dossier-mount` and load
`./focus-kit/renderer/dossier.css` as an external stylesheet. Set
`data-st-theme="sent-tech"` on the host or an ancestor. Call
`mount.render(document)` with a Focus decision or report. The host emits
`st-dossier-ready` with `detail.reviewRoot` after each completed render, and
`st-intent` when an option is chosen. `mount.destroy()` removes the root and
the listeners.

For a single offline HTML file, use `assembleStandaloneDossier({ document })`
from `@sentropic/design-system-elements/focus-kit` with the canonical JSON
text. It embeds the document, stylesheet and module with a CSP based on the
inline assets' hashes.

**Required companions.** A diagram section that carries an inline `scene`
renders without companions. A source-only diagram (Mermaid `source` or
`ecosystem:` reference, no inline `scene`) is resolved by the renderer only
from the `focus-views/1` views companion built by `buildDossierViews`:
`assembleStandaloneDossier` fails fast in Node with
`DossierDiagramError: Diagram "<id>": A scene or a views companion is required`
when such a section has neither an inline scene nor a companion entry, instead
of emitting a page that fails silently at boot. Pass `manifest` (the
`focus-dossier/1` manifest) and `views` (the canonical views JSON) together.
Genuinely invalid JSON still assembles so the browser reports its usual error;
an invalid companion payload (digest mismatch, wrong contract) also assembles
and the browser names the specific companion error.

### Interactive diagrams

Each diagram section mounts the published Svelte `DiagramSceneFigure`.
Click a container to fold or unfold it and recalculate the layout. The
single-file dossier embeds the figure, layout engine and styles for offline
use, including an expanded SVG for browsers with JavaScript disabled. Print
uses the expanded SVG regardless of the on-screen fold state.

In r7 diagrams, add `text.kicker` and a description to each presentation
entry. Use `text.body` for cards and `text.subtitle` for containers. To show
a link-style legend, set `legend` in the `diagram-presentation@2` extension
(for example, `"right"` places it at the upper right).

For hosts with strict CSP, allow `data:` in `img-src` for the print image.
The one inline SVG style used by the workflow and state cards can be
allowed by hash; ERD entity cards carry their tokens as presentation
attributes, never as a style. The single-file assembler sets this
directive automatically.

```text
style-src-attr 'unsafe-hashes' 'sha256-wXq2cG6OxHVpXnhG+zCYsNqgC7yckFuExFIqRbuuMLI='
```

The build caps the three base Focus kit files (HTML shell, base JS and CSS) at
1,268 KiB raw and 331 KiB gzip combined, measured at gzip level 9. Profile
painters (`archimate@2`, `erd@1`, `process@1`/`dataflow@1`, `sequence@1`,
`state@1`) split into on-demand chunks under `./focus-kit/renderer/painters/`
with per-profile budgets; standalone offline dossiers embed only the profile
chunks required by their diagrams. A chunk that loads but does not expose the
exports its profile painter declares (a stale cache entry, a half-deployed
update) is treated as failed, so only the diagrams that need it degrade.
Dossier JSON, optional companions and their per-dossier fallback images add to
the assembled file size.

### SVG export

For print, export or another static HTML host, use the DOM-free
`renderDossierDiagramSvg` from `@sentropic/design-system-elements/diagram-svg`:

```ts
import { renderDossierDiagramSvg } from "@sentropic/design-system-elements/diagram-svg";

const { expandedSvg, foldedSvg, narrow, wide, title } = renderDossierDiagramSvg(section);
```

When the scene contains foldable containers (`foldedSvg !== expandedSvg`), pair
the folded preview with the expanded SVG in a native HTML `<details>` disclosure:

```html
<figure>
  <figcaption>${title}</figcaption>
  <details>
    <summary>Afficher les conteneurs dépliés</summary>
    <div class="diagram-expanded">${expandedSvg}</div>
  </details>
  <div class="diagram-folded">${foldedSvg}</div>
</figure>
```

Use `narrow.expandedSvg` / `narrow.foldedSvg` for viewports under 900 px wide
and `wide.expandedSvg` / `wide.foldedSvg` for a wider static layout. When the
scene has no container, `foldedSvg === expandedSvg`.

## Chat code mode

Import `@sentropic/design-system-elements/chat-code` from your external
JavaScript entry to register `st-chat-session-list`, `st-chat-thread`,
`st-chat-message`, `st-chat-tool-call`, `st-chat-terminal-output`,
`st-chat-permission-request`, `st-chat-question` and `st-chat-composer`. The module bundles no
Svelte runtime, opens no network connection and holds no authority: every user
action is a typed `CustomEvent` (bubbling, composed) and the host stays the
source of truth.

- **Properties.** Arrays and objects are JS properties only, never attributes.
  Assignments made before the module loads are replayed on upgrade.
  `element.assign({...})` sets several properties with one render;
  `element.replace({...})` applies a full snapshot, so an omitted key resets to
  its default (the thread and message use it for messages and blocks; a local
  tool or terminal expansion is kept). Types come
  from the shared `chat-code` module of the Svelte package and are re-exported.
- **Events.** `st-session-select {id}`, `st-tool-toggle {toolCallId, expanded}`,
  `st-permission-choice {approvalId, toolCallId, value}`,
  `st-question-answer {questionId, offerRevision?, actionId, kind, answers?}`, `st-draft-change {value}`,
  `st-submit {message, source}` and `st-stop`. Child events cross the thread and
  message shadow roots unchanged.
- **Permission requests.** Choices come from `choices`. A click emits one intent
  and locks the card. Only the host sets `value`. Escape never decides and
  nothing is focused automatically. A new `approvalId` or `error`, `pending` or
  `value` from the host releases the local lock. An unparseable `expiresAt`
  counts as expired. `scope` is shown under the reason.
- **Questions.** `st-chat-question` renders one CLI form: ordered `fields`
  (`single-choice`, `multiple-choice`, `text`) with opaque `fieldId` and
  `optionId`, and the authorized `actions` (exactly one `submit`, optional
  `cancel`, `decline`, `skip`). Submit emits ordered entries
  `{fieldId, type: "selection", optionIds}` or `{fieldId, type: "text", text}`
  with the ids unchanged; an unanswered optional field is omitted, and other
  actions carry no answers. Nothing is preset unless the field has a CLI
  `default`. Constraints (`required`, `minSelected`/`maxSelected`,
  `minLength`/`maxLength`) show inline errors after a submit attempt, which
  also focuses the first invalid field. Any unsupported field type or action,
  missing option, repeated id or default outside the options keeps the whole
  request read-only with a reason and "Answer on the device" (`data-fallback`
  carries the code), as does `unavailableReason`. After the intent the form
  locks until the host reports `pending`, `outcome` (`applied` or
  `uncertain`) or a refusal through `error`. A form option labelled "Always"
  is an ordinary answer, never a permission. Defaults are English; pass
  `labels` (for example `CHAT_QUESTION_LABELS_FR` from the Svelte package)
  to localize.
- **Composer.** Enter sends, Shift+Enter inserts a newline and IME composition
  never sends. Set `clearOnSubmit = false` and `preserveWhitespace = true` for a
  literal draft. Stop is enabled only while `busy`.
- **Styles (strict CSP).** Each shadow root adopts one shared constructable
  sheet. Without adoption it links `/chat-code.css` on the page origin, or the
  same-origin `stylesheet-href` attribute. Serve
  `@sentropic/design-system-elements/chat-code.css` there as `text/css`, next
  to your theme CSS. No `<style>` node or `style` attribute is emitted.
  `npm run test:chat-code-csp` checks both paths under
  `default-src 'self'; style-src 'self'; script-src 'self'`; the Chromium suite
  (`test:browser`, CI elements browser suite) runs the same check.
- **Thread.** It follows the tail only while the reader is at the bottom (and
  `autoScroll` is not `false`); "New messages" always scrolls to the tail.

## Using the elements

```html
<script type="module" src="/…/elements.js"></script>

<!-- envelope as a child data island -->
<st-bar-chart id="chart">
  <script type="application/json">{ "root": { "component": "BarChart", "id": "q1", "label": "Revenue (M€)", "data": [ { "label": "Q1", "value": 12 } ] } }</script>
</st-bar-chart>

<!-- or the envelope as a JS property -->
<script type="module">
  const chart = document.getElementById("chart");
  chart.envelope = { root: { component: "BarChart", id: "q1", data: [ { "label": "Q1", "value": 12 } ] } };
</script>
```

### Wrapper API

| Member | Channel | Meaning |
| --- | --- | --- |
| `envelope` | JS property, or the first child `<script type="application/json">` (re-read through a MutationObserver when the island is replaced) | The render envelope. No attribute ever carries data (§6.2). A malformed island reaches the validator as raw text and is refused with a diagnostic — the panel shows it. |
| `hostConfig` | JS property, or the page-level `<script type="application/json" id="st-host-config">` island | Host configuration (§6.5): `{ theme?, colorScheme?, locale?, assetBase?, bpmn?: { watermark?: { hidden?, license? } } }`. The theme id is never taken from the envelope. |
| `state` | getter | `"idle" \| "rendering" \| "rendered" \| "refused"` |
| `diagnostics` | getter | The validator's diagnostics of the last ingest (`{ code, path, message, severity, … }[]`). |
| `ready` | getter | A `Promise<void>` that settles (never rejects) the first time the element reaches `rendered` or `refused`. |

Property semantics: an `envelope` (or `hostConfig`) assigned on the element
BEFORE the custom element is defined is picked up at definition time; an
assignment after that re-renders reactively. An invalid envelope never
throws — the element enters `refused` and lists the diagnostics in the
error panel.

### `st-intent` (§4.6)

Component callbacks never escape the element (the envelope is data);
each wrapper maps them to one composed, bubbling `CustomEvent("st-intent")`
on the host element:

```ts
interface IntentDetail {
  event: "intent";
  name: "select" | "choose-option";
  target: string;             // the catalogue key / option id
  context: Record<string, unknown>;
}
```

## Callback → intent mapping (AC-L2)

### `st-bar-chart` (`BarChart`)

| Component callback | Element behaviour |
| --- | --- |
| `onSelect(key)` | `st-intent` `select`, `target = key` |
| `onSelectKey(key)` — keyboard activation | `st-intent` `select`, `target = key`; `null` key (no selected bar) dispatches nothing |
| `onHoverKeyChange(key)` | local state only — no intent (hover is not an §4.6 intent) |

### `st-time-series-chart` (`TimeSeriesChart`)

Select `TimeSeriesChart` when an MCP result reports numeric measurements over
time. Use `BarChart` for categorical measurements. Pass the data envelope
to the design-system element, which draws each series with `LineChart`.
The packaged [rendering skill](skill/SKILL.md) guides MCP tool selection.

Send a chart label and at least one series with a unique `id`, a label and
its `data` array. Each point carries `x` as whole UTC Unix epoch
milliseconds and `y` as a finite number. Timestamps must increase strictly
within each series. A timestamp may recur in different series. Normalize
source dates with a known timezone to milliseconds before calling the
renderer. The chart uses one time domain across all series and displays UTC
ISO timestamps with millisecond precision. The common `referenceLines`,
`bands` and `goalLine` use value units, with whole UTC epoch milliseconds
for any reference line on the x axis.

The element exposes the observations in an accessible table with columns for
time, series label, series ID and value. Rows sort by ascending time, with
input series order breaking ties. The series ID identifies each series even
when labels collide.
For the transcript, validate the envelope against the pinned catalogue, then
call `formatTimeSeriesMarkdown(envelope.root)` with the validated props.
It formats the same rows, escapes Markdown delimiters and fails with a
`RangeError` if the complete table exceeds 4096 UTF-8 bytes.

The package ships three temporal fixtures under `@sentropic/design-system-elements/fixtures/`.
They cover [one series](fixtures/time-series-single.json),
[sparse aligned series](fixtures/time-series-multi.json) and
[thresholds and bands](fixtures/time-series-thresholds.json).

### `st-decision-dossier` (`DecisionDossier`)

| Interaction | Element behaviour |
| --- | --- |
| option card click / keyboard activation (when enabled) | `st-intent` `choose-option`, `target = <option id>`; an option gated inert by an `interactions` entry `{ name: "choose-option", targetRef, enabled: false }` renders as an inert card and dispatches nothing |
| card click again / another card (single-selection rule) | local renderer state only: reselecting clears the card with no emission, choosing another card moves the selection with one emission; the envelope and the document are never written back |
| expand control on a long card | toggles the folded argument, emits nothing, never selects |

### Dossier renderer defaults (F-R0–F-R7, lot L6)

The `focus-renderer` chunk (`src/element/dom/engines/focus-renderer.ts` plus
its stylesheet `dossier-styles.ts`) imposes the §11.2 defaults; the author
cannot work around them:

- F-R0: no author layout property exists anywhere — a `layout` hint at
  `root` level is refused by the catalogue structure and one inside the
  document by the embedded focus schema, both with `schema-violation`
  (§4.5 panel, never a partial dossier).
- F-R1: the whole option card is the single selection control (one node
  carries both `data-option-card` and `data-option-id`).
- F-R2: card outlines are `1px solid var(--st-…)`; every colour resolves to
  a `--st-*` token and no rule exceeds 1 px (static scan in
  `tests/focus-renderer-l6.test.ts`, computed scan in
  `tests/browser/chromium-suite.mjs`).
- F-R3: selection is a light local state (1 px outline change and/or token
  tint, no layout shift); F-R7: nothing is ever preselected, not even the
  recommended option.
- F-R4: an argument over 300 characters (the option `body`, else its
  label-plus-consequence text) renders collapsed with a labelled expand
  control; shorter arguments render fully with no fold control.
- F-R5: the renderer alone picks `list` (any long option, or one or two
  options) or `grid` (three or more short options, capped at two columns),
  exposed as `data-st-layout` (`decideOptionSetLayout`).
- F-R6: annotations render as display state only — no per-option control
  besides the card (and the fold control on long cards).
- F-R7: the recommended option carries one discreet badge; an unmatched
  `recommendedAnswer` renders as question context text, never as a
  preselection.

Content parity with the owner `renderHtml` is witnessed on the
presentation-valid fixtures (`tests/focus-renderer-l6.test.ts`); inputs the
owner presentation gate refuses (long bodies, legacy documents) still render
their sections, ids and outcome from the input.

For Focus `erd@1` diagrams parsed from Mermaid `erDiagram`:
- Canonical diagrams without attribute blocks (`CUSTOMER ||--o{ ORDER : places`
  or bare entity declarations) are accepted and receive a default `id` primary
  key port per entity.
- Entities with an attribute block must declare **exactly one** `PK` field;
  composite primary keys (multiple `PK` fields on one entity) are not supported
  by `erd@1` and are explicitly refused (`erd-multiple-pk`).

### Documented evaluation lineage

Call `buildDocumentedEvalLineage(input, { sources: dossier.sources })` with a revision, typed relationship label, status, and frozen-source line locator on each edge. The builder rejects missing sources and citations outside the source's 1-based inclusive line range.

Use the resulting scene in the diagram and add `evalLineageRelationTable(projection)` to its provenance annex. Pass the projection to `mountDossier` to open the keyed legend beside the diagram. Planned relationships and comparisons appear in the annex.

### `st-bpmn-canvas` (`BpmnCanvas`)

The catalogue contract records no interactive callbacks for this component;
the element emits no intent. The canvas renders the envelope's BPMN document
(via the lazy `@sentropic/bpmn-canvas` engine); `assetBase` for its assets
comes from `hostConfig` (§6.5), never from a `data:` URI; the watermark
follows §13 (passed only in the `hostConfig` form the W4 guard accepts).

## Theme (§6.3)

The internal root carries `data-st-theme` (from `hostConfig.theme`, default
`sent-tech`) and `data-color-mode`; the theme stylesheet is adopted inside
the shadow root (`sent-tech` in the core chunk, `forge` / `entropic` as lazy
chunks). `--st-*` custom properties inherit through the shadow boundary;
the wrappers define no font of their own (the content inherits the page's).

## Build, sizes, integrity

`npm run build` runs the Node build and then the browser bundle, so
`dist/browser/`, its `sri.json` and `dist/shells/` are produced together.
`npm run build:browser` re-runs those builds. The browser SRI manifest
lists every payload file with raw, gzip and brotli sizes and a SHA-384
integrity hash. The CDN entry closure still has a 153,600-byte gzip budget.
The bundle is eval-free (§6.4: no `eval`, no `new Function` in any chunk —
enforced by `scripts/elements-browser-artifacts.test.mjs`), works mounted
under any subpath (no document-anchored preload hints), and needs no
per-chunk CSS assets.

The packaged `dist/shells/manifest.json` (exported as `./shells/manifest.json`)
lists per-component capabilities, complete HTML sizes, and SHA-256
fingerprints for the shell files, module entries and input schemas. The
limits are strictly below 960 KiB raw and at most 150 KiB gzip (fflate
level 6, mtime 0). Consumers can pin the standalone temporal schema for
FA-H9 and read the qualified module and shell files relative to the
manifest for CK-H1a. Provide the envelope through the element property
or insert a child JSON island at
`<!-- st-envelope -->` in the HTML template. Escape every `<` in the island
JSON as `\u003c` when embedding it in HTML. Keep the inline module bytes
for the shell's CSP hash, and measure the final HTML again if the host adds
data or protocol code.

A `partial` BPMN entry records the measured complete candidate and requests
the text fallback with a URL supplied by the host when available. The
chunked browser entry still supports the full canvas. See the
[EZ-1 build evidence](https://github.com/rhanka/sent-tech-design-system/blob/main/packages/elements/docs/ez-1-evidence.md)
for measurements and fixtures.

## CDN (§7)

The published tarball is served from the CDN base with the exact version
pinned — never a range, never `latest` (the version segment is bumped with
each release):

```
https://cdn.jsdelivr.net/npm/@sentropic/design-system-elements@0.26.0/dist/browser/
```

Load the entry with its integrity hash (the sha384 from
`dist/browser/sri.json`) and `crossorigin="anonymous"`:

```html
<script type="module"
  src="https://cdn.jsdelivr.net/npm/@sentropic/design-system-elements@0.26.0/dist/browser/elements.js"
  integrity="sha384-<hash from dist/browser/sri.json>"
  crossorigin="anonymous"></script>
```

Lazy chunks resolve module-relative to that base, so the whole
`dist/browser/` tree must be served, not the entry alone. SRI limit: the
entry hash above is browser-enforced; the chunk hashes in `sri.json` are the
audit pin a host or reviewer recomputes — `scripts/elements-publish-tarball.test.mjs`
is that recomputation against the tarball bytes. For the h2a consumer the
CDN is an optimisation; the inlined module remains the fallback.

Further reading:

- `docs/json-render-comparison.md` — the §6.2 comparison against
  `@json-render` (not adopted).
- `tests/browser/chromium-suite.mjs` — the offline Chromium suite: CSP rows,
  P-DATA parity, computed-style parity, lazy-chunk boundary.
- `tests/browser/focus-kit-lazy-painters.browser.test.mjs` — the eight
  mixed-profile lazy-painter scenarios: the built kit in HTTP mode and the
  standalone `file://` artifact, healthy and with a missing, throwing or
  wrong-shape painter.
- `catalog.json` / `envelope.json` — the L1 catalogue and envelope schemas
  the validator runs (A2UI v0.9.1).
