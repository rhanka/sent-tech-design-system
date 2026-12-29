# `@sentropic/design-system-preact`

Preact + Signals components for the Sentropic design system, and the **JSX
source of truth** for two builds: the Preact package and the React tree emitted
from it by a build-time specifier rewrite.

Status: **0.2.0**. The port covers the full component
set, the two screen templates included, and the manifest is publishable: not
private, `publishConfig.access: public`, `LICENSE` and
`LICENSE.THIRD-PARTY.md` in the tarball, `preact` and `@preact/signals` as the
required peers. `scripts/package-guard.mjs --check` pins those invariants.
Publication runs from `.github/workflows/preact-publish.yml` on a
`preact-v<version>` tag, with the release checks documented in
[`docs/release.md`](../../docs/release.md). Findings, measurements and the
estimate behind the port are in
[`docs/preact-s1-spike.md`](../../docs/preact-s1-spike.md).

## Hero and site layout

Import the stylesheet once and render the site header before the page content.
The `main` prop takes precedence over children. Hero accepts JSX in `leading`,
`actions` and `children`. Its full layout centers the title and its compact layout
aligns it to the start by default.

```tsx
import "@sentropic/design-system-preact/styles.css";
import { AppShell, Button, Hero } from "@sentropic/design-system-preact";

export const page = (
  <AppShell variant="site" topChrome={<header>Studio</header>}>
    <Hero size="compact" title="Portfolio" actions={<Button>Contact</Button>}>
      Selected projects
    </Hero>
  </AppShell>
);
```

## Interactive diagrams

`DiagramSceneFigure` draws a scene of `@sentropic/diagram-canvas` and lets the
reader fold, zoom and pan it. It is the port of the Svelte component of the same
name: same DOM, class names and geometry. Layout, routing and camera arithmetic
come from `@sentropic/diagram-canvas`; this package only binds them to Preact.

```tsx
import { signal } from "@preact/signals";
import { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
import { DiagramSceneFigure } from "@sentropic/design-system-preact";
import "@sentropic/design-system-preact/styles.css";

const collapsed = signal<readonly string[]>(["occurrence:billing"]);

export const figure = (
  <DiagramSceneFigure
    document={document}
    presentation={presentation}
    registry={shippedSceneRegistry}
    bindings={shippedSceneBindings}
    title="Target architecture"
    collapsed={collapsed}
    onFoldChange={(next) => { collapsed.value = next; }}
  />
);
```

- **Profiles.** `generic@2`, `archimate@2` and `process@1`. Any other profile, and a document
  with numbered flows (`flow-step`), is refused: the figure shows
  `Diagram unavailable (<code>)` and carries `data-scene-refused`.
- **Folds.** Only containers fold; a leaf card never has a toggle. Without
  `collapsed` the figure owns its folds, starting from `defaultFolds` or from the
  view. With `collapsed` the host owns them and answers `onFoldChange`.
- **Signals.** `document`, `view`, `presentation`, `collapsed`, `title`, `label`
  and `portrait` accept a value or a signal. Toggling the portrait control
  writes a `portrait` signal back and calls `onPortraitChange`, like the
  Svelte bindable `portrait`.
- **Camera.** Buttons, `+` `-` `0` in the focused drawing, Ctrl or Cmd + wheel,
  and two fingers. A larger drawing scrolls. A `ref` gives `setZoom`, `zoomIn`,
  `zoomOut`, `fitToFrame`, `setViewAll`, `toggleViewAll`, `toggleFullscreen` and
  `getCamera`.
- **Labels.** Pass `labels` to translate the controls and the fold toggles.
- **Server render.** The first layout is synchronous and reads no DOM. The
  browser then measures its fonts and frame, and moves later folds to a worker.
  Preact hydration of a server-rendered figure is not verified:
  `preact-render-to-string` is not a dependency of this repository, and only
  the emitted React tree's hydration is tested.
- **Stable inputs.** `document`, `view`, `presentation`, `registry`, `bindings`,
  `measure` and `measureLines` are compared by identity: keep them outside the
  render function. Plain options (`hints`, `metrics`, `palette`…) are compared by
  content.

`DiagramCard` and `DiagramZone` are exported too, for a host that places the
boxes itself.

Not ported: numbered-flow navigation (`flows`, `scenario`, `activeStep`), the
`editing` slot, `foldableCards`, the `contentSize` binding (use `onSizeChange`)
and the `generic@1`, ERD, process, data-flow, state and sequence profiles.

