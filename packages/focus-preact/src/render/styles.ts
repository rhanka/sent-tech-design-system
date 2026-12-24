/**
 * The CSS closure of an export.
 *
 * Three layers, in this order, each one filtered:
 *
 *  1. the Sent Tech theme blocks (light, automatic dark, explicit dark), cut
 *     down to the custom properties the other two layers actually read
 *     (transitively, through token aliases);
 *  2. the Focus layer (`src/render/focus.css`), filtered the same way: it is
 *     page frame plus the documented baseline of the four DS components that
 *     ship no CSS; the frame rules always stay;
 *  3. the DS rules of `packages/components-preact/src/styles.css` whose
 *     selector targets a component present in the dossier.
 *
 * Nothing is fetched, nothing is @import-ed, and the output is a function of
 * the component set alone: same set, same bytes.
 */

import { readFileSync } from "node:fs";
import {
  collectVariableReferences,
  filterRules,
  filterTokenDeclarations,
  findRule,
  parseStylesheet,
  selectorParts,
  selectorUsesClass,
  serializeStylesheet,
} from "./css.js";
import type { CssRule } from "./css.js";
import type { FocusPaths } from "../root.js";

/**
 * Class roots per component. Derived from the markup each adapter emits, not
 * from the component name: `DataTable` renders `st-dataTable` plus `st-cell`
 * decoration classes, which is why the mapping is written out. Both layers are
 * listed — the DS class roots and the Focus ones — so a build that drops a
 * component also drops the Focus baseline written for it.
 */
export const COMPONENT_STYLE_PREFIXES: { readonly [component: string]: readonly string[] } = {
  Card: ["focus-card", "st-card"],
  DataTable: ["focus-datatable", "st-cell", "st-dataTable", "st-dataTable-wrap", "st-visually-hidden"],
  Tabs: ["focus-tabs", "st-tabs"],
  Tag: ["focus-tag", "st-tag"],
  Tile: ["st-tile"],
};

/** Classes every export needs whatever the component set. */
const ALWAYS = ["st-visually-hidden"] as const;

/** Every component class the Focus layer may style, whatever the closure. */
const ALL_COMPONENT_PREFIXES = [...new Set(Object.values(COMPONENT_STYLE_PREFIXES).flat())].sort();

/**
 * The Focus layer is page frame plus DS baselines, so it is taken whole for the
 * frame and filtered for the components: a Card-only export must not ship the
 * tab or table baseline. A rule that references no component class at all
 * (`.focus-dossier`, `.focus-comments`, `[data-focus-island]`) always stays.
 */
function filterFocusRules(rules: readonly CssRule[], kept: readonly string[]): CssRule[] {
  const out: CssRule[] = [];
  for (const rule of rules) {
    if (rule.kind === "rule") {
      const used = ALL_COMPONENT_PREFIXES.filter((prefix) => selectorParts(rule.prelude).some((part) => selectorUsesClass(part, prefix)));
      if (used.every((prefix) => kept.includes(prefix))) out.push(rule);
      continue;
    }
    const inner = filterFocusRules(parseStylesheet(rule.body), kept);
    if (inner.length > 0) out.push({ prelude: rule.prelude, body: `\n${serializeStylesheet(inner)}`, kind: "at" });
  }
  return out;
}

const THEME_SELECTOR = '[data-st-theme="sent-tech"]';

/**
 * The dark token block of the theme stylesheet.
 *
 * `packages/themes` emits three blocks when a theme has `tokensDark`: the light
 * one on the theme selector, an automatic one under
 * `@media (prefers-color-scheme: dark)` and this explicit one on `:root`. The
 * explicit block is the flat, readable source of the dark VALUES, which is why
 * the export reads it rather than the cascade-dependent media body.
 */
const DARK_THEME_SELECTOR = ':root[data-color-mode="dark"]';

/**
 * `data-theme` override of the exported document: `light` keeps the light
 * tokens under a dark OS, `dark` asks for the dark ones under a light OS. Any
 * other value is ignored, so the reader's preference still decides.
 */
const DARK_OVERRIDE = '[data-theme="dark"]';
const LIGHT_OVERRIDE = ':not([data-theme="light"])';

