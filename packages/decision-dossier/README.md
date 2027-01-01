# Sentropic decision dossier

`@sentropic/decision-dossier` 2.0.0 builds one offline HTML page from one JSON envelope. The package ships prebuilt Node and browser Svelte renderers and has zero runtime dependencies. Use Node 22.12 or later.

## Input

Use the DS JSON render envelope with contract `"2.0"` and one A2UI v0.9.1 component object under `root`. See the schema, generated field reference and complete fictional greenhouse example. [Schema](DecisionDossier.v2.json) · [Fields](FIELDS.md) · [Greenhouse](example/greenhouse.json)

The native document extends the DS `DossierDocument` with block kinds, stable anchors and component data for visuals. Engram is the home of the semantic document format. Its schema is temporarily maintained in this package under a versioned neutral identifier. Focus on the h2a side is the authoring manual. The 2.0 envelope requires native input when migrating from contract 1.x. [Semantic schema](dossier.document.json)

Context, questions, options and annexes can each carry visuals. `DiagramView` renders Simple, ArchiMate and Atlas drawings. A drawing can contain a single card or several cards without links. Zones with children can be folded. See the field reference for drawing capacity and warning thresholds. Unknown visual components return `component-unavailable`. The envelope contains only data, and the component escapes authored text. Structural errors refuse the document. Suggested text lengths and arrow-label word counts produce warnings. DiagramView geometry limits and both byte budgets are enforced.

For an `Image`, set `src` to a relative path such as `screenshots/reservoir.png` or a raster base64 data URL. The file extension or data URL declares the media type. Check and build validate the raster header and byte limit, including the frame header for JPEGs. The resolved file, including any symbolic links, must stay inside the image directory. Build embeds the bytes so the page works offline. The envelope budget counts UTF-8 bytes in the minified JSON after embedding.

Use `{ kind: "diagram", id, title, alt, scene }` for a full Diagram Core document. The native scene viewer uses its `sentropic:diagram-presentation` and `sentropic:ds-layout-hints` extensions. Build produces a wide drawing and a phone drawing. A media query selects the phone drawing at widths up to 600 CSS pixels. It is the same drawing, with card icons, nested zones and labelled arrows, composed at screen width instead of scaled down. Text wraps and the drawing grows in height. On a 360-pixel screen, card titles are at least 14 CSS pixels, body text and kickers at least 12, and link labels at least 11. A label without room on its link becomes a number explained under the drawing. Sequence, process, data flow, state and ERD notations keep their portrait layout, scaled to the column; check warns with `phone-text-size` when their text falls below 11 pixels. The context drawings come before the context text on every screen. The drawing toolbar displays zoom as a percentage of fit. With the drawing focused, use `0` to fit it or `1` for actual size.

To fold zones when the page opens, list them in `collapsed`, beside `scene`. Use the occurrence id `occurrence:e.NAME` for a container `entity:NAME`, or the card id in a `DiagramView`. List the outer zones and their inner zones to let readers open the drawing one level at a time. Links to hidden cards end on the folded zone. The page without scripts shows this starting state, without fold controls. Check refuses an id that is not a zone with cards, and its message lists the available zones.

```json
{ "id": "map", "kind": "diagram", "title": "…", "alt": "…",
  "collapsed": ["occurrence:e.orchard", "occurrence:e.tools"], "scene": {} }
```

Phone rows seat two cards across, in the order the author lists them: `rootOrder`, `ordering`, `grouping` and grid bands in the layout hints, then the order of the entities or cards in the document. Their position on the wide drawing does not count. An open zone with several cards takes a full row, while zones containing one card each can share a row. A single card at the end, or just before an open zone, takes the full width. For control over the phone arrangement, supply a `phoneScene` alongside `scene` on a native visual or inside `data` on a `DiagramView`. Both scenes go through the same validation. Check composes the phone drawing in every fold state a reader can reach by opening and closing zones, up to 600 states per drawing. Beyond that bound, the `phone-fold-states` warning says how many states were checked. It refuses text below the reading floor (`phone-text-size`), cards stacked where two fit across (`phone-columns`), a drawing wider than the screen (`phone-width`) a link without a free path (`link-unrouted`), a link number that would cover a card (`label-unseated`) and a link whose end the drawing does not show (`link-endpoint`). Rows first move apart to make room. On the page, a link that still has no room is listed in the legend. Build reports `drawing-geometry` with the visual ID and variant if a card escapes its frame or a connector label lies outside the drawing or farther than 24 drawing units from its line without a leader.

## Reading the standalone page

