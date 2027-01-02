// Component stylesheet of the Preact package, composed from the Svelte
// baselines.
//
// WHY A GENERATOR AND NOT AN AUTHORED FILE
// The Preact port is a port of `packages/components-svelte`: the Svelte
// `<style>` block of a component IS the visual baseline of the programme, and
// the class names of the port are identical to it. Svelte ships those rules
// inside its compiled component; JSX frameworks ship one stylesheet
// (`@sentropic/design-system-react` and `-vue` deliver `dist/styles.css`
// through `exports["./styles.css"]`). The Preact package follows that same
// mechanism — and takes the rules from the Svelte source instead of restating
// them by hand, so the baseline cannot drift from it.
//
// WHAT IS COMPOSED
// Every component the package exports, not just the ones a screen happens to
// render: `coverage()` reads the value exports of `src/index.ts`, keeps the
// ones with a Svelte baseline of that name, and composes them — `BASELINE`
// first, in the cascade order above, then the rest in name order. A consumer
// importing `Accordion` alone therefore gets its rules, which is what the
// stylesheet of every other port already promises. `tests/packaging/` fails the
// build when an exported component has no rule here and is not listed in
// `NO_OWN_CSS` with its reason.
//
// One block is NOT composed: `PORT_RULES` closes the file and carries the few
// rules a ported component needs and the Svelte baseline cannot express, all of
// them keyed on a structure only the port renders (so a Svelte render never
// matches them). Each rule states its reason there.
//
// HOW THE SVELTE SOURCE IS READ
// - every `<style>` block of the .svelte file, in source order;
// - `:global(...)` wrappers are unwrapped: `:global(.x)` -> `.x`. Svelte only
//   needs them to reach a child component's class, which is exactly the
//   selector a global stylesheet wants;
// - the block's own indentation is removed, comments inside it are kept.
//
// Usage:
//   node scripts/build-styles.mjs --write    regenerate src/styles.css
//   node scripts/build-styles.mjs --check    fail when src/styles.css is stale
//   node scripts/build-styles.mjs --copy     copy src/styles.css to dist/
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const defaultSvelteLibDir = resolve(packageDir, "..", "components-svelte", "src", "lib");

// Primitives first, then the composed components, then the screens: the
// cascade order a reader expects, and the order the Svelte compiler sees when
// it emits one bundle for the whole library.
export const BASELINE = [
  "Button",
  "Badge",
  "Icon",
  "Search",
  "FilterBar",
  "FilterPill",
  "DataTable",
  "SideNav",
  "Breadcrumb",
  "ListReportPage",
  "ObjectPage",
];

// Components the package exports without component CSS of their own, and why.
// Both are `Flex` wrappers: the Svelte baseline gives them no `<style>` block
// because their layout rides an inline `style` object (gap, align, justify,
// direction), which the port renders the same way. React's and Vue's
// `styles.css` carry no `.st-inline` / `.st-stack` rule either, so adding one
// here would be a fifth baseline, not a parity fix. The coverage gate ignores
// exactly these names and fails on any other export with no rule.
export const NO_OWN_CSS = {
  Inline: "Flex wrapper: layout rides inline styles, no <style> block in the Svelte baseline, no rule in React or Vue",
  Stack: "Flex wrapper: layout rides inline styles, no <style> block in the Svelte baseline, no rule in React or Vue",
  MenuTriggerButton:
    "Renders IconButton's markup: its `st-iconButton` classes are styled by the IconButton baseline, which is composed",
  NavDrawer: "Renders no `st-` class of its own: it positions children that carry their own baselines",
};

