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
 * This gate reads the SHIPPED entry (`dist/index.js`), the class literals each
 * exported module renders, and the selectors of the shipped stylesheet, then
 * fails with the list of exports whose classes no rule matches.
 *
 * Two ways out of a finding, both explicit:
 * - the component has a Svelte baseline, so it belongs in the composition
 *   (`scripts/build-styles.mjs`, then `npm run styles:write`);
 * - it carries no component CSS of its own, so it goes into `NO_OWN_CSS` there
 *   with the reason (currently four: two `Flex` wrappers whose layout rides
 *   inline styles, as in the Svelte baseline and in the other ports, a
 *   button that renders `IconButton`'s classes, and a drawer that renders no
 *   `st-` class at all).
 *
 * Needs a built `dist/`; runs through the package script `test:dist`
 * (`node --test "tests/packaging/*.test.mjs"`).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { NO_OWN_CSS } from "../../scripts/build-styles.mjs";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const DIST = join(PACKAGE_DIR, "dist");

/** `st-<something>`, the prefix every component class of the DS carries. */
const COMPONENT_CLASS = /^st-[A-Za-z0-9_-]+$/;

/** The BEM block of a class or selector: `st-accordion__trigger` -> `st-accordion`. */
function block(value) {
  return value.replace(/(__|--).*$/, "").replace(/[-_]+$/, "");
}

/**
 * The class names a module renders. Quoted strings and the static head of a
 * template literal both count, so `classNames("st-accordion", \`st-accordion--${size}\`)`
 * yields `st-accordion` either way. The literal pattern is escape-aware: a
 * `\"` inside a string must not end it, or the pairing shifts for the rest of
 * the file and a real class is read as prose (`MenuPopover` was missed that
 * way).
 */
const STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g;

function classLiterals(text) {
  const found = new Set();
  for (const match of text.matchAll(STRING)) {
    for (const token of match[0].slice(1, -1).split("${")[0].split(/\s+/)) {
      if (COMPONENT_CLASS.test(token)) found.add(token);
    }
  }
  return [...found];
}

/** The blocks a stylesheet styles. */
function styledBlocks(css) {
  const found = new Set();
  for (const match of css.matchAll(/\.st-[A-Za-z0-9_-]+/g)) found.add(block(match[0].slice(1)));
  return found;
}

/** `dist/index.js`: exported name -> the module it comes from. */
function exportedModules() {
  const entry = join(DIST, "index.js");
  assert.ok(existsSync(entry), "dist/index.js is missing — run `npm run build` first");
  const modules = new Map();
  for (const match of readFileSync(entry, "utf8").matchAll(/export\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
    for (const part of match[1].split(",")) {
      const item = part.trim();
      if (item === "") continue;
      const [local, alias] = item.split(/\s+as\s+/);
      modules.set(alias ?? local, match[2]);
    }
  }
  return modules;
}

test("every component the package exports has its classes in dist/styles.css", () => {
  const stylesheet = join(DIST, "styles.css");
  assert.ok(existsSync(stylesheet), "dist/styles.css is missing — run `npm run build` first");
  const styled = styledBlocks(readFileSync(stylesheet, "utf8"));

  const exports = exportedModules();
  assert.ok(exports.size > 200, `only ${exports.size} exports read from dist/index.js — is this the real dist?`);

  const gaps = [];
  for (const [name, specifier] of [...exports].sort()) {
    const file = join(DIST, specifier.replace(/^\.\//, ""));
    if (!existsSync(file)) continue;
    const literals = classLiterals(readFileSync(file, "utf8"));
    // A module that renders no `st-` class is a helper, a constant or a
    // context — nothing for a stylesheet to cover.
    if (literals.length === 0 || name in NO_OWN_CSS) continue;
    if (literals.some((literal) => styled.has(block(literal)))) continue;
    gaps.push(`${name} (${literals.map(block).filter((value, index, all) => all.indexOf(value) === index).join(", ")})`);
  }

  assert.deepEqual(
    gaps,
    [],
    `${gaps.length} exported component(s) render a class no rule of dist/styles.css matches. ` +
      "Compose their Svelte baseline in scripts/build-styles.mjs (npm run styles:write), " +
      "or list them in its NO_OWN_CSS with the reason:\n  " +
      gaps.join("\n  "),
  );
});

test("the stylesheet covers the components the two screens do not render", () => {
  // The regression this file exists for: Accordion shipped with no rule at all
  // while `styles.css` looked complete for ListReportPage and ObjectPage.
  const css = readFileSync(join(DIST, "styles.css"), "utf8");
  for (const selector of [".st-accordion__trigger", ".st-accordion__icon", ".st-accordion__panel"]) {
    assert.ok(css.includes(selector), `dist/styles.css is missing ${selector}`);
  }
});
