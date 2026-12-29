# Sentropic decision dossier

`@sentropic/decision-dossier` 2.0.0 builds one offline HTML page from one JSON envelope. The package ships a prebuilt Svelte renderer and has zero runtime dependencies. Use Node 22.12 or later.

## Input

Use the DS JSON render envelope with contract `"2.0"` and one A2UI v0.9.1 component object under `root`. See the schema, generated field reference and complete fictional greenhouse example. [Schema](DecisionDossier.v2.json) · [Fields](FIELDS.md) · [Greenhouse](example/greenhouse.json)

The native document extends the DS `DossierDocument` with block kinds, stable anchors and component data for visuals. Engram is the home of the semantic document format. Its schema is temporarily maintained in this package under a versioned neutral identifier. Focus on the h2a side is the authoring manual. The 2.0 envelope requires native input when migrating from contract 1.x. [Semantic schema](dossier.document.json)

Context, questions, options and annexes can each carry visuals. `DiagramView` renders foldable Simple, ArchiMate and Atlas drawings. `Image` accepts embedded raster data URLs. Other visual components return `component-unavailable`. The envelope contains only data, and the component escapes authored text. Structural errors refuse the document. Suggested text lengths and arrow-label word counts produce warnings. Diagram geometry, the envelope byte budget and the page byte budget are hard limits.

## Commands

```sh
decision-dossier check dossier.json
decision-dossier build dossier.json dossier.html --locale en --color-scheme system --theme sent-tech
decision-dossier verify dossier.html

decision-dossier build - - < dossier.json > dossier.html
```

Use `-` as the input filename for stdin. With `build INPUT -`, stdout carries HTML on success. All other results are JSON on stdout. Human-readable diagnostics go to stderr. Refusals and warnings are separate arrays. Each diagnostic includes `code`, RFC 6901 `path`, `message`, `severity`, `source` and `detail.blockId`. Exit status is 0 for accepted input, 1 for a refused document or page and 2 for wrong usage or an unreadable input or unwritable output.

Build options are supplied by the host. Defaults are `locale: "en"`, `colorScheme: "system"` and `theme: "sent-tech"`. French controls use `"fr"`. Colour scheme can also be `"light"` or `"dark"`.

## Node API

```js
import { check, build, verify, schema } from "@sentropic/decision-dossier";
import { verify as verifyOnly } from "@sentropic/decision-dossier/verify";
```

The same entry points support `require()` on Node 22.12 and later. Type declarations are included.

- `check(envelope)` resolves to `{ ok, refusals, warnings }`.
- `build(envelope, options?)` resolves to HTML. A refusal rejects with `DossierError` and its structured `result`. `buildResult` also returns the build warnings.
- `verify(html)` takes UTF-8 bytes or a string. It returns the diagnostic result synchronously, with a manifest on success. The `/verify` entry runs offline with Node built-ins and reads neither the renderer nor the validation bundle.
- `schema` is the generated render-envelope JSON Schema. Consumers can also use the `/schema.json` and `/document.schema.json` exports.

## Manifest

The manifest records the format, module and exact DS package versions, the native component, a SHA-256 digest of the page without its manifest and a SHA-256 digest of the JSON-serialized envelope. Verification checks the digests and the prebuilt renderer fingerprints. This shows whether the page was altered since build and which module release made it. It is not a signature and does not prove who made it. Anyone who can rewrite the page and recompute the digest can forge a manifest. Use a verifier from the module release that produced the page.

Verification reports distinct codes for changed content (`content-digest-mismatch`), a missing manifest (`missing-manifest`), an unrelated HTML page (`foreign-page`), a truncated page (`truncated-page`), multiple manifests (`duplicate-manifest`) and an unknown format (`unsupported-format-version`). The browser-based accent-bar audit runs separately in the module browser test.

## Development

From the design-system workspace, run `npm run build --workspace @sentropic/decision-dossier` to generate the renderer, validator, JSON Schema and field reference. Run `npm run check --workspace @sentropic/decision-dossier` to detect stale outputs. `npm test --workspace @sentropic/decision-dossier` runs the package unit tests. The browser test uses `PAGES_TEST_CHROMIUM` and the built `packages/skills` CLI.

The prebuilt renderer uses the native Svelte component. Vue Vapor and Preact Signals implementations remain separate work.