// Unexported parts of an exported component: the port renders their markup from
// `src/diagram/` (DiagramCard, DiagramZone) or inline in the owner itself
// (DiagramSceneFigure's link layer and drawing), so their Svelte baselines are
// composed with their owner. A part named here is not optional: `coverage()`
// fails when its file is missing or carries no styles, rather than composing a
// silently shorter sheet.
export const INTERNAL_PARTS = {
  DiagramCard: ["DiagramCardHeader", "DiagramFoldToggle"],
  DiagramSceneFigure: ["DiagramDrawing", "DiagramLinkLayer"],
  DiagramZone: ["DiagramZoneHeader"],
};

// The value exports of `src/index.ts`: `export { A, B as C } from "./X.js"`
// names components, helpers, constants and contexts alike — which of them is a
// component is answered by the Svelte library, not by this parse.
export function exportedComponents(dir = packageDir) {
  const names = new Set();
  for (const match of readFileSync(join(dir, "src", "index.ts"), "utf8").matchAll(
    /export\s*\{([^}]*)\}\s*from\s*["'][^"']+["']/g,
  )) {
    for (const part of match[1].split(",")) {
      const item = part.trim().replace(/^type\s+/, "");
      if (item === "" || part.trim().startsWith("type ")) continue;
      const [, alias] = item.split(/\s+as\s+/);
      names.add(alias ? alias.trim() : item);
    }
  }
  return [...names].sort();
}

// A `<style>` element of the component — the one Svelte compiles — starts its
// own line. Anything else that spells `<style` is prose or a tag built at
// runtime: `Icon` and `AppChrome` document the tag in a comment, and
// `ThemeProvider` renders `{@html `<style …>${css}</style>`}`, whose body is not
// CSS at all (composing it shipped a literal `${css}` and PostCSS refused the
// whole stylesheet). The `m` flag is what makes `^` mean "start of a line".
const STYLE_BLOCK = /^[ \t]*<style[^>]*>([\s\S]*?)<\/style>/gm;
/** The same question as a boolean — a `/g` regex cannot be reused with `.test`. */
const HAS_STYLE_BLOCK = /^[ \t]*<style[^>]*>/m;

// Components whose baseline stylesheet does not live beside the Svelte
// component. `Carousel` is the one case: the Svelte component renders the
// shared track markup with no `<style>` block of its own, and its rules are
// the carousel-core package's stylesheet — the same file a Svelte consumer
// imports as `@sentropic/design-system-carousel-core/styles.css`. Composing
// that file here keeps the port's promise that its one stylesheet covers
// every barrel export, instead of exempting Carousel from the gate.
export const EXTERNAL_BASELINES = {
  Carousel: resolve(packageDir, "..", "carousel-core", "src", "carousel.css"),
};

// Whether a Svelte baseline can be composed at all: a `<style>` block, or a
// stylesheet it imports (`Icon`'s rules live in `icon.css`, all `:global`).
export function carriesStyles(name, svelteLibDir = defaultSvelteLibDir) {
  if (EXTERNAL_BASELINES[name] !== undefined) return existsSync(EXTERNAL_BASELINES[name]);
  const file = join(svelteLibDir, `${name}.svelte`);
  if (!existsSync(file)) return false;
  const source = readFileSync(file, "utf8");
  return HAS_STYLE_BLOCK.test(source) || /import\s+"\.\/[^"]+\.css"/.test(source);
}

// The composition order: the primitives and screens of `BASELINE` first, then
// every other exported component (and its internal parts) that has a Svelte
// baseline, in name order.
export function coverage(components = exportedComponents(), svelteLibDir = defaultSvelteLibDir) {
  for (const name of components) {
    for (const part of INTERNAL_PARTS[name] ?? []) {
      if (carriesStyles(part, svelteLibDir)) continue;
      const file = join(svelteLibDir, `${part}.svelte`);
      const reason = existsSync(file)
        ? "has no <style> block or imported stylesheet"
        : "is missing";
      throw new Error(
        `INTERNAL_PARTS: ${name} composes ${part}, but packages/components-svelte/src/lib/${part}.svelte ${reason}`,
      );
    }
  }
  const rendered = [...new Set(components.flatMap((name) => [name, ...(INTERNAL_PARTS[name] ?? [])]))];
  const styled = rendered.filter((name) => carriesStyles(name, svelteLibDir));
  const rest = styled.filter((name) => !BASELINE.includes(name)).sort();
  return [...BASELINE.filter((name) => styled.includes(name)), ...rest];
}

