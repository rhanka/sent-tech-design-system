/**
 * Component CSS coverage of `@sentropic/design-system-preact`.
 *
 * The port ships one stylesheet (`dist/styles.css`, exported as `./styles.css`)
 * where the Svelte package ships the `<style>` of each compiled component. That
 * difference is only harmless if the stylesheet covers what the barrel exports:
 * a consumer importing `Accordion` and nothing else must get the accordion
 * rules, exactly as the React, Vue and Angular ports already promise. It did
 * not — the file was composed from the eleven components the two screens
 * render, so `Accordion` came out unstyled and only a browser noticed.
 *
 * The rule lives in `scripts/styles-coverage.mjs` so a seeded directory can be
 * checked by the same code this file runs over the real `dist/`:
 *
 * - every export that renders an `st-` class has a rule, matched on PARSED
 *   selectors (a `.st-…` in a comment styles nothing, and used to count);
 * - the structural selectors of the components the consumer witness mounts
 *   (Accordion, Button, DataTable, Icon, IconButton, Badge, Search) exist by
 *   name, so losing `st-accordion__trigger` fails even if `st-accordion` stays;
 * - an export whose module is missing from `dist/` is a failure, not a skip;
 * - the four `NO_OWN_CSS` exceptions are validated against what their module
 *   really renders, and the exception table and the checks must name the same
 *   components.
 *
 * Two ways out of a finding, both explicit:
 * - the component has a Svelte baseline, so it belongs in the composition
 *   (`scripts/build-styles.mjs`, then `npm run styles:write`);
 * - it carries no component CSS of its own, so it goes into `NO_OWN_CSS` there
 *   with the reason (currently four: two `Flex` wrappers whose layout rides
 *   inline styles, as in the Svelte baseline and in the other ports, a button
 *   that renders `IconButton`'s classes, and a drawer that renders no `st-`
 *   class at all), AND a check in `EXCEPTION_CHECKS`.
 *
 * Needs a built `dist/`; runs through the package script `test:dist`
 * (`node --test "tests/packaging/*.test.mjs"`).
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { NO_OWN_CSS } from "../../scripts/build-styles.mjs";
import { coverageFindings, exportedModules, parseStylesheet } from "../../scripts/styles-coverage.mjs";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const DIST = join(PACKAGE_DIR, "dist");
const stylesheet = () => readFileSync(join(DIST, "styles.css"), "utf8");
const entry = () => readFileSync(join(DIST, "index.js"), "utf8");

test("the selectors are parsed, not read out of comments", () => {
  const parsed = parseStylesheet(
    [
      "/* .st-ghost { color: red } — a component that shipped only in prose */",
      "@layer st-icon {",
      "  .st-real, .st-real:hover { stroke-width: 1; }",
      "}",
      "@media (min-width: 40rem) {",
      "  .st-nested__part { display: block; }",
      "}",
      '@import url("data:text/css,.st-imported{}");'
    ].join("\n")
  );

  assert.deepEqual([...parsed.classes].sort(), ["st-nested__part", "st-real"]);
  assert.equal(parsed.selectors.includes(".st-ghost"), false, "a selector inside a comment must not count");
  assert.deepEqual([...parsed.blocks].sort(), ["st-nested", "st-real"]);
});

test("selector extraction ignores class-shaped strings inside attribute selectors", () => {
  const parsed = parseStylesheet(
    [
      '[data-foo=".st-attr-dq"] { color: red; }',
      "[data-foo='.st-attr-sq'] { color: red; }",
      "[data-foo=.st-attr-bare] { color: red; }",
      '[data-foo="a] .st-attr-bracket"] { color: red; }',
      '[data-foo="a\\"].st-attr-escaped"] { color: red; }',
      '.st-real[data-foo=".st-attr-sibling"] { display: block; }',
      '[data-state="open"].st-after-attr { display: flex; }',
      ':is(.st-inside-is, [data-x=".st-attr-is"]) { margin: 0; }'
    ].join("\n")
  );

  assert.deepEqual([...parsed.classes].sort(), ["st-after-attr", "st-inside-is", "st-real"]);
  assert.deepEqual([...parsed.blocks].sort(), ["st-after-attr", "st-inside-is", "st-real"]);
});