`tests/diagram/parity.test.tsx` mounts the Svelte component beside this one and
compares every painted position. `npm run test:browser:diagram` does the same in
Chromium, on the built package, at 1440 and 390 px.

## Optional Ontology Studio

The main entry, including Hero, and the stylesheet work without graph.
Only `@sentropic/design-system-preact/ontology-studio` requires the optional
peer **`@sentropic/graph >= 0.5.0`**. Supply it explicitly before importing
Studio. Graph 0.3.1 lacks the Studio exports.

```tsx
import { OntologyStudio } from "@sentropic/design-system-preact/ontology-studio";
```

## Screens

`ListReportPage` (app title, filter bar, search, row actions, paginated
`DataTable`, side navigation) and `ObjectPage` (breadcrumb, entity header with
status, KPI strip, field sections, related rows) follow
`packages/components-svelte/src/lib/{ListReportPage,ObjectPage}.svelte`, the
parity baseline of the programme: same props and sub-types
(`ListReportPageProps`, `ObjectPageProps`, `ObjectPageBreadcrumbItem`,
`ObjectPageKpi`, `ObjectPageField`, `ObjectPageColumn`, `ObjectPageRow`,
`ObjectPageEntityStatus`), same DOM structure, class names and aria
attributes. Two deliberate divergences: the class names are the Svelte ones
(`st-lrp__appTitle`, `st-lrp__pageTitle`, `st-lrp__titleActions`, not the
`app-title`/`title`/`actions` spelling of the Vue and React ports, which are
simplified copies), and `ObjectPageKpi` carries `unit` rather than the React
`delta`. `rowActions` is declared and inert in all four ports; it stays
declared for API parity.

## Styles

The package ships one stylesheet, `dist/styles.css`, published as the
`@sentropic/design-system-preact/styles.css` subpath — the same mechanism as
`@sentropic/design-system-react` and `@sentropic/design-system-vue`, and the
reason the two screens are styled in any consumer without pulling React in:

```js
import "@sentropic/design-system-preact/styles.css";
import { ListReportPage, ObjectPage, ThemeProvider } from "@sentropic/design-system-preact";
```

`dist/styles.css` is **generated, never hand-edited**. `scripts/build-styles.mjs`
reads the `<style>` block of each baseline Svelte component, unwraps
`:global(...)` (balanced-paren, so `:global(:where(...))` survives) and
concatenates the blocks in a fixed order. The coverage is the **export surface**
of the package: every value exported by `src/index.ts` that has a Svelte
baseline is composed (212 in 0.2.0), so a consumer that imports `Accordion`
alone gets the accordion rules — the same promise the React, Vue and Angular
stylesheets make. `BASELINE` fixes the cascade order of the primitives and the
two screens (`Button`, `Badge`, `Icon`, `Search`, `FilterBar`, `FilterPill`,
`DataTable`, `SideNav`, `Breadcrumb`, `ListReportPage`, `ObjectPage`); the rest
follow in name order. Because the source of truth is the Svelte baseline, the
two packages cannot drift class-by-class; `npm run check` runs
`node scripts/build-styles.mjs --check` and fails on any stale byte.
`npm run styles:write` regenerates it after a Svelte baseline change.

Coverage is gated, not promised: `tests/packaging/dist-styles-coverage.test.mjs`
reads the shipped `dist/index.js`, the class literals each exported module
renders and the selectors of `dist/styles.css`, and fails with the list of
exports no rule matches. An export that carries no component CSS of its own goes
into `NO_OWN_CSS` in the generator with its reason — currently `Inline` and
`Stack` (two `Flex` wrappers whose layout rides inline styles, unstyled in the
Svelte baseline and in the other ports too), `MenuTriggerButton` (which renders
`IconButton`'s `st-iconButton` classes) and `NavDrawer` (which renders no `st-`
class at all).

One block of the file is **not** composed: the `port-only rules` at the end
carry what a ported component needs and the Svelte baseline cannot express, each
keyed on a DOM shape only the Preact render produces, so no Svelte render ever
matches one. Today it holds `Search`: the clear button is a **sibling** of the
`<label>` (a `<button>` nested in a `<label>` contributes its accessible name to
the label's text alternative, which announced the input as
`Search invoices Clear search`), and the port-only rules put it back over the
field box — absolutely positioned at the box's right edge, vertically centred,
with the input reserving its width. `tests/browser/search-a11y.browser.test.mjs`
asserts the computed accessible name in Chromium before and after typing, with
the nested-button markup as its negative control.