const HEADER = [
  "/* Component stylesheet of @sentropic/design-system-preact.",
  " *",
  " * GENERATED by scripts/build-styles.mjs from the Svelte baselines: do not",
  " * edit by hand, run `npm run styles:write` (from packages/components-preact)",
  " * after a change in packages/components-svelte/src/lib. `npm run check` and",
  " * `npm test` fail on a stale copy.",
  " *",
  " * Import it once as `@sentropic/design-system-preact/styles.css`. Theme",
  " * variables (--st-semantic-*, --st-component-*, --st-spacing-*) come from",
  " * @sentropic/design-system-themes through ThemeProvider (or compileTheme);",
  " * this file only carries the layout of the components.",
  " */",
  "",
].join("\n");

// The global sheet needs both port-specific layout and the isolation that
// Svelte's scoped styles provide between components sharing a class name.
export const PORT_RULES = [
  "/* --- port-only rules: shapes the Svelte baseline cannot express --- */",
  "",
  "/* Search: the clear button sits OUTSIDE the <label>.",
  " *",
  " * A <button> nested in a <label> contributes its accessible name to the",
  " * label's text alternative, so the input was announced as",
  " * \"Search invoices Clear search\" once the field carried text. The port",
  " * renders the button as a sibling of the label (src/Search.tsx) and lays it",
  " * over the field box here: out of the flex flow, at the box's right edge,",
  " * vertically centred, with the input reserving its width. `.st-field >",
  " * .st-search__clear` is the sibling relationship only the port has, so none",
  " * of these rules can reach a Svelte render. */",
  ".st-field:has(> .st-search__clear) {",
  "  position: relative;",
  "}",
  "",
  ".st-field > .st-search__clear {",
  "  /* The box padding rides a margin, not a `calc()` sum: the sent-tech theme",
  "     declares `--st-component-search-paddingRight: 0`, a unitless zero that",
  "     `calc()` cannot add to a length (the whole declaration would be invalid",
  "     at computed-value time and the button would fall back to its static",
  "     position). A margin takes a unitless zero as well as a length. */",
  "  inset-inline-end: 0.25rem;",
  "  margin-inline-end: var(--st-component-search-paddingRight, var(--st-component-search-paddingInline, 0px));",
  "  position: absolute;",
  "}",
  "",
  "/* The input reserves the space the button took in the flow. The box padding",
  "   cancels out - it moves the button and the input's right edge together - so",
  "   this is the button (1.5rem), its 0.25rem offset and a 0.25rem gap. */",
  ".st-field:has(> .st-search__clear) .st-search__control {",
  "  padding-inline-end: 2rem;",
  "}",
  "",
  "/* Centre the 1.5rem button in the box the size modifier gives it. */",
  ".st-field:has(.st-search--sm) > .st-search__clear {",
  "  inset-block-end: calc((var(--st-component-control-smHeight, 2rem) - 1.5rem) / 2);",
  "}",
  "",
  ".st-field:has(.st-search--md) > .st-search__clear {",
  "  inset-block-end: calc((var(--st-component-control-mdHeight, 2.5rem) - 1.5rem) / 2);",
  "}",
  "",
  ".st-field:has(.st-search--lg) > .st-search__clear {",
  "  inset-block-end: calc((var(--st-component-control-lgHeight, 3rem) - 1.5rem) / 2);",
  "}",
  "",
  // Isolate the Checkbox row from the global Radio line height and margin.
  ".st-choice--checkbox .st-choice__label {",
  "  line-height: var(--st-component-selection-choiceLabelLineHeight, normal);",
  "}",
  "",
  "/* --- Checkbox vertical centring (2026-11-09) ------------------------------ */",
  "/* The box and the trailing slot centre on the FIRST label line, whatever the",
  "   theme's label font size and line height. The row carries the label",
  "   typography so `1lh` is one label line; the 1rem box is offset by half the",
  "   difference between that line and its own height. Top alignment is kept so a",
  "   wrapped description stays under the label. The first margin declaration is",
  "   the fallback for engines without the lh unit. Same rules as",
  "   components-svelte/src/lib/Checkbox.svelte. */",
  ".st-choice--checkbox {",
  "  font-size: var(--st-component-selection-choiceLabelFontSize, 0.9375rem);",
  "  line-height: var(--st-component-selection-choiceLabelLineHeight, normal);",
  "}",
  "",
  ".st-choice--checkbox .st-choice__input {",
  "  font: inherit;",
  "  margin: 0.125rem 0 0;",
  "  margin: calc((1lh - 1rem) / 2) 0 0;",
  "}",
  "",
  "/* One label line high, content centred: a count Badge sits on the same axis",
  "   as the box and the label, even when it is taller than the line. */",
  ".st-choice--checkbox .st-choice__trailing {",
  "  height: 1lh;",
  "}",
  "",
  ".st-choice--checkbox .st-choice__help {",
  "  line-height: normal;",
  "}",
  "",
].join("\n");

