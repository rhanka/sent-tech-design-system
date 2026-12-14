# `@sentropic/focus-preact`

**Experimental, private, `0.0.0-f1`.** The DS half of Focus lot F1: a document
that describes a decision dossier as a tree of *closed* design-system contracts,
a deterministic gate that refuses anything else, a Preact server render, Signals
islands for the two interactive widgets, and one standalone HTML file that opens
from `file://` with no registry, no compiler and no DS service.

The protocol team owns the real `ComponentSection` schema and the contract
snapshot format. The copies here are local and experimental: both schema
artifacts carry `"experimental": true` and a `note` saying so
(`generated/closed-schemas.v1.json`, `generated/component-section.v2.1.json`),
and they are validated by this package only. The frozen reference is
`scratchpad/rev/DS-FOCUS-CONTRACTS-v1.0.md`.

## Layout

```
fixtures/       dossier.demo.json + four negative dossiers (prop, slot, digest, depth)
generated/      snapshot.v1, ssr-node-entries.v1, closed-schemas.v1, component-section.v2.1, readiness.v1
scripts/        generate.mjs (artifacts), build-standalone.mjs (the builder)
src/canonical   RFC 8785 canonicalisation + sha256
src/snapshot    snapshot admission, contract and snapshot digests, witness
src/ssr-node-entries  the Node-conditioned SSR record: admission, binding, digest
src/validate    the gate: instance shape, props, slots, anchors, manifest
src/document-schema, src/json-schema   the closed schema subset
src/generate    contracts, readiness, and the five generated artifacts
src/adapters    one adapter per F1 component (Card, DataTable, Tabs, Tag, Tile)
src/render      DOM shim, VNode serialiser, SSR, CSS closure, focus.css
src/runtime     dispatch (events → local signals) and the islands entry
src/checks      the declared relational checks, browser-safe (gate and runtime)
src/implementation  the import closure behind runtimeDigest and adapterDigest
src/assets      the trusted asset inventory, resolution and byte verification
src/artifact    the standalone builder (head, CSS, islands, CSP, sizes)
src/comments    in-memory comment drafts with deterministic JSON and YAML export
```

`preact-render-to-string` is **not** in the lockfile, and this package does not
add a dependency: the server render uses a hand-written DOM shim
(`src/render/dom.ts`), the real Preact diff over it, and a deterministic
serialiser (`src/render/serialize.ts`). Same input, same bytes, no ambient state.

## The snapshot

A dossier may only name contracts that appear in an approved local snapshot. The
document and the manifest can neither supply nor extend a contract: the snapshot
is a file this package ships, generated from `packages/component-index`, and the
manifest only *references* it by id and digest.

```json
{
  "format": "ds-contract-snapshot/v1",
  "id": "sentropic.focus.preact",
  "version": "1.0.0",
  "runtimeDigest": "sha256:…",
  "contracts": [
    { "id": "Card", "adapterDigest": "sha256:…", "status": "admissible", "reason": "…",
      "propsSchema": { "type": "object", "additionalProperties": false, "…": "…" },
      "slots": [ { "name": "body", "min": 0, "max": 16, "children": ["Card", "…"], "text": true } ],
      "signals": [], "events": [],
      "contractDigest": "sha256:…" }
  ],
  "snapshotDigest": "sha256:…"
}
```

The key set is **frozen**: `format`, `id`, `version`, `runtimeDigest`, `contracts`
and `snapshotDigest`, and nothing else. h2a consumes the same format and its
`verifyContractSnapshot` strips `snapshotDigest` and requires exactly these five
keys, so an extra field here is not a local extension — it makes every snapshot
`INVALID_SNAPSHOT` for the consumer. `tests/interface-h2a.test.ts` reproduces that
rule and reads it from h2a's own source, and the local admission refuses a sixth
key (`SNAPSHOT_UNKNOWN_FIELD`).

Rules the generator and `admitSnapshot` enforce:

- `contracts` is sorted by `id`, ids are unique, and the table is non-empty
  (`SNAPSHOT_ARRAY_ORDER`, `SNAPSHOT_DUPLICATE`, `SNAPSHOT_FORMAT`).