Design tokens and theme variables are **not** in this file: they come from
`@sentropic/design-system-themes` (the `sent-tech` theme, or another tenant
theme through `ThemeProvider`). The stylesheet is declared in `sideEffects` so a
bundler keeps it even when no export of it is referenced.

## ThemeProvider timing

`ThemeProvider` compiles the tenant theme and inserts its `<style>` into
`document.head`, reference-counted **per theme configuration** — theme id,
namespace and the scope selector it compiles to. Several providers of one
configuration share a single element, and it leaves the document when the last
owner unmounts. The configuration is the identity on purpose: one tenant theme
compiled with `namespace="st"` and with `namespace="acme"` is two different
sheets, and keying them by id alone made the second provider overwrite the first
one's CSS. The wrapper declares both halves — `data-st-theme="<id>"` (the
attribute every port shares) and `data-st-theme-namespace="<namespace>"` — and
the compiled variables hang on that compound selector, so two providers of one
theme with different namespaces own two sheets that style two disjoint subtrees:
unmounting either leaves the other exactly as it was. The sheet itself is tagged
`data-st-theme-preact="<id>"` — this port's **ownership attribute**, shared with
no other port — plus `data-st-theme-namespace="<namespace>"`. A sheet already
present at first mount is adopted only when it carries both for this
configuration. A sheet carrying `data-st-theme-provider="<id>"` is the one
`-react`, `-vue` and `-angular` write *and adopt by*, so it belongs to that page,
not to this provider: it is left byte-for-byte untouched — no rewrite, no
attribute stamped on it, no removal — and the provider inserts a sheet of its
own beside it, because rewriting it would repoint its selector at a
`[data-st-theme-namespace]` wrapper the other ports never render and their
existing pages would lose their theme the moment a Preact island mounts.
The isolation is symmetric because the attribute is disjoint: no other port's
selector matches this element, so a port mounting after a Preact island cannot
adopt or overwrite its sheet, and unmounting this provider cannot remove a sheet
another port is still relying on. `src/ThemeProvider.test.tsx` pins the foreign
sheet with the computed style of a foreign wrapper before mounting, during
coexistence and after unmounting, and runs the two ports against each other in
both mounting and both unmounting orders; `react/cross-port-theme.react.test.tsx`
does the same on the React leg, against the React build of this provider and the
hand-written React provider of `components-react`.

The sheet is inserted in an **insertion effect**, which Preact does not have:
`./runtime.js` maps `useInsertionEffect` to `useLayoutEffect`, and Preact runs
layout effects child-first, so a child's `useLayoutEffect` runs *before* the
provider writes the sheet and reads the unthemed result. The supported pattern
for a theme-dependent measurement is therefore a passive `useEffect` (flushed
after every layout effect of the same commit); a layout-phase measurement has
to defer by one `requestAnimationFrame`. The full note and a worked example are
in the `ThemeProvider` JSDoc, and `src/ThemeProvider.test.tsx` pins the
behaviour on both sides.

## Publication

`npm run build` plus `npm pack` are the release artefacts; the tarball carries
`dist`, `LICENSE` and `LICENSE.THIRD-PARTY.md` only, and `scripts/package-guard.mjs
--check` rejects a non-registry dependency spec — including the local shapes npm
classifies before it parses a version or a tag: an archive name
(`archive.tgz`, `archive.tar.gz`, `archive.tar-gz`, `1.2.3+foo.tgz`) and anything
carrying a path separator or a colon — a non-semver version, an unexpected file
or an extra export. `.github/workflows/preact-publish.yml`
publishes from a `preact-v<version>` tag with `--provenance` and
`id-token: write`, so npm records a SLSA build attestation next to the tarball.
To verify a published version:

```bash
npm view @sentropic/design-system-preact@<version> dist.attestations
# must print an attestation url and "predicateType": "https://slsa.dev/provenance/v1"
npm audit signatures     # in a project that installed the package
```

`docs/release.md` carries the release-gate wording, the `gh attestation verify`
caveat and the Trusted Publishing configuration.

## Layout

