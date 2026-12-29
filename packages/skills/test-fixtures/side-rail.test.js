import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const fixtures = join(import.meta.dirname, "side-rail");
const cli = join(import.meta.dirname, "../dist/cli.js");

async function gate(input, ...args) {
  try {
    return { ...await run(process.execPath, [cli, "check", input, "--no-side-rails", ...args]), code: 0 };
  } catch (error) {
    if (typeof error.code !== "number") throw error;
    return error;
  }
}

test("rendered gate refuses stylesheet, injected, dark, wide and shadow DOM side bars", async () => {
  for (const [file, selectors, widths, themes] of [
    ["embedded", [/article\.surface/], [390, 1440], ["light", "dark"]],
    ["script", [/article#injected/], [390, 1440], ["light", "dark"]],
    ["dark", [/article#dark/, /article#class-dark/], [390, 1440], ["dark"]],
    ["wide", [/article#wide/], [1440], ["light", "dark"]],
    ["shadow", [/aside#host >>> article#shadow/], [390, 1440], ["light", "dark"]]
  ]) {
    const result = await gate(join(fixtures, "rejected", file + ".html"));
    assert.equal(result.code, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.checked.length, 4);
    assert.ok(report.checked.every(({ elements }) => elements > 0));
    assert.equal(report.findings.length, selectors.length);
    for (const [index, finding] of report.findings.entries()) {
      assert.match(finding.location, selectors[index]);
      assert.match(finding.message, /Card or Alert.*badge or an icon/);
      assert.deepEqual(finding.message.match(/\d+px (?:light|dark)/g),
        widths.flatMap((width) => themes.map((theme) => `${width}px ${theme}`)));
      if (file === "embedded") assert.match(finding.location, /embedded\.html:5:/);
      if (file === "script") assert.match(finding.location, /:rendered DOM:/);
    }
  }
});

test("rendered gate covers physical forms and nested files and accepts the existing controls", async () => {
  const rejected = await gate(join(fixtures, "rejected"));
  assert.equal(rejected.code, 1, rejected.stderr);
  const report = JSON.parse(rejected.stdout);
  assert.equal(report.checked.length, 28);
  for (const id of ["inline", "logical-start", "logical-end", "right", "shorthand", "shadow",
    "before", "after", "important", "linked", "imported", "layered", "gradient", "child", "child-wrapper", "pseudo-border"]) {
    assert.ok(report.findings.some(({ location }) => new RegExp(`#${id}(?![\\w-])`).test(location)), id);
  }
  assert.ok(report.findings.some(({ location }) => location.includes("nested/404.html:2:")));
  const accepted = await gate(join(fixtures, "accepted"));
  assert.equal(accepted.code, 0, accepted.stderr);
  assert.deepEqual(JSON.parse(accepted.stdout).findings, []);
  assert.match(accepted.stderr, /390 px, light, \d+ element style inspections/);
  assert.match(accepted.stderr, /1440 px, dark, \d+ element style inspections/);
});

test("rendered gate accepts shipped component accents and flags them when rounded", async () => {
  const root = join(import.meta.dirname, "../../..");
  const components = ["Alert", "Quote", "DiagramCard"];
  const componentStyles = await Promise.all(components.map(async (name) => {
    const source = await readFile(join(root, "packages/components-svelte/src/lib", `${name}.svelte`), "utf8");
    const style = source.match(/<style>([\s\S]*?)<\/style>/)?.[1];
    assert.ok(style, `Missing styles for ${name}`);
    return style;
  }));
  const theme = await readFile(join(root, "packages/themes/css/sent-tech.css"), "utf8");
  const dir = await mkdtemp(join(tmpdir(), "side-rail-components-"));
  try {
    const page = join(dir, "index.html");
    const stylesheet = join(dir, "shipped-components.css");
    const css = [theme, ...componentStyles].join("\n");
    const html = await readFile(join(fixtures, "shipped-components.html"), "utf8");
    await Promise.all([writeFile(page, html), writeFile(stylesheet, css)]);
    const accepted = await gate(page);
    assert.equal(accepted.code, 0, accepted.stderr);
    assert.equal(JSON.parse(accepted.stdout).checked.length, 4);
    assert.doesNotMatch(accepted.stderr, /Warning:.*shipped-components\.css/);

    await writeFile(stylesheet, css + "\n.st-alert, .st-quote, .st-diagramCard { border-radius: 8px; }");
    const rounded = await gate(page);
    assert.equal(rounded.code, 1, rounded.stderr);
    const { findings } = JSON.parse(rounded.stdout);
    assert.equal(findings.length, 3);
    for (const className of ["st-alert", "st-quote", "st-diagramCard"]) {
      assert.ok(findings.some(({ location }) => location.includes(`.${className}:`) ||
        location.includes(`.${className}.`)), className);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rendered gate fails closed and retains coverage when some views fail", async () => {
  for (const [file, reason] of [
    ["incomplete/script.html", /Script error: Render did not finish/],
    ["incomplete/blocked.html", /Resource blocked by script-src/],
    ["missing.html", /ENOENT/]
  ]) {
    const result = await gate(join(fixtures, file));
    assert.equal(result.code, 2, result.stderr);
    assert.match(result.stderr, reason);
    assert.doesNotMatch(result.stderr, /0 finding\(s\)/);
    if (file === "missing.html") assert.equal(result.stdout, "");
    else {
      const { checked, unchecked } = JSON.parse(result.stdout);
      assert.equal(checked.length, file.endsWith("script.html") ? 2 : 0);
      assert.equal(checked.length + unchecked.length, 4);
    }
  }
  for (const flags of [["--fail-under", "0"], ["--tech"], ["--technical"]]) {
    const incompatible = await gate(join(fixtures, "accepted"), ...flags);
    assert.equal(incompatible.code, 2);
    assert.match(incompatible.stderr, /cannot be combined/);
  }
});

test("directory gate reports later pages and leads with findings when a page failed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "side-rail-mixed-"));
  try {
    await Promise.all([
      writeFile(join(dir, "a.html"), await readFile(join(fixtures, "incomplete/blocked.html"))),
      writeFile(join(dir, "b.html"), await readFile(join(fixtures, "rejected/embedded.html"))),
      writeFile(join(dir, "c.html"), "<!doctype html><main>Plain surface</main>"),
      symlink("b.html", join(dir, "linked.html"))
    ]);
    const result = await gate(dir);
    assert.equal(result.code, 2, result.stderr);
    const { checked, findings, unchecked } = JSON.parse(result.stdout);
    assert.deepEqual(checked.map(({ file }) => file), ["b.html", "c.html"].flatMap(
      (file) => Array(4).fill(join(dir, file))));
    assert.equal(findings.length, 1);
    assert.equal(unchecked.length, 5);
    assert.equal(unchecked.filter(({ file }) => file === join(dir, "a.html")).length, 4);
    assert.ok(unchecked.some(({ file, reason }) => file === join(dir, "linked.html") && /Symbolic link/.test(reason)));
    assert.match(result.stderr, /1 finding\(s\)[\s\S]*Not checked: .*a\.html/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rendered gate accepts same-document URLs and checks initially hidden content", async () => {
  const result = await gate(join(fixtures, "readiness/hash.html"));
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).checked.length, 4);

  const hidden = await gate(join(fixtures, "readiness/history-and-hidden.html"));
  assert.equal(hidden.code, 1, hidden.stderr);
  const report = JSON.parse(hidden.stdout);
  assert.equal(report.checked.length, 4);
  assert.deepEqual(report.findings.map(({ location }) => location.split("#").at(-1)),
    ["slide", "tab", "details", "dialog", "pseudo::before", "shadow"]);
  for (const view of report.checked) {
    assert.ok(view.hiddenElements >= 4);
    assert.ok(view.notChecked.includes("div#unmeasured (hidden surface geometry)"));
  }
  assert.match(hidden.stderr, /Not checked: div#unmeasured/);

  const reload = await gate(join(fixtures, "readiness/reload.html"));
  assert.equal(reload.code, 2, reload.stderr);
  assert.match(reload.stderr, /Page navigated to|Execution context was destroyed.*navigation/);

  const slides = await gate(join(fixtures, "readiness/dynamic-panels.html"));
  assert.equal(slides.code, 1, slides.stderr);
  const slideReport = JSON.parse(slides.stdout);
  assert.equal(slideReport.checked.length, 4);
  assert.ok(slideReport.checked.every(({ states }) => states.join() === "#overview,#example"));
  assert.equal(slideReport.findings.length, 1);
  assert.match(slideReport.findings[0].location, /article#example-panel/);
});

test("rendered gate stops waiting at readiness, including pages that keep making requests or mutating", async () => {
  const background = await gate(join(fixtures, "readiness/background-requests.html"));
  assert.equal(background.code, 1, background.stderr);
  const report = JSON.parse(background.stdout);
  assert.equal(report.checked.length, 4);
  assert.equal(report.findings.length, 1);
  assert.match(report.findings[0].location, /article#after-frames/);

  const busy = await gate(join(fixtures, "readiness/busy-frames.html"));
  assert.equal(busy.code, 0, busy.stderr);
  const { checked } = JSON.parse(busy.stdout);
  assert.equal(checked.length, 4);
  assert.ok(checked.every(({ notChecked }) => notChecked.some((item) =>
    /DOM was still changing/.test(item))));
  assert.match(busy.stderr, /Not checked: DOM was still changing/);
  assert.match(busy.stderr, /Warning: Fonts or animation frames did not settle/);
});

test("rendered gate rechecks cards mounted or restyled after the first inspection", async () => {
  const result = await gate(join(fixtures, "readiness/delayed-card.html"));
  assert.equal(result.code, 1, result.stderr);
  const { checked, findings } = JSON.parse(result.stdout);
  assert.equal(checked.length, 4);
  assert.deepEqual(findings.map(({ location }) => location.split(":").at(-1)).sort(),
    ["article#delayed", "article#restyled"]);
  assert.ok(checked.every(({ notChecked }) => notChecked.length === 0));
});

test("rendered gate warns on optional resources and errors when content rendered", async () => {
  const result = await gate(join(fixtures, "readiness/warnings.html"));
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).checked.length, 4);
  assert.match(result.stderr, /Warning: .*missing-icon\.ico/);
  assert.match(result.stderr, /Warning: Resource blocked by connect-src/);
  assert.match(result.stderr, /Warning: Console error: Optional feature unavailable/);
  assert.match(result.stderr, /Warning: Script error: Optional script failed/);

  const stylesheet = await gate(join(fixtures, "incomplete/resource.html"));
  assert.equal(stylesheet.code, 0, stylesheet.stderr);
  assert.match(stylesheet.stderr, /Warning: .*missing\.css/);
});