export interface StyleInputs {
  readonly dsStylesheet: string;
  readonly themeStylesheet: string;
  readonly focusStylesheet: string;
}

export interface StyleBuild {
  readonly css: string;
  readonly bytes: number;
  readonly classes: string[];
  readonly tokens: string[];
  readonly rules: { theme: number; focus: number; ds: number };
}

export function readStyleInputs(paths: FocusPaths): StyleInputs {
  return {
    dsStylesheet: readFileSync(paths.dsStylesheet, "utf8"),
    themeStylesheet: readFileSync(paths.themesStylesheet, "utf8"),
    focusStylesheet: readFileSync(paths.focusStylesheet, "utf8"),
  };
}

export function classesFor(components: readonly string[]): string[] {
  const classes = new Set<string>(ALWAYS);
  for (const component of [...components].sort()) {
    for (const prefix of COMPONENT_STYLE_PREFIXES[component] ?? []) classes.add(prefix);
  }
  return [...classes].sort();
}

export function buildStylesFromInputs(components: readonly string[], inputs: StyleInputs): StyleBuild {
  const classes = classesFor(components);

  const dsRules = filterRules(parseStylesheet(inputs.dsStylesheet), classes);
  const dsText = dsRules.length === 0 ? "" : serializeStylesheet(dsRules);

  const focusRules = filterFocusRules(parseStylesheet(inputs.focusStylesheet), classes);
  const focusText = serializeStylesheet(focusRules);

  // Three theme blocks, all filtered down to the same token set: the light one
  // on the theme attribute, the automatic dark one (the reader's OS, still
  // overridable by `data-theme="light"`) and the explicit `data-theme="dark"`
  // one. Every colour is a DS token, so the two schemes differ only by VALUES.
  const themeRules = parseStylesheet(inputs.themeStylesheet);
  const themeRule = findRule(themeRules, THEME_SELECTOR);
  if (themeRule === undefined) throw new Error(`theme stylesheet has no ${THEME_SELECTOR} block`);
  const darkRule = findRule(themeRules, DARK_THEME_SELECTOR);
  if (darkRule === undefined) throw new Error(`theme stylesheet has no ${DARK_THEME_SELECTOR} block`);

  const referenced = collectVariableReferences(`${focusText}\n${dsText}`);
  const filtered = filterTokenDeclarations(themeRule.body, referenced);
  if (filtered.names.length === 0) throw new Error("the theme block contributed no custom property");
  // The dark block overrides the same properties the light one declares; a
  // token a theme only defines for light keeps its light value in the cascade.
  const dark = filterTokenDeclarations(darkRule.body, new Set(filtered.names));

  const lightBlock = `${THEME_SELECTOR} {\n  color-scheme: light;\n${filtered.text}\n}`;
  const automaticDarkBlock = [
    "@media (prefers-color-scheme: dark) {",
    `${THEME_SELECTOR}${LIGHT_OVERRIDE} {`,
    `  color-scheme: dark;\n${dark.text}`,
    "}",
    "}",
  ].join("\n");
  const explicitDarkBlock = `${THEME_SELECTOR}${DARK_OVERRIDE} {\n  color-scheme: dark;\n${dark.text}\n}`;
  const themeText = [lightBlock, automaticDarkBlock, explicitDarkBlock].join("\n\n");

  const css = [
    "/* DS–Focus component contracts v1.0 — bundled stylesheet (generated, do not edit). */",
    themeText,
    `/* Focus layer. */\n${focusText}`,
    dsText === "" ? "" : `/* Design system rules for ${[...components].sort().join(", ")}. */\n${dsText}`,
  ]
    .filter((part) => part !== "")
    .join("\n\n");

  return {
    css: `${css}\n`,
    bytes: Buffer.byteLength(css, "utf8") + 1,
    classes,
    tokens: [...filtered.names].sort(),
    rules: { theme: 3, focus: focusRules.length, ds: dsRules.length },
  };
}

export function buildStyles(components: readonly string[], paths: FocusPaths): StyleBuild {
  return buildStylesFromInputs(components, readStyleInputs(paths));
}
