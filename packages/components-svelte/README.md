# `@sentropic/design-system-svelte`

Svelte implementation of the Sentropic design-system component catalog. The package ships TypeScript declarations, the shared component CSS, and the components themselves as **uncompiled `.svelte` source written in JavaScript** — `dist/*.svelte` carries no TypeScript, so every Svelte build compiles the shipped files as they are. Types live in the `.svelte.d.ts` next to each component. See [Shipped as JavaScript](#shipped-as-javascript).

## Installation

```bash
npm install @sentropic/design-system-svelte @sentropic/design-system-themes
```

Svelte is a peer dependency:

```bash
npm install svelte
```

## Usage

Each Svelte component bundles its own scoped CSS. Wrap your app or preview boundary in `ThemeProvider` to inject the theme CSS custom properties (or import a theme stylesheet from `@sentropic/design-system-themes/css/sent-tech.css`).

```svelte
<script>
  import { Button, Card, ThemeProvider } from "@sentropic/design-system-svelte";
</script>

<ThemeProvider>
  <Card>
    <strong>Release plan</strong>
    <Button>Open plan</Button>
  </Card>
</ThemeProvider>
```

`ThemeProvider` defaults to the Sent Tech theme. Tenant themes can be supplied from `@sentropic/design-system-themes`, `@sentropic/design-system-theme-dsfr`, `@sentropic/design-system-theme-canada`, or `@sentropic/design-system-theme-quebec`.

```svelte
<script>
  import { ThemeProvider } from "@sentropic/design-system-svelte";
  import { dsfrTheme } from "@sentropic/design-system-theme-dsfr";
</script>

<ThemeProvider theme={dsfrTheme}>
  <!-- your content -->
</ThemeProvider>
```

## Exports

- `@sentropic/design-system-svelte`: all public Svelte components and TypeScript props (component CSS is scoped inside each `.svelte` file; `Icon` imports the shipped `icon.css` instead).
- `@sentropic/design-system-svelte/<Component>.svelte`: one component from `dist/`, e.g. `@sentropic/design-system-svelte/Button.svelte` — useful to import a single component without pulling the barrel. The same pattern reaches nested entries (`@sentropic/design-system-svelte/presence-badge/LockPresenceBadge.svelte`), and each file resolves with its `Button.svelte.d.ts` declarations. Svelte tooling resolves it through the `svelte` condition; a plain esbuild resolves it through `default`.
- `@sentropic/design-system-svelte/presence-badge`: collaborative lock presence badge.
- `@sentropic/design-system-svelte/diagram-icons`: diagram icon primitives.
- `@sentropic/design-system-svelte/diagram-render`: diagram rendering helpers.
- `@sentropic/design-system-svelte/rich-text-editor`: rich-text editor component.
- `@sentropic/design-system-svelte/rich-text-editor.css`: stylesheet for the rich-text editor subpath.
- `@sentropic/design-system-svelte/review-screens.css`: stylesheet of the comment screens. `ReviewCapture` already imports it; the subpath serves hosts that order their stylesheets themselves.

The package includes declarations through `dist/index.d.ts` and marks `**/*.css` as side effects so bundlers preserve component and sub-entry stylesheets.

## Build

```bash
npm --workspace @sentropic/design-system-svelte run build
npm --workspace @sentropic/design-system-svelte run test
npm --workspace @sentropic/design-system-svelte run test:dist   # needs a built dist/
```

`build` runs `scripts/package-dist.mjs` — `svelte-package` with `SENTROPIC_SVELTE_PACKAGE=1` in the child environment — which is what the sources' TypeScript is stripped for the published files (see below). `test:dist` is the gate on its output: it resolves a component deep import through the `exports` map and compiles every `dist/*.svelte` with `svelte/compiler` and no preprocessing at all.

Publishing is handled by `.github/workflows/svelte-publish.yml` with a `svelte-v*` tag.

## Shipped as JavaScript

The `.svelte` files in `dist/` are **source, not compiled output**, but that source is plain JavaScript: no `<script lang="ts">`, no annotations, no `as` casts. A Svelte-aware build only has to **compile** them. TypeScript is stripped at packaging time, not by your build:

- the script blocks are transpiled by `vitePreprocess({ script: true })`, and the `lang="ts"` attribute is dropped once the script is JavaScript;
- `{#snippet name(param: Type)}` signatures are rewritten to `{#snippet name(param)}`;
- `svelte-package` still emits `dist/<Component>.svelte.d.ts` from the TypeScript sources, so props keep their types.

Consequences worth knowing:

- A build that externalizes dependencies and never preprocesses them (vitest with jsdom, for instance) still compiles these files.
- An esbuild-only consumer parses them; reaching a single component is `import Button from "@sentropic/design-system-svelte/Button.svelte"`.
- Our own gate compiles every shipped file with `svelte/compiler` on each release, bundles the deep import with esbuild and type-checks a consumer against the declarations (`packages/components-svelte/tests/packaging`), so a file that a bundler cannot parse cannot ship. What it does *not* do is reproduce every consumer bundler configuration — if you find an arrangement where a correct tarball still fails to build, that is worth reporting, with the `sha256sum` of the file and the first line that fails.


## Icons

The package renders its own icon components and has **no runtime dependency on `@lucide/svelte`**. `src/lib/lucide/` holds one component per glyph, generated from lucide 0.562.0 by `npm --workspace @sentropic/design-system-svelte run icons:generate`: the drawing (`[tag, attributes]` pairs) is inlined and rendered by `Glyph.svelte`, which reproduces lucide's DOM exactly — the same 24×24 attributes, the same `lucide-icon lucide lucide-<name>` class, the same `size` / `strokeWidth` / `absoluteStrokeWidth` / `color` props — so a theme stylesheet targeting those class names keeps working.

That matters because a package should not put another package's `.svelte` sources in your build. `@lucide/svelte` ships 1667 `.svelte` files, all of them declaring `<script lang="ts">`, and its `.js` entries are one-line re-exports, so there is no plain-JavaScript entry to fall back on. The bodies are JavaScript — the attribute is a declaration, and nothing in it is a parse hazard — but a loader that refuses `lang="ts"` without a configured preprocessor, or a `svelte-check` that walks `node_modules`, still trips on it. Our components ship as JavaScript like the rest of the package (see above), and now they are the only `.svelte` files your build parses.

`Icon`'s `glyph` prop still accepts any lucide component you install yourself, for a drawing outside the shipped set.

## Component CSS and your dev server

Almost every component keeps its CSS in its own `<style>` block, which Svelte scopes at compile time. `Icon` is the exception: all of its rules are `:global(...)` (they drive the `st-icon` custom properties, nothing Svelte could scope), so it imports a real stylesheet instead — `dist/Icon.svelte` opens with `import "./icon.css"`, and `dist/icon.css` ships beside it. Your bundler has to place that import; the package marks `**/*.css` as side effects so it is not shaken away.

**Use `@sveltejs/vite-plugin-svelte` 7 or newer.** Vite 6 and later append a `?v=<hash>` query to the modules it loads from `node_modules` (the plugin registers `.svelte` in `optimizeDeps.extensions`). Plugin 6.x's `load-compiled-css` looks the compiled CSS up under the query-less filename, misses, and returns nothing, so `vite:css` reads the raw `.svelte` file and hands it to your PostCSS chain as if it were a stylesheet. On a file whose text is not valid CSS that is a hard 500 on the style sub-request and the page never mounts; on the others dev silently drops the real component CSS. Plugin 7 resolves the versioned id as well, so the query stops mattering. Production builds are unaffected either way — only the dev server takes that path.

## DiagramSceneFigure numbered flows

DC-2c.1 supports authored flow badges, hover/focus highlighting, logical step
and node selection, scenario filtering and keyboard navigation. Controlled
`activeStep`/`scenario` props wait for their parent; hover and focus are immediate.
See [the reference and interaction contract](../../docs/DC2C_NUMBERED_FLOWS.md).

## DecisionDossier

`DecisionDossier` shows a decision dossier and collects one YAML answer. Its
state and validation live in `@sentropic/diagram-canvas/decision-dossier`.

```svelte
<DecisionDossier document={dossier} storage={browserDossierStorage()}
  components={{ KpiCard }} onAnswer={({ answer, yaml }) => send(answer, yaml)} />
```

Nothing is selected at the start: the recommendation is a badge. `readOnly`
removes the inputs, the comments and the answer, and marks the selected option.
Replacing `document`, `storage` or `visuals` keeps what the reader entered, as
long as the dossier keeps its `ref`. The document is not the Focus one that
`st-decision-dossier` reads. `charts`,
`components` and `visuals` add charts, live components and visual kinds. The
wording is French by default (`locale="en"` or `labels` change it), and the keys
of the YAML answer stay the same in both languages.