Build renders the title, prose, pipe tables, options, recommendations and drawings to HTML and SVG in Node. Static content works offline with scripts disabled. The page uses the system colour scheme unless the build specifies light or dark. In body text, write a link as `[Read the plan](https://example.org/plan)`. Link addresses must use absolute HTTPS URLs without credentials. Use a header, a `| --- | --- |` divider and one line per table row. On phones, each row stacks its cells with their column labels. Text, link labels and cells use the component’s usual escaping rules. Raw HTML appears as text.

The browser attaches controls after first paint. Zoom, pan and full screen work on the SVG already on the page. Folding a group recalculates only that drawing. The answer controls keep the reader’s draft in browser storage by dossier `ref` and `round`, merge concurrent tabs field by field, and support local notes and YAML copy. If a question’s wording or options change within the same round, its stored choice is dropped while typed notes are kept. When storage is unavailable, the page warns that the draft is not saved and asks for confirmation before leaving with unsaved input; read-only pages save and ask nothing. The complete HTML, including both drawing variants, must fit within 2,250,000 bytes.

## Commands

```sh
decision-dossier check dossier.json
decision-dossier build dossier.json dossier.html --locale en --color-scheme system --theme sent-tech
decision-dossier verify dossier.html

decision-dossier build - - --images ./assets < dossier.json > dossier.html
```

Use `-` as the input filename for stdin. With `build INPUT -`, stdout carries HTML on success. All other results are JSON on stdout. Human-readable diagnostics go to stderr. Refusals and warnings are separate arrays. Each diagnostic includes `code`, RFC 6901 `path`, `message`, `severity`, `source` and `detail.blockId`.

- `0` means the input was accepted.
- `1` means the input was refused. Unreadable JSON, including malformed JSON and invalid UTF-8, returns `invalid-json` with this status.
- `2` means wrong usage or an I/O error such as a file that could not be opened or written.

Check and build resolve relative image paths from the input JSON file’s directory. Use `--images DIR` to override it. For stdin, supply `--images DIR` whenever the JSON refers to image files.

Build options are supplied by the host. Defaults are `locale: "en"`, `colorScheme: "system"` and `theme: "sent-tech"`. French controls use `"fr"`. Colour scheme can also be `"light"` or `"dark"`. Use `--read-only` or `{ readOnly: true }` to hide choices, note fields and answer actions.

## Node API

```js
import { check, build, verify, schema } from "@sentropic/decision-dossier";
import { verify as verifyOnly } from "@sentropic/decision-dossier/verify";
```

The same entry points support `require()` on Node 22.12 and later. Type declarations are included.

- `check(envelope, options?)` resolves to `{ ok, refusals, warnings }`.
- `build(envelope, options?)` resolves to HTML. A refusal rejects with `DossierError` and its structured `result`. `buildResult` also returns the build warnings. Pass `{ imageBaseDir: "/path/to/assets" }` to check or build an envelope with relative image paths.
- `verify(html)` takes UTF-8 bytes or a string. It returns the diagnostic result synchronously, with a manifest on success. The `/verify` entry runs offline with Node built-ins and reads neither the renderer nor the validation bundle.
- `schema` is the generated render-envelope JSON Schema. Consumers can also use the `/schema.json` and `/document.schema.json` exports.

## Experimental Pages host

A standalone dossier keeps its question and general notes, copyable YAML and theme switch. It sends nothing on its own. The experimental host protocol switches the answer action to **Propose** after a handshake. Each context, question, option, annex and visual exposes its semantic ID in `data-anchor-id`, its kind in `data-anchor-kind` and a short label in `data-anchor-label`. The DOM ID retains the `dossier-block-` prefix for fragment links. Hosts can attach threads to every anchor, including in read-only mode.

1. The reader embeds the publication at its own HTTP(S) origin. The trusted Pages script installs `installDecisionRelay(parentOrigin)` from `@sentropic/decision-dossier/relay` in the frame. Supply the exact reader origin from host configuration. The reader starts the handshake by posting the literal `pages.decision.v1` to the exact frame origin with one transferred `MessagePort`. The relay accepts the first trusted greeting from its configured parent and sends the JSON string `{"type":"ready"}` over that port.
2. The component emits bubbling, composed `st-intent` events with `{ event: "intent", name, target, context }`. The relay forwards the following two intents as UTF-8 JSON text over the private port. Messages over 65,536 bytes report `too_large`.

   | Name | Target | Context | Port message |
   | --- | --- | --- | --- |
   | `propose` | `root` | `{ref, round, answers: [{question, option, note}], note}` | `{type: "propose", ref, round, answers, note}` |
   | `comment` | Block ID | `{block}` | `{type: "comment", block}` |

   A proposal contains every question once, with `option: null` for open questions. The host binds `ref` and `round` to the current publication from its trusted source. Choosing, clearing and editing stay inside the frame. A comment intent opens the host’s editor.
