// Scaffold checks of the component stylesheet: it is composed from the Svelte
// baselines, so a hand edit, a missing file or a baseline that gained a rule
// fails here rather than in a consumer's browser.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkStyles, composeStyles, coverage, EXTERNAL_BASELINES, styleBlocks } from "./build-styles.mjs";

const packageDir = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

test("the committed src/styles.css is the composition of the Svelte baselines", () => {
  assert.deepEqual(checkStyles().violations, []);
});

test("every composed component is a Svelte baseline with a style block or an imported stylesheet", () => {
  const composed = coverage();
  // The port's own surface, not a subset of it: a component that ships without
  // its rules is what an unstyled Accordion looks like in a consumer's browser.
  assert.ok(composed.includes("Accordion"), "the coverage drops Accordion, which the port exports");
  assert.ok(composed.includes("DataTable"), "the coverage drops DataTable, which the port exports");
  assert.ok(composed.includes("Carousel"), "the coverage drops Carousel, which the port exports");
  for (const name of composed) {
    // A component with an external baseline (Carousel: the carousel-core
    // stylesheet its Svelte component carries no <style> block for) is
    // checked against that file instead of a Svelte style block.
    const external = EXTERNAL_BASELINES[name];
    if (external !== undefined) {
      assert.match(
        readFileSync(external, "utf8"),
        /\.st-carousel \{/,
        `${name}'s external baseline carries no .st-carousel rule`,
      );
      continue;
    }
    const source = readFileSync(
      resolve(packageDir, "..", "components-svelte", "src", "lib", `${name}.svelte`),
      "utf8",
    );
    // Real markup or a real import, never a mention in a comment: `Icon`'s
    // prose explains why its rules moved out of a `<style>` block.
    const hasBlock = /<style[^>]*>/.test(source);
    const importsStylesheet = /import\s+"\.\/[^"]+\.css"/.test(source);
    assert.ok(
      hasBlock || importsStylesheet,
      `${name}.svelte has neither a <style> block nor an imported stylesheet`,
    );
  }
});

