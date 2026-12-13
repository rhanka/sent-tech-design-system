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
generated/      snapshot.v1, closed-schemas.v1, component-section.v2.1, readiness.v1
scripts/        generate.mjs (artifacts), build-standalone.mjs (the builder)
src/canonical   RFC 8785 canonicalisation + sha256
src/snapshot    snapshot admission, contract and snapshot digests, witness
src/validate    the gate: instance shape, props, slots, anchors, manifest
src/document-schema, src/json-schema   the closed schema subset
src/generate    contracts, readiness, and the four generated artifacts
src/adapters    one adapter per F1 component (Card, DataTable, Tabs, Tag, Tile)
src/render      DOM shim, VNode serialiser, SSR, CSS closure, focus.css
src/runtime     dispatch (events → local signals) and the islands entry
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

### Canonicalisation and how a digest is recomputed offline

Every digest in the package is `sha256:` + lowercase hex of the **RFC 8785
(JSON Canonicalization Scheme)** UTF-8 bytes of the value with its own digest
field removed:

- `contractDigest` = JCS(contract without `contractDigest`)
- `snapshotDigest` = JCS(snapshot without `snapshotDigest`)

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
| snapshot `sentropic.focus.preact@1.0.0` | `sha256:c7f049f9e4089ca19de9eb3b494f1d27edf8f9ede7e36bf81718c99ef19eb31f` |
| `Card` | `sha256:1ec68d7bac67071fe8fb0f8901892dd4a599b968e707bd61bf5d72ef526f129e` |
| `DataTable` | `sha256:910f1905a51fa534bf9861360dc8f69cba6f5d6293f706d2ef455e8f026c9b69` |
| `Tabs` | `sha256:c3bf244133746283ff2213f5c5f6620b07021c1c5e0b04c0306fd8a52214fcf1` |
| `Tag` | `sha256:5ebacadbc7ee8c78db357e31c0176c1b17ad1e009148f0a9d8b0b5965534aa00` |
| `Tile` | `sha256:58fd4fc95fc72bd9492b55f05b61f7717018681ad940228c4f15d4b2902fdad5` |

`runtimeDigest` covers the shared client runtime (`src/runtime/islands.ts`,
`src/runtime/dispatch.ts`, `src/comments.ts`) and enters the snapshot digest, so
a change in the runtime semantics invalidates every pinned dossier. A contract's
`adapterDigest` covers its adapter module and the provenance of the DS
declaration it wraps. **Consequence:** after editing a runtime module or any
`src/adapters/*.ts`, run `npm run generate` and re-pin `fixtures/*.json` and the
digest table in `tests/snapshot.test.ts`. Nothing else may move.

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
artifact   86648 B (5 components, 3 island(s))
  ssr-html        12643 B raw     2994 B gzip
  runtime-js      54298 B raw    20361 B gzip
  css             17903 B raw     3452 B gzip
  total           86648 B raw    27341 B gzip
```

Two builds of the same dossier are byte-identical. The server render is complete
on its own: every table row, every tab panel and every anchor is in the HTML. With
JavaScript disabled the document stays readable; hydration only adds behaviour
(sort, filter, tab switching, comment drafts). State is local to the page and the
document is never mutated.

Comment drafts (owner OD3) live in memory and export on demand as JSON or as a
small deterministic YAML (hand-written emitter, no dependency). Export is a
`<pre>` on the page: nothing is written to storage, nothing leaves the document.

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