3. The reader validates a proposal against the trusted publication data and requires a recent genuine gesture. The host uses trusted question and option labels and displays the notes as text for review. A separate host confirmation acts on the frozen review snapshot. The host is responsible for owner authorization, the publication version, storage and upstream delivery through Pages and Cluster Mesh. The frame carries no credentials and makes no network requests for this exchange.
4. The reader returns `{type: "state", proposal, state, marks: [], reason?}` as JSON text. `proposal` is the 1-based number of the forwarded proposal on that port. The frame shows state only for the latest proposal. The reference host exposes `state(snapshot, state, marks?, reason?)`. Decision states, refusal reasons and delivery marks have English and French labels. Delivery state comes from the host.

`@sentropic/decision-dossier/host` exports `listBlocks(document, locale?)`, `createDecisionReview(document, { takeGesture, readOnly? })` and the browser reference `connectDecisionFrame(frame, frameOrigin, document, { takeGesture, readOnly?, onMessage })`. Run `check` on the envelope and pass `envelope.root.document`. The helpers check the contract shape and review identifiers and throw an error with code `invalid-dossier-document` for incompatible documents. Bind after the frame loads and close the reference when removing or replacing the frame. Supply a `takeGesture` callback that consumes one recent trusted gesture associated with that frame.

Only valid comment and proposal intents use the gesture. A proposal without a choice returns `{ type: "refused", code: "nothing_chosen" }`. Open questions and their notes may accompany a choice. Each accepted snapshot can be confirmed or cancelled once. Server-side authorization and publication checks still apply at submission. Missing host callbacks produce `invalid-dossier-host-options`.

Build places one `pages-decision-v1` meta tag immediately after the charset. Its content is unpadded base64url JSON from the same document that the reader sees. Set `round` in the document. A question’s optional `askAgain: true` is carried verbatim into the declaration. The proposal contains only identifiers and notes. IDs that differ only by case are refused. Compatibility warnings start above 300 characters in a declaration text, 20 questions, 12 options in a single question or 32 KiB of declaration JSON. The dossier still displays when these limits warn, and its answers may not leave from Pages.

Generate a self-contained French demo with `npm run demo --workspace @sentropic/decision-dossier -- /path/to/hosted-demo.html`. The demo simulates the reader in the same file. Try an option, **Proposer**, **Simuler l’envoi** and **État suivant**. The host also opens a local comment editor for any block. Use `decision-dossier verify` on dossier build output.

## Manifest

The manifest records the format, module and exact DS package versions, the native component, a SHA-256 digest of the page without its manifest and a SHA-256 source digest of the JSON-serialized envelope **after** image embedding. The verifier recomputes the source digest and compares the declaration against the embedded envelope. Verification checks the digests and the prebuilt renderer fingerprints. Anyone who can rewrite the page and recompute the digest can forge a manifest.

Verification reports `unsupported-renderer-version` when the manifest names a different module release or DS dependency version. Use the verifier that shipped with the release named in the manifest. The version check runs before the content integrity check, which reports `content-digest-mismatch` for changed content. Other codes include `missing-manifest`, `foreign-page`, `truncated-page`, `duplicate-manifest` and `unsupported-format-version`. The browser-based accent-bar audit runs separately in the module browser test.

## Development

From the design-system workspace, run `npm run build --workspace @sentropic/decision-dossier` to generate the renderer, validator, JSON Schema and field reference. Run `npm run check --workspace @sentropic/decision-dossier` to detect stale outputs. `npm test --workspace @sentropic/decision-dossier` runs the package unit tests. The browser suite uses `PAGES_TEST_CHROMIUM` and the built `packages/skills` CLI. Run `npm run test:static --workspace @sentropic/decision-dossier` for the static acceptance gate. It checks content without scripts, drawing labels, toolbar fit and overflow at 320, 360, 390 and 412 pixels. At 390 pixels it checks the median of five first-contentful-paint measurements at normal CPU speed and 4× slowdown. It also checks that attaching controls keeps the original SVG, preserves keyboard focus and input made during a three-second delay, and keeps layout shift below 0.01.

The package is licensed under Apache-2.0. The archive includes `LICENSE.THIRD-PARTY.md` for the third-party code and data in the bundled renderer and validator. Regenerate the notice with `npm run notices:generate` after changing bundled dependencies.