- **Every** contractual set is emitted in §2.4 order — ascending UTF-16 ordinal
  order of each member's **JCS form**, not of the member — and admission refuses
  an unsorted one (`CONTRACT_ORDER`): `contracts`, `slots`, `slots[].children`,
  `signals`, `events`, `events[].actions` (the permissions),
  `propsSchema.required`, `propsSchema.oneOf`, `enum`, `checks`, `assetProps`
  and `assetProps[].mediaTypes`. A duplicate in any of them is refused too
  (`SNAPSHOT_DUPLICATE`, `SCHEMA_INVALID` for a repeated enum member, and a
  repeated binding is refused separately). The generator sorts, so an author may
  write `["neutral", …, "error"]`: what makes the rule hold is the sort on the
  way out, not a hand-sorted source.
- Every record is **closed**: an unknown field on the snapshot, a contract, a
  slot, a signal, an event, a check, an asset declaration or a permission is a
  refusal (`SNAPSHOT_UNKNOWN_FIELD`), and an optional declaration array that is
  present must be an array of records (`SCHEMA_INVALID`). Permissions are a
  closed grammar — `set`, `toggle`, `sort`, `filter`, `navigateAnchor`,
  `exportComments` — each with its exact field list, and an export format is
  `json` or `yaml`.
- `propsSchema` and every `slots[].children` schema are **closed**
  (`additionalProperties: false` at every level, no `Record<string, …>`, no open
  object anywhere). The gate re-checks closure instead of trusting the file
  (`SCHEMA_NOT_CLOSED`).
- A contract may not declare code: no `function`, no event payload carrying a
  callback, no remote URL (`COMPONENT_CODE_PROP_FORBIDDEN`,
  `COMPONENT_REMOTE_RESOURCE_FORBIDDEN`). Interaction is declared as an **action
  descriptor** — `{ "action": "sort", "state": "sortOrder" }` — mapped at runtime
  by trusted DS code to a local signal, in the A2UI / MCP-UI `ui://` spirit.
- Slots are bounded (`min`, `max`, a closed list of admissible children, and
  whether text is allowed).
- A slot child is `SlotChild ::= Component | String` (spec §5): a **complete
  component instance** — `kind`, `id`, `component`, the pinned
  `contractDigest`, and its `props` envelope — or a bare JSON string for text.
  There is no `{"kind":"text"}` node on the wire; generated slot schemas carry
  one branch per declared child plus a `string` branch, and a child the contract
  did not declare is refused structurally (`COMPONENT_SLOT_CHILD_UNKNOWN`).

```json
"slots": {
  "body": [
    "Adopter le kit Focus comme surface de lecture des dossiers.",
    { "kind": "component", "id": "tag-risk", "component": "Tag",
      "contractDigest": "sha256:…", "props": { "values": { "label": "Risque modéré" } } }
  ]
}
```

- `propsSchema` must accept object values only (spec §4): a union, an array or
  an enum at that position is refused (`SCHEMA_INVALID`), so the props envelope
  always has a closed object to walk.

### The Node-conditioned SSR record

`runtimeDigest` and every `adapterDigest` cover the **browser-conditioned**
closures. The server bundle runs under Node's conditions, where `preact/hooks` is
`hooks.mjs` and `@preact/signals` is `signals.mjs` — files no digest of the
snapshot describes. They are approved in a second artifact this package owns and
generates, **not** in the snapshot:

```json
{
  "format": "focus-ssr-node-entries/v1",
  "snapshotDigest": "sha256:…",
  "files": [ { "path": "node_modules/preact/hooks/dist/hooks.mjs", "digest": "sha256:…" } ],
  "recordDigest": "sha256:…"
}
```

`generated/ssr-node-entries.v1.json` holds the *difference* between the two
resolution walks of the SSR dependency closure (`BROWSER_RESOLVE_CONDITIONS` vs
`NODE_EXECUTION_CONDITIONS`), with the digests of the files a Node resolution
adds. It is admitted by `admitSsrNodeEntries` / `admitSsrNodeEntriesFor`
(`src/ssr-node-entries.ts`): the record and each entry are closed
(`{format, snapshotDigest, files, recordDigest}`, `{path, digest}`), entries are
sorted by path and unique, and `recordDigest` is JCS(record without
`recordDigest`) — an edit that is not resealed is refused
(`SNAPSHOT_DIGEST_MISMATCH`, `SNAPSHOT_UNKNOWN_FIELD`).

