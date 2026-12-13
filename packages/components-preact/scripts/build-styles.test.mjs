// Scaffold checks of the component stylesheet: it is composed from the Svelte
// baselines, so a hand edit, a missing file or a baseline that gained a rule
// fails here rather than in a consumer's browser.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BASELINE, checkStyles, composeStyles, styleBlocks } from "./build-styles.mjs";

const packageDir = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

test("the committed src/styles.css is the composition of the Svelte baselines", () => {
  assert.deepEqual(checkStyles().violations, []);
});

test("every baseline component is a Svelte baseline with a style block", () => {
  for (const name of BASELINE) {
    const source = readFileSync(
      resolve(packageDir, "..", "components-svelte", "src", "lib", `${name}.svelte`),
      "utf8",
    );
    assert.ok(source.includes("<style"), `${name}.svelte has no <style> block`);
  }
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
  // must carry the plain selector.
  const css = readFileSync(resolve(packageDir, "src", "styles.css"), "utf8");
  assert.ok(css.includes(".st-button > .st-icon"));
  assert.ok(!css.includes(":global("));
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