```
src/                    Preact tree, the only authored source
  compat.ts             the only module importing preact/compat (createPortal)
  runtime.ts            core-only adapter: forwardRef, useInsertionEffect,
                        useSyncExternalStore, textInput, focusWithin, type
                        aliases
  signals.ts            the only module importing @preact/signals:
                        MaybeSignal, useValue, unwrap
  <Component>.tsx       component modules: preact, preact/hooks, lucide-preact
  *.test.tsx            Preact leg (@testing-library/preact, jsdom)
  styles.css            GENERATED by scripts/build-styles.mjs from the Svelte
                        baselines: do not hand-edit, run `npm run styles:write`
react/                  React twins of the three adapters + React-leg checks
                        (props parity, provenance, adapter paths)
coverage-manifest.json  P0 hook for the programme coverage manifest (PLAN 2.9):
                        one row per module with its owning W3 lot, the three
                        P5 adapters, the semantic-mapping rows of the port
scripts/emit-react.mjs  the React emission (specifier rewrite + adapter swap)
scripts/coverage-manifest.mjs  check of the manifest hook against the tree
scripts/build-styles.mjs       composes src/styles.css out of the Svelte <style>
                                blocks (--write, --check, --copy to dist/)
scripts/package-guard.mjs      check of the private packaging state
scripts/measure.mjs     bundle-size report
scripts/port-metrics.mjs        port table, port rate, lines per W3 lot,
                                projection and reach counts of the spike
scripts/probe-preact-major.mjs  the same source on another Preact major, in
                                an isolated project
tests/browser/          Preact vs Svelte parity fixtures, the Search
                        accessible-name fixture and the shared CDP harness
                        (`npm run test:browser` and `test:browser:a11y`,
                        need a Chromium on :9333)
measurements/           raw timing log (input) and raw outputs of the two
                        scripts above
.react-emit/            generated React tree (git-ignored)
```

## Authoring rule

A component module imports from `preact`, `preact/hooks` and `lucide-preact`
only the names that exist under the same name in `react` and `lucide-react`.
Anything whose name or behaviour differs between the two runtimes comes from an
adapter (`./runtime.js`, `./compat.js`, `./signals.js`). The emission fails on a
runtime-specific specifier anywhere else, and the emitted tree is type-checked
against `@types/react`, so a name missing from React fails `npm run check`.

| Specifier in `src/` | In the React emission |
|---|---|
| `preact` | `react` |
| `preact/hooks` | `react` |
| `lucide-preact` | `lucide-react` |
| `./runtime.js`, `./compat.js`, `./signals.js` | same specifier, file replaced by `react/<name>.ts` |

## Signals at the edges

A prop typed `MaybeSignal<T>` takes a value or a signal; the component reads it
once with `useValue` (tracked) or `unwrap` (untracked) and uses hooks inside.
Attributes spread onto an intrinsic element accept a signal natively and are
bound to the DOM without a re-render. In the React emission `MaybeSignal<T>` is
`T`: the emitted props are the ones `@sentropic/design-system-react` publishes.

## Commands

```bash
npm run build        # dist/ (Preact) + .react-emit/ (React source and build)
npm run check        # type-check both trees and every test file + React API parity
npm test             # emitter cases, port-metrics staleness gate, scaffold checks, Preact leg, then the React leg
npm run test:scaffold  # manifest hook + packaging guard (also run by npm test, hence by CI)
npm run test:react   # existing components-react tests on the emitted modules
npm run measure      # bundle sizes (after build)
npm run measure:port        # port metrics -> measurements/port-metrics.{txt,json}
npm run measure:port:check  # fails when that committed output is stale (part of npm test, hence of CI)
npm run probe:preact        # Preact 11.2.0 probe (network) -> measurements/preact-major-probe.txt
npm run styles:write        # regenerate src/styles.css from the Svelte baselines
npm run test:browser        # Preact vs Svelte screens at 1440 and 412 (Chromium :9333)
npm run test:browser:a11y   # Search accessible name before and after typing (Chromium :9333)
```

`sideEffects` names `dist/runtime.js`, `dist/signals.js` and `dist/styles.css`:
the first installs a Preact `options` hook when it is loaded, the second imports
`@preact/signals`, which installs its own, and the third is the shipped
stylesheet. All three must stay in a bundle even when none of their exports is
used.

The React leg runs unmodified test files of `packages/components-react`
against the emitted modules: `vitest.react.config.ts` resolves `./<Module>.js`
inside the hand-written React tree to the emitted module of the same name.