// `:global(.st-icon)` -> `.st-icon`. Balanced-paren aware: Svelte also writes
// `:global(:where(...))`, which a single-level regex silently leaves in place.
// Comments are skipped so a doc comment that mentions the wrapper is left
// alone.
function unwrapGlobalOnce(css) {
  const at = css.indexOf(":global(");
  if (at === -1) return null;
  let depth = 0;
  for (let index = at + ":global".length; index < css.length; index += 1) {
    if (css[index] === "(") depth += 1;
    else if (css[index] === ")") {
      depth -= 1;
      if (depth === 0) {
        return css.slice(0, at) + css.slice(at + ":global(".length, index) + css.slice(index + 1);
      }
    }
  }
  throw new Error(`unbalanced :global( in the Svelte style block: ${css.slice(at, at + 80)}`);
}

function unwrapGlobal(css) {
  return css
    .split(/(\/\*[\s\S]*?\*\/)/)
    .map((part) => {
      if (part.startsWith("/*")) return part;
      let current = part;
      for (let next = unwrapGlobalOnce(current); next !== null; next = unwrapGlobalOnce(current)) {
        current = next;
      }
      return current;
    })
    .join("");
}

function dedent(block) {
  const lines = block.replace(/^\s*[\r\n]+/, "").replace(/[\r\n]+\s*$/, "").split(/\r?\n/);
  const indents = lines
    .filter((line) => line.trim() !== "")
    .map((line) => line.match(/^[ \t]*/)[0].length);
  const common = indents.length > 0 ? Math.min(...indents) : 0;
  return lines
    .map((line) => line.slice(common).replace(/[ \t]+$/, ""))
    .join("\n");
}

// A baseline can carry its rules in a stylesheet beside the component instead
// of a `<style>` block: `Icon`'s are all `:global(...)`, so nothing needs
// Svelte's scoping and they live in `icon.css`, which the component imports.
// A consumer's dev server then reads a real file rather than a virtual style
// module. The baseline of such a component is that stylesheet.
function importedStylesheets(source, dir, included) {
  const paths = [...source.matchAll(/import\s+"(\.\/[^"]+\.css)"/g)].map(([, imported]) => join(dir, imported));
  return paths.filter(path => {
    if (included.has(path)) return false;
    included.add(path);
    return true;
  }).map(path => readFileSync(path, "utf8"));
}

