/**
 * Component CSS coverage of `@sentropic/design-system-preact`, as a function
 * over a `dist/` directory — so the package test and a seeded directory are
 * checked by the same rule.
 *
 * WHY THIS EXISTS, IN ONE LINE OF HISTORY. The stylesheet is composed from the
 * Svelte baselines (`scripts/build-styles.mjs`) and once covered only the
 * components the two screens render: `Accordion` shipped with no rule at all
 * and nothing noticed until a browser did. The gate that followed compared the
 * BLOCK of each class (`st-accordion__trigger` -> `st-accordion`), which lets a
 * component pass on a shared class of another one — `st-visually-hidden` alone
 * satisfied `DataTable` — and it read `.st-…` anywhere in the file, comments
 * included. Both holes are closed here:
 *
 * - selectors are parsed (comment stripping, then preludes of `{` blocks at any
 *   depth, at-rule preludes excluded), never substrings of the raw text;
 * - a component's OWN classes must be matched with their exact selector, and a
 *   named set of structural selectors per component must exist at all;
 * - a module `dist/index.js` exports but `dist/` does not contain is a finding,
 *   not a `continue` — the gate cannot be satisfied by absence;
 * - the four `NO_OWN_CSS` exceptions are each validated against what their
 *   module really renders, and the exception table and the checks must name the
 *   same components, so an exception cannot be added, dropped or silently
 *   outlive its reason.
 */

import { readFileSync } from "node:fs";

/** `st-<something>`, the prefix every component class of the DS carries. */
const COMPONENT_CLASS = /^st-[A-Za-z0-9_-]+$/;

/** The BEM block of a class or selector: `st-accordion__trigger` -> `st-accordion`. */
export function block(value) {
  return value.replace(/(__|--).*$/, "").replace(/[-_]+$/, "");
}

/**
 * The class names a module renders. Quoted strings and the static head of a
 * template literal both count, so `classNames("st-accordion", \\`st-accordion--${size}\\`)`
 * yields `st-accordion` either way. The literal pattern is escape-aware: a
 * `\\"` inside a string must not end it, or the pairing shifts for the rest of
 * the file and a real class is read as prose (`MenuPopover` was missed that
 * way).
 */
const STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g;

export function classLiterals(text) {
  const found = new Set();
  for (const match of text.matchAll(STRING)) {
    for (const token of match[0].slice(1, -1).split("${")[0].split(/\s+/)) {
      if (COMPONENT_CLASS.test(token)) found.add(token);
    }
  }
  return [...found];
}

/** Shared utility classes that must never excuse a component's own unstyled block. */
const SHARED_UTILITY_BLOCKS = new Set(["st-visually-hidden"]);

/** Normalize a block or export name for own-block matching (`st-empty-state` === `st-EmptyState`). */
function canonicalBlock(value) {
  return value.toLowerCase().replace(/-/g, "");
}

/**
 * Strip CSS attribute selectors (`[...]`) and quoted strings from a selector
 * prelude before extracting class selectors, so `[data-x=".st-fake"]` or
 * `[data-x="].st-fake"]` never registers `.st-fake` as a class selector.
 */