test("a component that imports a stylesheet composes it as its baseline", () => {
  const work = mkdtempSync(join(tmpdir(), "preact-styles-"));
  try {
    mkdirSync(join(work, "src"));
    writeFileSync(
      join(work, "Linked.svelte"),
      "<script lang=\"ts\">\n  import \"./linked.css\";\n</script>\n<div class=\"st-linked\"></div>\n",
    );
    writeFileSync(
      join(work, "linked.css"),
      "/* the rules a dev server reads from disk */\n:where(.st-linked) {\n  color: red;\n}\n",
    );
    assert.deepEqual(styleBlocks(readFileSync(join(work, "Linked.svelte"), "utf8"), "Linked.svelte", work), [
      "/* the rules a dev server reads from disk */\n:where(.st-linked) {\n  color: red;\n}",
    ]);
    assert.match(composeStyles(work, ["Linked"]), /where\(\.st-linked\) \{\n  color: red;/);
    const mixed = readFileSync(join(work, "Linked.svelte"), "utf8") + "<style>.local { display: flex; }</style>";
    assert.deepEqual(styleBlocks(mixed, "Linked.svelte", work), [
      ".local { display: flex; }",
      "/* the rules a dev server reads from disk */\n:where(.st-linked) {\n  color: red;\n}",
    ]);
    // A missing stylesheet still fails loudly rather than composing nothing.
    rmSync(join(work, "linked.css"));
    assert.throws(() => composeStyles(work, ["Linked"]), /ENOENT/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("Checkbox keeps the React first-line offset after the Radio baseline", () => {
  const css = readFileSync(resolve(packageDir, "src/styles.css"), "utf8");
  const react = readFileSync(resolve(packageDir, "../components-react/src/styles.css"), "utf8");
  const marker = "/* --- Checkbox vertical centring";
  const start = css.indexOf(marker);
  assert.ok(start > css.lastIndexOf("/* --- Radio:"));
  const expected = react.slice(react.indexOf(marker), react.indexOf("/* LevelMap */")).trimEnd();
  assert.equal(css.slice(start).trimEnd(), expected);
});

test("the two screens carry their own layout rules", () => {
  const css = readFileSync(resolve(packageDir, "src", "styles.css"), "utf8");
  for (const selector of [
    ".st-lrp {",
    ".st-lrp__body",
    ".st-lrp__aside",
    ".st-lrp__toolbar",
    ".st-op {",
    ".st-op__kpi-row",
    ".st-op__dl",
    ".st-sidenav ul",
    ".st-breadcrumb__separator",
  ]) {
    assert.ok(css.includes(selector), `src/styles.css is missing ${selector}`);
  }
});

test(":global() wrappers are unwrapped, comments are kept", () => {
  assert.deepEqual(
    styleBlocks(
      [
        "<style>",
        "  /* .st-a > :global(.st-b) stays readable in a comment */",
        "  .st-a > :global(.st-b) { color: red; }",
        "</style>",
      ].join("\n"),
      "fixture.svelte",
    ),
    ["/* .st-a > :global(.st-b) stays readable in a comment */\n.st-a > .st-b { color: red; }"],
  );
  // The real Button baseline uses the wrapper for its glyph; the generated file
  // must carry the plain selector. Comments keep their prose, so the wrapper
  // they may quote is read away before the "no wrapper survives" check.
  const css = readFileSync(resolve(packageDir, "src", "styles.css"), "utf8");
  assert.ok(css.includes(".st-button > .st-icon"));
  assert.ok(!css.replace(/\/\*[\s\S]*?\*\//g, "").includes(":global("));
});

test("a component with no style block is a composition error, not an empty section", () => {
  const work = mkdtempSync(join(tmpdir(), "preact-styles-"));
  try {
    writeFileSync(join(work, "Empty.svelte"), "<script lang=\"ts\">let x = 1;</script>\n<div>{x}</div>\n");
    assert.throws(() => composeStyles(work, ["Empty"]), /no <style> block/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a stale or missing stylesheet fails the check with the line that differs", () => {
  const work = mkdtempSync(join(tmpdir(), "preact-styles-"));
  try {
    const lib = join(work, "svelte-lib");
    mkdirSync(lib);
    writeFileSync(join(lib, "Widget.svelte"), "<style>\n  .st-widget {\n    color: red;\n  }\n</style>\n");
    mkdirSync(join(work, "src"));

    assert.match(checkStyles(work, lib, ["Widget"]).violations[0], /styles\.css is missing/);

    writeFileSync(join(work, "src", "styles.css"), composeStyles(lib, ["Widget"]));
    assert.deepEqual(checkStyles(work, lib, ["Widget"]).violations, []);

    // A hand edit: the header survives, one declaration diverges.
    const handEdited = composeStyles(lib, ["Widget"]).replace("color: red;", "color: blue;");
    writeFileSync(join(work, "src", "styles.css"), handEdited);
    const [violation] = checkStyles(work, lib, ["Widget"]).violations;
    assert.match(violation, /stale against the Svelte baselines/);
    assert.match(violation, /color: blue/);
    assert.match(violation, /color: red/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("DiagramSceneFigure composes the link-layer and drawing baselines it renders inline", () => {
  const composed = coverage();
  assert.ok(composed.includes("DiagramLinkLayer"), "coverage drops DiagramLinkLayer, whose edge rules the port renders");
  assert.ok(composed.includes("DiagramDrawing"), "coverage drops DiagramDrawing, whose svg rules the port renders");
  const css = readFileSync(resolve(packageDir, "src", "styles.css"), "utf8");
  for (const selector of [
    ".st-diagramSceneFigure-edge {",
    ".st-diagramSceneFigure-edges {",
    '.st-diagramSceneFigure-edge[data-connector-mode="r7"]',
    ".st-diagramArchimate-svg",
  ]) {
    assert.ok(css.includes(selector), `src/styles.css is missing ${selector}`);
  }
  // A mapped part that is missing, or carries no styles, is a composition
  // error rather than a silently shorter sheet.
  const work = mkdtempSync(join(tmpdir(), "preact-styles-"));
  try {
    assert.throws(() => coverage(["DiagramSceneFigure"], work), /DiagramDrawing.*is missing/);
    writeFileSync(join(work, "DiagramLinkLayer.svelte"), "<div></div>\n");
    writeFileSync(join(work, "DiagramDrawing.svelte"), "<style>\n  .st-diagramArchimate-svg { height: 100%; }\n</style>\n");
    assert.throws(() => coverage(["DiagramSceneFigure"], work), /DiagramLinkLayer/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("Hero uses theme fallbacks for the overlay and inherits the intro link colour", () => {
  const css = readFileSync(resolve(packageDir, "src", "styles.css"), "utf8");
  const hero = css.split("/* --- Hero:")[1].split("/* ---")[0];
  assert.match(hero, /var\(\s*--st-component-hero-overlay,/);
  assert.match(hero, /--st-semantic-gradient-hero/);
  assert.match(hero, /--st-component-hero-overlayOpacity, 0\.9/);
  assert.deepEqual(hero.split("\n").filter((line) => /#[0-9a-f]{3,8}\b/i.test(line) && !/var\(/.test(line)), []);

  const intro = hero.split(".st-hero__intro {")[1].split("}")[0];
  assert.match(intro, /--st-component-link-text: currentColor;/);
  assert.match(intro, /--st-component-link-hoverText: currentColor;/);
});