export function styleBlocks(source, file = "component.svelte", dir, included = new Set()) {
  const blocks = [...source.matchAll(STYLE_BLOCK)].map((match) => match[1]);
  // IconButton shares its button styles with diagram controls and imports the link rules separately.
  const imported = dir === undefined ? [] : importedStylesheets(source, dir, included);
  if (!blocks.length && !imported.length) {
    throw new Error(`${file}: no <style> block to compose from the Svelte baseline`);
  }
  return [...blocks, ...imported].map((css) => unwrapGlobal(dedent(css)));
}

export function composeStyles(svelteLibDir = defaultSvelteLibDir, baseline = coverage(exportedComponents(), svelteLibDir)) {
  const included = new Set();
  const sections = baseline.map((name) => {
    const external = EXTERNAL_BASELINES[name];
    if (external !== undefined) {
      const css = unwrapGlobal(dedent(readFileSync(external, "utf8")));
      return `/* --- ${name}: packages/carousel-core/src/carousel.css --- */\n${css}`;
    }
    const relative = `packages/components-svelte/src/lib/${name}.svelte`;
    const source = readFileSync(join(svelteLibDir, `${name}.svelte`), "utf8");
    const css = styleBlocks(source, relative, svelteLibDir, included).join("\n\n");
    return `/* --- ${name}: ${relative} --- */\n${css}`;
  });
  return `${HEADER}\n${sections.join("\n\n")}\n\n${PORT_RULES}`;
}

export function checkStyles(dir = packageDir, svelteLibDir = defaultSvelteLibDir, baseline = coverage(exportedComponents(dir), svelteLibDir)) {
  const target = join(dir, "src", "styles.css");
  const expected = composeStyles(svelteLibDir, baseline);
  if (!existsSync(target)) {
    return { violations: [`src/styles.css is missing; run node scripts/build-styles.mjs --write`] };
  }
  const actual = readFileSync(target, "utf8");
  if (actual === expected) return { violations: [] };
  const actualLines = actual.split("\n");
  const expectedLines = expected.split("\n");
  const index = expectedLines.findIndex((line, position) => line !== actualLines[position]);
  return {
    violations: [
      `src/styles.css is stale against the Svelte baselines (first difference at line ${index + 1}: ` +
        `have ${JSON.stringify(actualLines[index] ?? null)}, want ${JSON.stringify(expectedLines[index] ?? null)}). ` +
        `Run: node scripts/build-styles.mjs --write`,
    ],
  };
}

function writeStyles(dir = packageDir, svelteLibDir = defaultSvelteLibDir) {
  const css = composeStyles(svelteLibDir);
  writeFileSync(join(dir, "src", "styles.css"), css);
  return { bytes: Buffer.byteLength(css), components: coverage(exportedComponents(dir), svelteLibDir).length };
}

function copyStyles(dir = packageDir) {
  const source = join(dir, "src", "styles.css");
  const target = join(dir, "dist", "styles.css");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readFileSync(source));
  return { bytes: Buffer.byteLength(readFileSync(source)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv.find((value) => ["--write", "--check", "--copy"].includes(value));
  if (mode === undefined) {
    console.log("usage: node scripts/build-styles.mjs --write | --check | --copy");
    process.exit(2);
  }
  if (mode === "--write") {
    const { bytes, components } = writeStyles();
    console.log(`[build-styles] wrote src/styles.css (${components} Svelte baselines, ${bytes} bytes).`);
  } else if (mode === "--copy") {
    if (!existsSync(join(packageDir, "dist"))) {
      console.error("[build-styles] dist/ is missing: run the TypeScript build first.");
      process.exit(1);
    }
    const { bytes } = copyStyles();
    console.log(`[build-styles] copied src/styles.css to dist/styles.css (${bytes} bytes).`);
  } else {
    const { violations } = checkStyles();
    if (violations.length > 0) {
      for (const violation of violations) console.error(`[build-styles] ${violation}`);
      process.exit(1);
    }
    console.log(`[build-styles] src/styles.css matches the ${coverage().length} Svelte baselines.`);
  }
}