function stripAttributeSelectors(selector) {
  let out = "";
  let bracketDepth = 0;
  let quote = null;
  for (let index = 0; index < selector.length; index += 1) {
    const character = selector[index];
    if (quote) {
      if (character === "\\" && index + 1 < selector.length) {
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "[") {
      bracketDepth += 1;
      continue;
    }
    if (character === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
      continue;
    }
    if (bracketDepth === 0) out += character;
  }
  return out;
}

/**
 * One CSS escape at `text[start]` (a `\`): either `\` + one character, or `\` +
 * one to six hex digits, optionally followed by the whitespace that ends them.
 * Returns the character it stands for and the index just past it, so a tokenizer
 * reads `.foo\\.st-fake` and `.foo\\2e st-fake` as the single identifier
 * `foo.st-fake` — which names no component class — instead of as a class
 * boundary followed by a `st-fake` that no rule of the stylesheet ever defines.
 */
function readCssEscape(text, start) {
  let index = start + 1;
  if (!/[0-9a-fA-F]/.test(text[index] ?? "")) {
    return { value: text[index] ?? "", end: index + 1 };
  }
  let hex = "";
  while (hex.length < 6 && /[0-9a-fA-F]/.test(text[index] ?? "")) {
    hex += text[index];
    index += 1;
  }
  if (/\\s/.test(text[index] ?? "")) index += 1;
  const code = Number.parseInt(hex, 16);
  return { value: code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\\uFFFD", end: index };
}

/**
 * The class names a selector really names, CSS-escape aware. A backslash escapes
 * what follows it, so the escaped dot of `.foo\\.st-fake` belongs to the
 * identifier `foo.st-fake` and starts no selector; the regex this replaced read
 * it as a class separator and registered a `st-fake` class the stylesheet never
 * defines, which is enough to make the coverage gate pass over a component that
 * has no rule.
 */
function selectorClasses(selector) {
  const names = [];
  let index = 0;
  while (index < selector.length) {
    if (selector[index] === "\\") {
      index = readCssEscape(selector, index).end;
      continue;
    }
    if (selector[index] !== ".") {
      index += 1;
      continue;
    }
    index += 1;
    let name = "";
    while (index < selector.length) {
      if (selector[index] === "\\") {
        const escape = readCssEscape(selector, index);
        name += escape.value;
        index = escape.end;
        continue;
      }
      // An unescaped `.`, `[`, `:`, `>`… ends the identifier. Everything else,
      // non-ASCII included, belongs to it.
      if (!/[A-Za-z0-9_-]/.test(selector[index]) && selector.charCodeAt(index) < 0x80) break;
      name += selector[index];
      index += 1;
    }
    if (name !== "") names.push(name);
  }
  return names;
}

/**
 * The stylesheet, parsed: every selector prelude, and the `st-` classes those
 * selectors name. Comments are removed first — a rule that only exists in prose
 * styles nothing — at-rule preludes (`@layer st-icon`, `@media …`) are kept out
 * of the selector list while the rules INSIDE them are read normally, attribute
 * selectors (`[attr=".st-…"]`) are stripped so class-shaped strings inside them
 * never count as class selectors, and class names are tokenized with CSS escape
 * rules so an escaped dot never splits an identifier into a class of its own.
 */
export function parseStylesheet(css) {
  const selectors = [];
  let buffer = "";
  let depth = 0;
  let quote = null;
  for (let index = 0; index < css.length; index += 1) {
    const character = css[index];
    if (quote) {
      buffer += character;
      if (character === "\\" && index + 1 < css.length) {
        index += 1;
        buffer += css[index];
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "/" && css[index + 1] === "*") {
      const end = css.indexOf("*/", index + 2);
      if (end === -1) break;
      index = end + 1;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      buffer += character;
      continue;
    }
    if (character === "{") {
      const prelude = buffer.trim();
      if (prelude && !prelude.startsWith("@")) selectors.push(prelude.replace(/\s+/g, " "));
      buffer = "";
      depth += 1;
    } else if (character === "}") {
      buffer = "";
      depth = Math.max(0, depth - 1);
    } else if (character === ";" && depth === 0) {
      buffer = "";
    } else {
      buffer += character;
    }
  }
  const classes = new Set();
  for (const selector of selectors) {
    for (const name of selectorClasses(stripAttributeSelectors(selector))) {
      if (COMPONENT_CLASS.test(name)) classes.add(name);
    }
  }
  return { selectors, classes, blocks: new Set([...classes].map(block)) };
}

/** `dist/index.js`: exported name -> the module it comes from. */
export function exportedModules(entryText) {
  const modules = new Map();
  for (const match of entryText.matchAll(/export\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
    for (const part of match[1].split(",")) {
      const item = part.trim();
      if (item === "") continue;
      const [local, alias] = item.split(/\s+as\s+/);
      modules.set(alias ?? local, match[2]);
    }
  }
  return modules;
}

/**
 * The selectors each component must have rules for. Not the whole stylesheet:
 * the structural selectors whose loss is invisible in a screenshot of the two
 * screens (the #449 regression was `Accordion` losing `__trigger`, `__icon` and
 * `__panel`), plus one block selector for every composed baseline.
 */
export const EXPECTED_SELECTORS = {
  Accordion: [
    "st-accordion",
    "st-accordion__trigger",
    "st-accordion__icon",
    "st-accordion__panel",
    "st-accordion__item--open"
  ],
  Badge: ["st-badge", "st-badge--success", "st-badge--warning", "st-badge--circle"],
  Button: ["st-button", "st-button--primary", "st-button--secondary", "st-button--ghost", "st-button--lg"],
  DataTable: [
    "st-dataTable",
    "st-dataTable__empty",
    "st-dataTable__pager",
    "st-dataTable__pagerBtn",
    "st-dataTable__range",
    "st-dataTable__row--clickable"
  ],
  Icon: ["st-icon"],
  IconButton: ["st-iconButton", "st-iconButton--touch"],
  Search: ["st-search", "st-search__control", "st-search__icon", "st-search__clear"]
};

/**
 * What each `NO_OWN_CSS` entry claims, as a predicate over what its module
 * really renders. The keys must equal the keys of `NO_OWN_CSS`: an exception
 * with no check is an unverified claim, and a check with no exception is a
 * stale one.
 */
export const EXCEPTION_CHECKS = {
  Inline: {
    claimed: "a Flex wrapper whose layout rides inline styles: its class is styled nowhere",
    holds: (literals, classes) => literals.length > 0 && literals.every((literal) => !classes.has(literal))
  },
  Stack: {
    claimed: "a Flex wrapper whose layout rides inline styles: its class is styled nowhere",
    holds: (literals, classes) => literals.length > 0 && literals.every((literal) => !classes.has(literal))
  },
  MenuTriggerButton: {
    claimed: "renders IconButton's markup, which the composed IconButton baseline styles",
    holds: (literals, classes) =>
      literals.length > 0 &&
      literals.every((literal) => literal === "st-iconButton" || literal.startsWith("st-iconButton--")) &&
      classes.has("st-iconButton")
  },
  NavDrawer: {
    claimed: "renders no `st-` class of its own",
    holds: (literals) => literals.length === 0
  }
};

/**
 * Everything the gate knows how to say about one `dist/`. The caller asserts
 * each finding list is empty, so a failure names the component and the selector
 * rather than "coverage is broken".
 */
export function coverageFindings({ distDir, entryText, stylesheet, noOwnCss, expectedSelectors = EXPECTED_SELECTORS, exceptionChecks = EXCEPTION_CHECKS }) {
  const { classes, blocks } = parseStylesheet(stylesheet);
  const modules = exportedModules(entryText);

  const missingModules = [];
  const ownClassGaps = [];
  const rendered = new Map();
  for (const [name, specifier] of [...modules].sort()) {
    const file = `${distDir}/${specifier.replace(/^\.\//, "")}`;
    const source = readFileIfPresent(file);
    if (source === null) {
      missingModules.push(`${name} -> ${specifier}`);
      continue;
    }
    const literals = classLiterals(source);
    rendered.set(name, literals);
    if (name in noOwnCss) continue;
    // A module that renders no `st-` class is a helper, a constant or a
    // context — nothing for a stylesheet to cover.
    if (literals.length === 0) continue;
    // Ignore DOM-id prefixes (`st-accordion-trigger-${id}` -> `st-accordion-trigger-`)
    // that have no BEM separator (`__` / `--`), while keeping BEM modifier prefixes
    // (`st-accordion--`) and concrete classes.
    const classCandidates = literals.filter((literal) => !(literal.endsWith("-") && !literal.includes("__") && !literal.includes("--")));
    const renderedBlocks = [...new Set((classCandidates.length > 0 ? classCandidates : literals).map(block))];
    // Own-block rule: when a component renders a block matching its own export
    // name (`Card` -> `st-card`, `EmptyState` -> `st-empty-state`), THAT block
    // must be styled — a shared utility (`st-visually-hidden`) or another
    // component's class (`st-button`) cannot excuse it. For components whose
    // block is abbreviated (`ListReportPage` -> `st-lrp`, `Checkbox` ->
    // `st-choice`), every non-utility block they render must be styled.
    const expectedOwn = canonicalBlock(`st-${name}`);
    const ownBlocks = renderedBlocks.filter((candidate) => canonicalBlock(candidate) === expectedOwn);
    if (ownBlocks.length > 0) {
      if (ownBlocks.some((candidate) => blocks.has(candidate))) continue;
      ownClassGaps.push(`${name} (${ownBlocks.join(", ")})`);
      continue;
    }
    const specificBlocks = renderedBlocks.filter((candidate) => !SHARED_UTILITY_BLOCKS.has(candidate));
    if (specificBlocks.length === 0) {
      ownClassGaps.push(`${name} (${renderedBlocks.join(", ")})`);
      continue;
    }
    const missingBlocks = specificBlocks.filter((candidate) => !blocks.has(candidate));
    if (missingBlocks.length === 0) continue;
    ownClassGaps.push(`${name} (${missingBlocks.join(", ")})`);
  }

  const expectedGaps = [];
  for (const [component, selectors] of Object.entries(expectedSelectors)) {
    for (const selector of selectors) {
      if (!classes.has(selector)) expectedGaps.push(`${component}: .${selector}`);
    }
  }

  const exceptionFindings = [];
  for (const name of Object.keys(noOwnCss)) {
    const reason = noOwnCss[name];
    const check = exceptionChecks[name];
    if (typeof reason !== "string" || reason.trim() === "") exceptionFindings.push(`${name}: NO_OWN_CSS carries no reason`);
    if (!check) {
      exceptionFindings.push(`${name}: listed in NO_OWN_CSS with no check in EXCEPTION_CHECKS`);
      continue;
    }
    if (!modules.has(name)) {
      exceptionFindings.push(`${name}: listed in NO_OWN_CSS but dist/index.js does not export it`);
      continue;
    }
    const literals = rendered.get(name);
    if (literals === undefined) {
      exceptionFindings.push(`${name}: its module is missing from dist/, so the exception cannot be checked`);
      continue;
    }
    if (!check.holds(literals, classes)) {
      exceptionFindings.push(`${name}: the exception no longer holds (${check.claimed}); it renders ${JSON.stringify(literals)}`);
    }
  }
  for (const name of Object.keys(exceptionChecks)) {
    if (!(name in noOwnCss)) exceptionFindings.push(`${name}: checked in EXCEPTION_CHECKS but absent from NO_OWN_CSS`);
  }

  return { modules: modules.size, classes: classes.size, missingModules, ownClassGaps, expectedGaps, exceptionFindings };
}

/** `readFileSync` that answers null instead of throwing, for the missing-module report. */
function readFileIfPresent(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}
