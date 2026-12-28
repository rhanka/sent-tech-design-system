# @sentropic/design-system-component-index (private, K1a + K1b)

Hand-authored `component-entry/v1` + `component-index/v1` schemas and the
deterministic generator that emits `generated/component-index.json` plus
`generated/entries/<componentId>.json` from the docs catalogue, the eight
framework barrels, the Elements catalogue and the overlay. K1b adds the
hand-authored `component-contract/v1` + `component-contract-index/v1`
schemas and derived per-framework contracts
(`generated/contracts/<componentId>.json` plus
`generated/component-contract-index.json`). Drift turns CI red via
`scripts/component-index.test.mjs`.

No entry is hosted or published by this package: every generated entry is
`doc-only`, and nothing here is exposed as an MCP surface.

Frozen values (k1a-spec-frozen.md): `producerId` is `"sentropic-ds"`; every
DS entry carries `scope: "generic"`, `visibility: "public"` (no
`scopePolicyRef`), `dataClass: "public-safe"`, and the four-key parity map
(`svelte`, `react`, `vue`, `angular` each `match`, `source-of-truth`,
`no-counterpart` or `missing`). `frameworks[]` is the present-keys
projection of the map. The generator and the schemas reject every retired
predecessor value (`"ds"`, `"approved"`, `"tenant-scoped"`, any `tenant`
field, string parity, `"dataviz"`/`"not-applicable"`/`"mismatch"` parity
values, `"none"`/`"non-personal"`/`"personal"` data classes,
`frameworks` containing `"js"`).

## Commands

- `npm run build -w @sentropic/design-system-component-index` — compile the generator (`tsc`).
- `npm run index:generate -w @sentropic/design-system-component-index` — regenerate and write every artifact (K1a entries and index, then contracts and contract index).
- `npm run index:check -w @sentropic/design-system-component-index` — regenerate in memory and exit 1 on any stale, missing or unexpected file, K1a and contracts alike. `--root <dir>` redirects only the committed-artifact reads, for negative tests.
- `npm test -w @sentropic/design-system-component-index` — package suite (`vitest run`).
- Declaration builds first: the contract extractor reads the built `.d.ts` of the eight component packages (`npm run build -w @sentropic/design-system-svelte` and the react, vue, angular, dataviz-svelte, dataviz-react, dataviz-vue, dataviz-angular workspaces). `dist/` stays uncommitted.

## Input / output map

Inputs (all committed, read from the generation checkout):

- `apps/docs/src/lib/components-catalog.ts` — editorial source (parsed with the TypeScript compiler API).
- `packages/components-{svelte,react,vue,angular}/src/index.ts` and `packages/dataviz-{svelte,react,vue,angular}/src/index.ts` — presence and source-file resolution. The declared `./rich-text-editor`, `./presence-badge` and `./diagram-view` public component subpaths are also inventoried, with paths resolved relative to their own barrels. They retain their separate runtime boundaries. The contract extractor reads the same public barrels to recover component identifiers (names and paths only, never type structure).
- Framework, dataviz, tokens, themes and Elements manifests — exact version pins.
- `packages/elements/catalog.json` + `packages/elements/schemas/*.v1.json` — Elements contracts (including the `no-counterpart` parity roles).
- `catalog-overlay.json` — non-catalogue entries and reviewed exclusions.
- `parity-baseline.json` — expected parity maps and barrel-only inventory, format version 2 (reviewed data; the generator never writes it).
- `schemas/component-contract.v1.json`, `schemas/component-contract-index.v1.json` — the K1b contract schemas (hand-authored, reviewed).
- `contract-baseline.json` — expected per-framework completeness plus full member lists for the witness components (reviewed data; the generator never writes it).
- Built declarations (`packages/*-{svelte,react,vue,angular}/dist/**/*.d.ts`) — the only type input to the extractor, via the TypeScript compiler API.

A row can have both component-package and dataviz deliveries. Each framework
uses its native component delivery when present, otherwise its dataviz delivery;
the native parity map keeps its existing meaning. This retains the Svelte and
React WebFrame references when its Vue component-package port is present.

Outputs (committed, byte-deterministic): `generated/component-index.json`, `generated/entries/*.json`, `generated/contracts/*.json` (one per population entry), `generated/component-contract-index.json`.

## Contracts (K1b)

Every contract is `contractSource: "derived"`: the generator never emits
`published`, and the schema keeps that value only as vocabulary the DS
profile refuses to mint. Each framework cell carries `complete`, `partial`
or `none` completeness with itemised losses (`dropped`, `replaced`,
`unresolved` rows plus `warnings` and `limitations`); a `none` cell names
its reason (`absent`, `no-props-type`) and pins the searched barrel bytes,
never a fabricated declaration. `entryDigest` joins each contract to its
K1a entry, and the contract index mirrors every row back to its document
(entryDigest, contractDigest, per-framework completeness) with counts that
sum to the population per framework (see the generated contract index for
the numbers; no counts are hand-maintained here).

No derived contract is a published or validatable render contract: the
documents describe declaration-derived surfaces (props as JSON Schema,
slots, events, bindable names) with explicit losses, not executable or
hosted behavior.