**The canonical set is committed through `runtimeDigest`.** §2.2 defines
`runtimeDigest` as the implementation import closure, and the runtime that
executes is not the browser walk alone: on Node the SSR bundle loads `hooks.mjs`
and `signals.mjs`. The sorted `(path, digest)` set of the record is therefore
part of `runtimeDigest`'s preimage, so the five-key v1 body itself commits to the
SSR implementation — no sixth key, nothing added to h2a's view of the format, and
h2a's approved snapshot identity now reaches the Node entries transitively
through the field it already pins. At admission
(`verifyImplementationClosure`) the digest is recomputed **over the entries the
supplied record carries**: a record of another set recomputes another
`runtimeDigest` and is refused (`IMPLEMENTATION_DIGEST_MISMATCH
/runtimeDigest`) before the renderer sees anything. A build that supplies no
record commits to the empty set and is refused the same way.

**The trust anchor, stated.** Three bindings hold the record, and none is a
signature:

- `snapshotDigest` names the ONE snapshot the record belongs to. Admission refuses
  a record whose declared digest is not the digest of the snapshot in use
  (`SNAPSHOT_REF_MISMATCH`), so a snapshot and a record are only usable **as a
  pair**.
- The snapshot's `runtimeDigest` covers the canonical set, so the pair is also the
  only pair: two independently sealed records can declare the same
  `snapshotDigest`, but only the one whose entries recompute the snapshot's
  `runtimeDigest` verifies. That closes the substitution that `snapshotDigest`
  alone could not — the committed snapshot plus a replacement record — which is
  the reachable bypass, not a tidiness issue.
- `recordDigest` seals its bytes: a changed digest, an added file or an extra key
  is refused unless it is resealed.

None of them provides *provenance*. The record has exactly the trust level of
`generated/snapshot.v1.json` and no more: both are files in this repository, both
carry a self-declared digest anyone can recompute with the same JCS rule, and an
actor able to write `generated/` can author either — including a consistent
snapshot, a matching record and a re-pinned fixture. What the bindings do close is
substitution *between* admissions: an approval that was signed off cannot be
completed or replaced by another approval's half.

**What a caller can substitute.** `BuildOptions.snapshot` accepts an alternate
snapshot (admitted again, §2.5), and `BuildOptions.nodeEntries` accepts an
alternate record **only together with it**: a record handed over without a
snapshot is refused by name, a snapshot with a record that declares another
`snapshotDigest` is refused by the closure verification, and a record whose
entries do not reproduce the snapshot's `runtimeDigest` is refused there too. A
caller may bring its own approval — never half of one, and never a different
implementation under the same identity. The renderer then executes nothing that
is absent from both approved sets with an equal digest
(`IMPLEMENTATION_CLOSURE_INCOMPLETE`, `IMPLEMENTATION_DIGEST_MISMATCH`), and the
SSR memo identity commits to the record's `recordDigest` as well as to its
entries, so a memo hit re-approves the current closure before it answers.

### Canonicalisation and how a digest is recomputed offline

Every digest in the package is `sha256:` + lowercase hex of the **RFC 8785
(JSON Canonicalization Scheme)** UTF-8 bytes of the value with its own digest
field removed:

- `contractDigest` = JCS(contract without `contractDigest`)
- `snapshotDigest` = JCS(snapshot without `snapshotDigest`)
- `recordDigest` = JCS(Node-entry record without `recordDigest`)

JCS as implemented in `src/canonical.ts`: keys sorted by UTF-16 code unit,
no insignificant whitespace, strings escaped per RFC 8785 (control characters,
`\b \t \n \f \r`, `\"` and `\\`, `\u00XX` for the rest), numbers in ECMAScript
`Number::toString` form with `-0` collapsed to `0`, and a refusal
(`JSON_NON_FINITE`, `JSON_UNSAFE_INTEGER`, `JSON_LONE_SURROGATE`) for values JCS
cannot canonicalise.

So a third party can verify a snapshot with `sha256sum` and any JCS
implementation, with no DS code in the loop:

```
snapshot.json → delete "snapshotDigest" → JCS bytes → sha256 → compare
```

`snapshotWitness(snapshot)` returns the canonical byte count, the recomputed
digest and the declared one, per contract and for the whole snapshot; the tests
pin those numbers. The current values:

| artefact | digest |
| --- | --- |
| snapshot `sentropic.focus.preact@1.0.0` | `sha256:3276c16602f52a491e597cdb757bff98c0a1ff0f60266855a94937582ee3c128` |
| `runtimeDigest` of that snapshot (closure + Node entries) | `sha256:c4bcaf4c6f265db1c7cd25ea145228fef993abc2ccae1f54862b2c8b5d9c017b` |
| `Card` | `sha256:e2649c8ae9a685ba6a295388568005f41d4c2e7d34654ca07bc1f643652af93d` |
| `DataTable` | `sha256:b60f91c7f4b8a50957559e5c430dc05ea29a74e0fa6d7d7e954528517576bd9e` |
| `Tabs` | `sha256:33df2dd2e7087e4bf3898bd0e6395d0feef19fe65319eea639f170c43d89f57e` |
| `Tag` | `sha256:958e03bb0685bfca41161467375074bde771079d4f4873c810e52fe3489e98d0` |
| `Tile` | `sha256:524a7d46daf68336af47f03fb6173c1f2caac5a8e70c5458d5fea0aef6ff9108` |
| Node-entry record `recordDigest` | `sha256:890b1b72d421d5a6c70e461909474b30c1009c902d6ce322ad11f97c56e64dd0` |

`runtimeDigest` and `adapterDigest` are **import closures**, not bundle bytes
(spec §2.2). `runtimeDigest` is the closure of `src/runtime/islands.ts` **plus
the sorted `(path, digest)` set of the Node-conditioned SSR entries** (r13);
a contract's `adapterDigest` is the closure of its adapter module plus its DS
module. A closure records every reachable module by package-relative path and
digest, and every bare package it reaches — `preact`, `preact/hooks`,
`preact/jsx-runtime`, `@preact/signals`, `lucide-preact` — by name, version,
specifier and entry digest. So a change to Preact, to Signals, to the DS
component, to a shared module or to a Node-only entry moves the digest, which is
the point: the snapshot then describes bytes that are no longer the bytes on
disk.

The exporter recomputes both before it renders or embeds anything
(`verifyImplementationClosure`): a mismatch is `IMPLEMENTATION_DIGEST_MISMATCH`
and no artifact is produced. The closure is dossier-independent by design — the
exporter bundles per dossier, so a digest over bundle bytes could not be pinned
in the snapshot. Declaration provenance (the DS index cell) is not part of the
digest; it lives in `generated/readiness.v1.json`.

**Consequence:** after editing a runtime module, an adapter, a DS component the
adapters use, or a shared module they import, run `npm run generate` and re-pin
`fixtures/*.json` and the digest table in `tests/snapshot.test.ts`. Nothing else
may move.

## Refusals

The gate returns `{ ok: false, refusals: [{ code, path, detail }] }`, sorted by
`path` then `code`, where `path` is an RFC 6901 pointer into the input and
`detail` is a stable English sentence (no clock, no locale, no environment). The
vocabulary is frozen in `src/codes.ts` — decoding, snapshot admission, closed
schema, component reference, props, slots, state/actions/events, relational
checks, anchors, bounds, artifact projection, comment drafts. A rename is a test
failure, not a silent contract change.

A few codes worth knowing: `SNAPSHOT_REF_MISMATCH` (the dossier pins a digest
that is not the approved one), `CONTRACT_ORDER` (an enum or an array is not in
the order the protocol requires, so two implementations would disagree on the
contract), `COMPONENT_PROP_UNKNOWN` / `COMPONENT_PROP_INVALID`
(closed props), `COMPONENT_CODE_PROP_FORBIDDEN` (a callback in the document),
`COMPONENT_SLOT_UNKNOWN` / `COMPONENT_SLOT_TEXT_FORBIDDEN`, `ANCHOR_COLLISION`
(ids are one global index, nested components included, refused before
resolution), `LIMIT_SECTION_DEPTH` and friends.