test("every component the package exports has its classes in dist/styles.css", () => {
  assert.ok(existsSync(join(DIST, "styles.css")), "dist/styles.css is missing — run `npm run build` first");
  const findings = coverageFindings({ distDir: DIST, entryText: entry(), stylesheet: stylesheet(), noOwnCss: NO_OWN_CSS });

  assert.ok(findings.modules > 200, `only ${findings.modules} exports read from dist/index.js — is this the real dist?`);
  assert.deepEqual(findings.missingModules, [], "dist/index.js exports a module dist/ does not contain");
  assert.deepEqual(
    findings.ownClassGaps,
    [],
    `${findings.ownClassGaps.length} exported component(s) render a class no rule of dist/styles.css matches. ` +
      "Compose their Svelte baseline in scripts/build-styles.mjs (npm run styles:write), " +
      "or list them in its NO_OWN_CSS with the reason:\n  " +
      findings.ownClassGaps.join("\n  ")
  );
});

test("each exported component has a root rule in dist/styles.css, even when child selectors survive", () => {
  const { modules } = JSON.parse(readFileSync(join(PACKAGE_DIR, "coverage-manifest.json"), "utf8"));
  const exports = exportedModules(entry());
  const { selectors } = parseStylesheet(stylesheet());
  const rules = new Set(selectors);
  // Most roots use .st-<lowerCamelCase>. Pin alternate spellings, shared
  // field wrappers and the two baselines that style a more specific root.
  const roots = {
    Checkbox: [".st-choice"],
    ConfirmDialog: [".st-modal.st-confirm-dialog"],
    DatePicker: [".st-datepicker"],
    EmptyState: [".st-empty-state"],
    ErrorSummary: [".st-error-summary"],
    FileUploader: [".st-field", ".st-fileUploader-field"],
    FormGroup: [".st-form-group"],
    GeoChart: [".st-geoMap"],
    HLCChart: [".st-hlcChart"],
    Icon: [':where(.st-icon[stroke="currentColor"])'],
    Input: [".st-field", ".st-control"],
    ListReportPage: [".st-lrp"],
    LoadingState: [".st-loading"],
    NavShell: [".st-navShell--rail"],
    ObjectPage: [".st-op"],
    OHLCChart: [".st-ohlcChart"],
    Radio: [".st-choice"],
    SideNav: [".st-sidenav"],
    SkeletonText: [".st-skeleton"],
    StackedBarChart: [".st-stackedBar"],
    TimePicker: [".st-timepicker"]
  };
  const missing = [];
  for (const { module: name, subpath } of modules) {
    if (subpath === "./diagram-view") {
      const entry = readFileSync(join(DIST, "DiagramView.js"), "utf8");
      assert.match(entry, /export function DiagramView\(/);
      assert.ok(!exports.has(name), "DiagramView must load on demand");
      const css = readFileSync(join(PACKAGE_DIR, "../diagram-canvas/contracts/host.css"), "utf8");
      assert.ok(parseStylesheet(css).selectors.includes(".st-diagramView"));
      continue;
    }
    assert.ok(exports.has(name), `dist/index.js is missing ${name}`);
    // ThemeProvider injects theme variables on a data attribute, with no root class.
    if (name === "ThemeProvider" || name in NO_OWN_CSS) continue;
    const expected = roots[name] ?? [`.st-${name[0].toLowerCase()}${name.slice(1)}`];
    for (const selector of expected) {
      if (!rules.has(selector)) missing.push(`${name}: ${selector}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("the structural selectors of the mounted components exist by name", () => {
  const findings = coverageFindings({ distDir: DIST, entryText: entry(), stylesheet: stylesheet(), noOwnCss: NO_OWN_CSS });
  assert.deepEqual(
    findings.expectedGaps,
    [],
    "dist/styles.css is missing selectors these components are defined by (the #449 regression was " +
      "Accordion losing its trigger, icon and panel):\n  " +
      findings.expectedGaps.join("\n  ")
  );
});

test("the published stylesheet includes the site typography fixture's markup", () => {
  const { classes } = parseStylesheet(stylesheet());
  for (const name of ["st-appShell", "st-hero__subtitle", "st-alert__title", "st-alert__message"]) {
    assert.ok(classes.has(name), `dist/styles.css is missing .${name}`);
  }
});

test("the four NO_OWN_CSS exceptions still hold", () => {
  const findings = coverageFindings({ distDir: DIST, entryText: entry(), stylesheet: stylesheet(), noOwnCss: NO_OWN_CSS });
  assert.deepEqual(Object.keys(NO_OWN_CSS).sort(), ["Inline", "MenuTriggerButton", "NavDrawer", "Stack"]);
  assert.deepEqual(
    findings.exceptionFindings,
    [],
    "a NO_OWN_CSS exception is stale or unverifiable:\n  " + findings.exceptionFindings.join("\n  ")
  );
});

test("selector extraction is CSS-escape aware: an escaped dot names no class", () => {
  // `.foo\.st-fake` is ONE identifier (`foo.st-fake`) — the escaped dot is part
  // of it, not a class separator. Read as a regex it registered `.st-fake`, a
  // class the stylesheet never defines, which was enough to satisfy a coverage
  // rule for a component that ships no CSS. `\2e` is the same dot in hex.
  const parsed = parseStylesheet(
    [
      ".foo\\.st-escaped { color: red; }",
      ".foo\\2e st-hex-escaped { color: red; }",
      ".st-real\\.part { color: red; }",
      ".st-real { color: red; }"
    ].join("\n")
  );

  assert.deepEqual([...parsed.classes].sort(), ["st-real"]);
  assert.deepEqual([...parsed.blocks].sort(), ["st-real"]);
});

test("an escaped-dot selector does not cover a component the stylesheet never styles", () => {
  const work = mkdtempSync(join(tmpdir(), "st-preact-styles-escapes-"));
  try {
    const dist = join(work, "dist");
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, "index.js"), 'export { Card } from "./Card.js";\n');
    writeFileSync(join(dist, "Card.js"), 'export const Card = () => h("div", { class: "st-card" });\n');
    writeFileSync(join(dist, "styles.css"), ".wrapper\\.st-card { display: block; }\n");

    const findings = coverageFindings({
      distDir: dist,
      entryText: readFileSync(join(dist, "index.js"), "utf8"),
      stylesheet: readFileSync(join(dist, "styles.css"), "utf8"),
      noOwnCss: {}
    });
    assert.deepEqual(
      findings.ownClassGaps,
      ["Card (st-card)"],
      "a selector that only names `st-card` through an escaped dot must not cover the component"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("the gate fails a seeded dist that a shared class used to excuse", () => {
  // The false green this gate exists for: components render their own class
  // alongside a shared utility (`st-visually-hidden`), while the stylesheet
  // keeps only `.st-visually-hidden` and comments. Both an expected-selector
  // component (`DataTable`) and a component outside `EXPECTED_SELECTORS`
  // (`Card`, plus an abbreviated-block component `CustomPanel`) must fail in
  // `ownClassGaps`.
  const work = mkdtempSync(join(tmpdir(), "st-preact-styles-"));
  try {
    const dist = join(work, "dist");
    mkdirSync(dist, { recursive: true });
    writeFileSync(
      join(dist, "index.js"),
      [
        'export { Card } from "./Card.js";',
        'export { CustomPanel } from "./CustomPanel.js";',
        'export { DataTable } from "./DataTable.js";',
        'export { Gone } from "./Gone.js";'
      ].join("\n")
    );
    writeFileSync(join(dist, "Card.js"), 'export const Card = () => h("div", { class: "st-card st-visually-hidden" });\n');
    writeFileSync(
      join(dist, "CustomPanel.js"),
      'export const CustomPanel = () => h("section", { class: "st-panel st-visually-hidden" });\n'
    );
    writeFileSync(
      join(dist, "DataTable.js"),
      'export const DataTable = () => h("td", { class: "st-dataTable__cell st-visually-hidden" });\n'
    );
    writeFileSync(
      join(dist, "styles.css"),
      [
        "/* .st-dataTable__cell { padding: 0 } .st-card { padding: 0 } */",
        '[data-hint=".st-card"] { display: block; }',
        ".st-visually-hidden { position: absolute; }"
      ].join("\n")
    );

    const findings = coverageFindings({
      distDir: dist,
      entryText: readFileSync(join(dist, "index.js"), "utf8"),
      stylesheet: readFileSync(join(dist, "styles.css"), "utf8"),
      noOwnCss: {}
    });
    assert.deepEqual(findings.missingModules, ["Gone -> ./Gone.js"], "a missing module must fail, not be skipped");
    assert.deepEqual(
      findings.ownClassGaps,
      ["Card (st-card)", "CustomPanel (st-panel)", "DataTable (st-dataTable)"],
      "a shared utility class, comment, or attribute selector must not excuse unstyled component blocks"
    );
    assert.ok(
      findings.expectedGaps.includes("DataTable: .st-dataTable__pager"),
      "the per-component selectors must be required, not inferred"
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