## React, Preact and Angular parity

`tests/port-parity.test.ts` reads the three source entry points with TypeScript.
It follows re-exports, including React's shared catalog, and checks components
outside the generated index too. The published four-key map stays unchanged.

The test compares JSX props with Angular input aliases and outputs, including
required flags, scalar choices and the fields of site actions and rail items.
It treats React nodes and Angular templates as content, unwraps Preact signals
and counts native JSX attributes when Angular forwards them explicitly.
It reads declared defaults from JSX destructuring (including aliases and
forwardRef) and Angular input initializers. A default in a template or inside
a helper still needs a rendering test. Callback checks cover argument types,
order, optional and rest parameters, and Angular EventEmitter payloads. Named
object models and framework event types retain their TypeScript names.

The dated exceptions have two parts. `port-parity-2026-12-27.json` records
component and prop differences measured at `de9d36955c`.
`port-parity-details-2026-12-27.json` records default and argument differences
measured at `75778b37f4`, with the two resolved Modal defaults removed.
Columns are ordered React / Preact / Angular. A dash means no corresponding
declaration, including an omitted initializer. A leading `?` marks an optional
argument. When Angular offers both a callback and an output, the second row
tracks the output separately. A declaration difference can have the same
rendered result, for example an implicit falsy value and an explicit `false`.
When closing a gap, delete its row and run the component-index tests.
The test rejects stale rows and additions to the list already in Git.
The unsharded verification job runs it for every PR and checks out the first
parent of the merge commit to compare against the base branch.

## Svelte only, Vue follows

Presence parity is four-valued: a name missing from a framework barrel
records `missing` in its parity map, and a name that is exported
everywhere records all-present. Neither can express "the component exists
in Vue, but not this variant". The reviewed follow-ups for such rows are
recorded here, never shaped into the baseline (a row with every framework
exported cannot sit in `gaps` without turning `index:check` red, and the
generator must never be edited to fit an expected row).

- **Badge**: `tone="brand"`, `shape="square"` and `size="lg"` (the
  gradient icon chip) ship in the Svelte Badge only. React, Vue and Angular
  still expose the `neutral`/`success`/`warning`/`error`/`info` tones with
  `pill`/`circle` at `sm`/`md`. The Vue port follows first, then React and
  Angular.
- **SiteConfig** (`AppShell`): `headerBackground`
  (`solid | hero-transparent`) and `mobileMenu` are Svelte keys only; the
  React, Vue and Angular AppShell do not accept them yet. The Vue port
  follows first, then React and Angular.

## Filter projections (K2; recorded here, implemented there)

No K1a code mints a `js` framework value or an `origin` field: entry
`frameworks[]`, delivery `framework` and parity keys stay four-valued, and
no schema, constant, entry or test carries a `js` enum value, an `origin`
field or a `ds-dataviz` value.

- `framework=js` (K2 list filter over the five build targets) matches an
  entry exactly when its `delivery[]` contains an `element` channel: today
  that is `bar-chart` (`st-bar-chart`) plus `bpmn-canvas` and
  `decision-dossier` when those entries are emitted. The `js` target is
  vanilla ESM plus Elements custom-element registration with no framework
  runtime. Dataviz provenance stays in `delivery[].package`
  (`@sentropic/dataviz-*`) and never adds a framework value.
- `origin` (K2 list filter and output projection) is derived, never stored:
  `producer` when `producerId` is not `sentropic-ds`; `ds-geo` is reserved
  for `geo-map` from `packages/components-geo-svelte`;
  `ds-elements` for entries with an `element` delivery and no native
  `source` delivery; `ds-native` for everything else. All dataviz entries
  take `origin: ds-native` with `doc-only`; their provenance lives in
  `delivery[].package` (`@sentropic/dataviz-*`).

## Fail-closed rules

Missing input fails loudly: absent source file, range version, missing or
empty or over-280 bilingual text, overlay collision with a catalogue slug,
baseline mismatch, stale baseline row, version-1 baseline, an
exported-nowhere row (all `missing` with no dataviz delivery), a present
geo package (conductor Q8 OUT). Excluded overlay rows (`bpmn-canvas`,
`decision-dossier`, `geo-map`) are logged to stderr on every generation
and emitted nowhere; no digest is fabricated for them. `--check`
additionally refuses unexpected entry files. Contract-side rules: a
population component missing from `contract-baseline.json` fails loudly
naming the component; a baseline deviation names the component and
framework; `complete` with a non-empty loss list, a missing limitations
entry, or any `published` contract is a generator error; hand-edited or
deleted contract documents and stray files under `generated/contracts/`
turn `--check` red naming the file. Resource-address prose: DS
entries live under `components://sentropic-ds/<slug>@<sha256>` (K5a).

## Lockfile note

`package-lock.json` lists this workspace (`@sentropic/design-system-component-index`,
`private`, `0.3.0`) so `npm ci` passes. The K1a repair also syncs one
pre-existing stale line the base commit already carried
(`packages/elements` `0.1.0` → `0.2.0`, matching its manifest at the base);
no dependency version, integrity or resolution changed.