Host bounds (F1 profile, `HOST_LIMITS` in `src/types.ts`) are stricter than the
protocol maxima and are the ones a dossier is judged against: section depth 8,
512 component instances, props depth 8, props volume 256 KiB, slot text 4,096
characters, 64 children per slot, 1,000 items per data array.
`effectiveLimits()` clamps an embedder's table **down** to the protocol maxima,
so a host cannot raise a budget by passing its own numbers.

Admission is also bounded by the global budgets of spec §3, and the checks run
iteratively and cumulatively *before* any recursive work: decoded input bytes
(`LIMIT_INPUT_BYTES`), numeric token length (`LIMIT_NUMBER_TOKEN`), cumulative
JSON nodes (`LIMIT_NODES`), Unicode scalars per string (`LIMIT_STRING`),
properties per object (`LIMIT_PROPS_KEYS`), total `oneOf` branches across
`propsSchema`, signals and events (`SCHEMA_LIMIT_EXCEEDED`), total declared
checks, and instantiated checks over the whole render plan
(`LIMIT_INSTANTIATED_CHECKS`). An over-budget input is refused before anything
recursive runs on it. **There is no cap
on the standalone HTML size** (owner decision): the builder reports bytes, it
never refuses on size. `PROTOCOL_LIMITS.standaloneHtmlBytes` stays `null`.

## Building an artifact

```
node packages/focus-preact/scripts/build-standalone.mjs fixtures/dossier.demo.json -o out.html
```

The manifest embedded in the artifact is verified record by record (closed
fields, position, digest, order — a duplicate pair is refused, never collapsed
into a map) and its size limit applies to the **actual serialised UTF-8 bytes**
the exporter writes, not to the canonical form (`MANIFEST_SIZE_EXCEEDED`).

One file, no network, no `@import`, no `fetch`: inline CSS with the CSP hashes
computed over the exact inline bytes, `default-src 'none'`, `img-src data:`, no
`frame-ancestors`. Only the components the dossier uses are bundled, and the
client receives a **contract projection** (signals and events of the island
closure only) rather than the snapshot. The builder prints a size report split by
SSR HTML, runtime JS and CSS, raw and gzip:

```
artifact   98029 B (5 components, 2 island(s))
  ssr-html        15692 B raw     5336 B gzip
  runtime-js      62368 B raw    24284 B gzip
  css             18165 B raw     3503 B gzip
  total           98029 B raw    34044 B gzip
```

Two builds of the same dossier are byte-identical. The server render is complete
on its own: every table row, every tab panel and every anchor is in the HTML. With
JavaScript disabled the document stays readable; hydration only adds behaviour
(sort, filter, tab switching, comment drafts). State is local to the page and the
document is never mutated.

Comment drafts (owner OD3) live in memory and export on demand as JSON or as a
small deterministic YAML (hand-written emitter, no dependency). Export is a
`<pre>` on the page: nothing is written to storage, nothing leaves the document.

Every draft is accepted, verbatim: empty, whitespace-only, 1 MiB, leading and
trailing spaces, any number of them (owner decision « Toujours accepter »,
review P2-8). Nothing is trimmed and no size or count is refused. The one
bounded resource is memory, it is documented in `COMMENT_CEILING` (4 MiB of
retained text per store) and it **warns**: `add()` returns `warning` and
`overflowing` turns true, the draft is still kept. Refusal is reserved for a
structural mistake — an anchor the dossier does not declare.

The YAML emitter quotes and escapes every string, keys included, and writes
control characters as `\u00XX` (review P2-9), so a reader can never turn
comment text into a number, a boolean or a null. `tests/comments.test.ts`
round-trips the export through an independent YAML parser and asserts structural
equality with the JSON value.

Export is gesture-checked (spec §6.4): the panel buttons and the
`exportComments` action descriptor share one routine, which refuses without a
trusted user activation (`ACTION_GESTURE_REQUIRED` for the descriptor).

## Assets

A contract may declare `assetProps` (spec §7.3): a pointer into `props.values`
that must hold a closed `{assetId}` object, plus the media types it accepts.
`Tile` is the F1 example — `values.image`, `image/png` or `image/webp`.

The obligation is split on purpose:

- the **gate** resolves the id against the trusted inventory and checks the
  declared media type. It never reads or hashes bytes;
- the **exporter** verifies every byte it embeds against the inventory digest
  (`verifyAssetBytes`), then writes a `data:` URL — no path, no fetch, and
  `img-src data:` already allows it.

The inventory is a committed file, `fixtures/assets/inventory.v1.json`:

```json
{ "format": "focus-asset-inventory/v1",
  "assets": [{ "id": "summary-image", "mediaType": "image/png",
               "file": "summary-image.png", "digest": "sha256:…" }] }
```

`readAssetInventory` reads the bytes, keeps the declared digest and never
repairs it: a mismatch fails the build, it does not silently re-pin. An absent
optional asset is permitted; a present reference that does not resolve, is not a
closed `{assetId}` object, or names a media type the contract did not declare is
`COMPONENT_ASSET_INVALID`.


## Readiness of the 222 contracts

`generated/readiness.v1.json` classifies every contract of
`packages/component-index` for the Preact framework. The index has no `preact`
cell, so the `react` cell is used — `@sentropic/design-system-react` is emitted
from the Preact source of truth, which makes it the Preact cell until the index
gains the key.

| verdict | count | meaning |
| --- | --- | --- |
| admissible as-is | 94 | closed declarative props, bounded slots |
| admissible with action descriptors | 20 | code props replaced by typed actions (listed per contract) |
| needs work | 108 | incomplete Preact contract (89), no Preact contract (14), resource prop needing a typed asset or anchor reference (5) |

Eligible for a Focus document: **114**. The four F1 contracts that were written
by hand supersede their derived cells, which is why the derived-only counts are
92 / 18 / 112.

Each row also declares how much its verdict is worth, and the report counts the
two apart (`counts.evidence`): **5 `verified`** rows carry an approved Focus
contract admitted in the snapshot with a pinned `contractDigest`, and **217
`estimated`** rows are derived from the `react` contract cell. An estimate is a
migration item, never a claim that the component ships a declarative adapter
today.

## Tests

```
npm test            # vitest run --maxWorkers=2  (162 tests, 10 files)
npm run check       # tsc --noEmit
npm run test:browser  # Chromium already listening on CDP 9333
```

The unit suite covers canonicalisation against `node:crypto`, snapshot admission
and digest pinning, the gate (acceptance and refusal, including the four negative
fixtures), the anchor index, readiness, comment drafts, dispatch, and the
artifact (byte-identical rebuild, no external URL, CSP hashes, selective
bundling, sizes). `tests/conformance-r1.test.ts` holds one block per finding of
the r1 conformance review — set ordering and duplicates, the slot wire grammar,
closed records, manifest exactness, pointer proofs, fatal UTF-8, the admission
budgets and the P3 vectors. The browser check opens the real `file://` output, sorts the
table, switches tabs, exports both comment formats, asserts zero CSP violations
and zero network requests, then re-opens with JavaScript disabled and asserts
every row, panel and anchor is still visible, at 360, 412 and 1440 CSS pixels.
Screenshots land in `scratchpad/previews/focus-f1/`.

## Known gaps and follow-ups

- The DS stylesheet (`@sentropic/design-system-preact/styles.css`) styles
  `st-card`, `st-tag`, `st-tile` and `st-tabs` not at all. `src/render/focus.css`
  carries the documented baseline for those four, and is filtered per component
  like the DS layer.
- `.st-dataTable th, .st-dataTable td { text-align: start }` (0,1,1) outranks the
  DS's own `.st-dataTable__cell--end` (0,1,0), so a column `align` never reaches
  the browser. The Focus layer restates the modifier with more specificity. DS
  fix: drop the element from the base selector.
- DS components take `className`, not `class`; a `class` prop is silently
  dropped. The adapters pass `className` and the artifact tests pin the marker
  classes (`focus-card`, `focus-tag`).
- The DS `DataTable` comparator uses `localeCompare`; the Focus adapter sorts
  ordinally and hands the sorted rows to the DS. Making the DS comparator ordinal
  is a DS decision.
- This package is not in `package-lock.json` yet: regenerating the lock is an
  owner/CI step (no `npm install` was run here).
