/**
 * Value validator for TenantTheme (security lot).
 *
 * Tenant themes now arrive as JSON from apps (cv), so token *values* are
 * untrusted input. `assertTenantTheme` (schema.ts) only checks the shape
 * (id/label/mode presence, tokens presence). This module closes the remaining
 * hole: every leaf value must match a closed grammar for its token kind, so a
 * value can never break out of the `--var: value;` declaration that
 * `compileTheme` emits, nor close the surrounding `<style>` element.
 *
 * Grammar policy (per token kind):
 *  - colours: hex, rgb()/rgba(), hsl()/hsla(), or transparent / currentColor.
 *    LEGITIMATE EXTENSIONS (all observed in shipped themes, covered by tests):
 *    oklch(), color-mix(), linear-gradient() and var(--st-*) references.
 *  - lengths: px, rem, em, % or 0 (sign allowed where CSS allows it).
 *  - font stacks: quoted or bare family names, commas and generic families.
 *  - weights (incl. variable 650 observed in shipped themes), line heights,
 *    letter spacing (incl. negative and px values observed in shipped themes).
 *  - shadows: 2-4 lengths plus an optional colour, optional leading inset.
 *  - durations (ms/s) and easing keywords incl. cubic-bezier().
 *  - z-index integers; opacity 0-1; known enums (field.style,
 *    focus.strategy, underlineMode, selectAppearance, indicatorSide/Mode,
 *    textTransform/textDecoration, borderStyle, cursor, transition-property,
 *    transform).
 *  - selectChevron data-URI chevrons: every shipped filled-underline theme
 *    carries `url("data:image/svg+xml,...") no-repeat right <len> center`.
 *    Only that exact shape is accepted (percent-encoded svg+xml, no base64);
 *    any other url( is rejected. NOTE: shipped values contain a stray
 *    backslash before the closing quote (`...%3E\")`), an authoring quirk
 *    reproduced in every theme package; the grammar tolerates exactly that
 *    (optional single backslash), never a general backslash escape.
 *
 * Anything else — `}`, `;`, `<`, `>`, comments, newlines, backslashes,
 * `url(`, `expression(`, `@import`/`@…`, `!important`, `&`, `//`, `</style` —
 * is rejected with the token path.
 *
 * Documented deviations found by running every packages/theme-* through the
 * validator (each is a legitimate existing value, not an attack):
 *  - `inherit` accepted for `*Size` (link typography size, alert fontSize).
 *  - var(--st-*) names are camelCase beyond the top layers
 *    (e.g. --st-component-button-anatomy-density-sm-fontSize).
 *  - unitless `strokeWidth` ("2.25") is SVG user units, not a length.
 *  - `kickerTextTransform: "uppercase"` on diagram cards (derived compact
 *    and zone tokens alias it through var(--st-…), so text enums accept var).
 *  - `proposedDashArray: "4 5"` (and linkDashDashed/linkDashDotted/
 *    gapDashArray siblings) are SVG stroke-dasharrays: unitless number
 *    lists, not single lengths.
 *  - `readoutMinWidth: "4ch"` uses the ch unit (character count).
 *  - `diagramIcon.viewBox: "0 0 64 64"` and `flowArrowPath` are SVG
 *    geometry strings, matched by dedicated closed grammars.
 *  - layered comma-separated shadows (`"…/ 0.06), 0 1px 3px …/ 0.10)"`).
 *  - `transition-property: "all"` and the wider observed vocabulary
 *    (`border`, `background`, `opacity` next to the five base properties).
 *  - `indicatorMode: "background"` (assistant-ui, openrouter).
 *  - negative lengths (`focus.offset: "-2px"` on github, stellantis).
 *  - multi-value box lengths (`"0.875rem 0.75rem"` padding,
 *    `"0.75rem 0"` radius on stmicroelectronics).
 */

import type { TenantTheme } from "./schema.js";

export interface ThemeValueError {
  path: string;
  reason: string;
}

export type ThemeValidation =
  | { ok: true; theme: TenantTheme }
  | { ok: false; errors: ThemeValueError[] };

const ID_RE = /^[a-z0-9-]{1,64}$/;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_DEPTH = 10;
const MAX_ERRORS = 50;

// Printable label: 1-120 chars, no control characters and no angle brackets
// (the label may be rendered into HTML by consumers).
const LABEL_RE = /^[^\u0000-\u001F\u007F-\u009F<>]{1,120}$/;

// --- Grammar building blocks ------------------------------------------------

const N = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const SNUM = String.raw`(?:-?(?:\d+(?:\.\d+)?|\.\d+))`;
const PCT = String.raw`(?:\d+(?:\.\d+)?%|\.\d+%)`;
const HEX = String.raw`(?:#[0-9a-fA-F]{3}|#[0-9a-fA-F]{4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8})`;
const VAR = String.raw`var\(--st-[A-Za-z0-9-]+\)`;
const LEN = String.raw`(?:0|-?${N}(?:px|rem|em|%|ch))`;
const SLEN = String.raw`(?:0|${SNUM}(?:px|rem|em))`;
const COMP = String.raw`(?:${N}%?)`;

const RGB = String.raw`rgba?\(\s*${COMP}(?:\s+${COMP}\s+${COMP}|\s*,\s*${COMP}\s*,\s*${COMP})(?:\s*[,/]\s*${COMP})?\s*\)`;
const HSL =
  String.raw`hsla?\(\s*${N}(?:\s+${PCT}\s+${PCT}|\s*,\s*${PCT}\s*,\s*${PCT})(?:\s*[,/]\s*${COMP})?\s*\)`;
const OKLCH = String.raw`oklch\(\s*${PCT}\s+${N}\s+${N}(?:\s*/\s*${COMP})?\s*\)`;
const COLOR_ATOM = `(?:${HEX}|${RGB}|${HSL}|${OKLCH}|${VAR}|white|black|transparent|currentColor|inherit)`;
const COLOR_MIX = String.raw`color-mix\(\s*in\s+(?:oklch|srgb)\s*,\s*${COLOR_ATOM}\s+${N}%\s*,\s*${COLOR_ATOM}\s*\)`;
const GRAD_DIR = String.raw`(?:to(?:\s+(?:top|bottom|left|right)){1,2}|-?${N}deg)`;
const GRAD_STOP = `(?:${COLOR_ATOM}(?:\\s+${N}%?)?)`;
const GRADIENT = String.raw`linear-gradient\(\s*(?:${GRAD_DIR}\s*,\s*)?${GRAD_STOP}(?:\s*,\s*${GRAD_STOP})+\s*\)`;
const COLOR = `(?:${HEX}|${RGB}|${HSL}|${OKLCH}|${COLOR_MIX}|${GRADIENT}|${VAR}|transparent|currentColor|inherit)`;

const DURATION = String.raw`(?:${N}(?:ms|s))`;
const EASING = String.raw`(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\(\s*${N}\s*,\s*${N}\s*,\s*${N}\s*,\s*${N}\s*\))`;
const WEIGHT = String.raw`(?:normal|bold|bolder|lighter|inherit|[1-9]\d{0,2}|1000|${VAR})`;
const LINE_HEIGHT = String.raw`(?:normal|inherit|${N}%?|${N}(?:px|rem|em)|${VAR})`;
const LETTER_SPACING = String.raw`(?:normal|inherit|0|${SNUM}(?:px|rem|em|%)|${VAR})`;
const FONT_ITEM = String.raw`(?:'[^'\n\r]*'|"[^"\n\r]*"|[A-Za-z-][A-Za-z0-9-]*(?:\s+[A-Za-z-][A-Za-z0-9-]*)*)`;
const FONT_STACK = `(?:inherit|${VAR}|${FONT_ITEM}(?:\\s*,\\s*${FONT_ITEM})*)`;
const OPACITY = String.raw`(?:0(?:\.\d+)?|1(?:\.0+)?|\.\d+|${VAR})`;
const ZINDEX = String.raw`(?:-?\d+)`;
// Observed transition vocabulary across shipped themes: `all`, the five
// base properties, plus `border`, `background` and `opacity`.
// `outline-offset` joined with theme-beneva 0.2.0 on main
// (`"background-color, color, border-color, outline, outline-offset"`).
const TRANSITION_PROP = String.raw`(?:background-color|background|border-color|border|color|box-shadow|outline-color|outline-offset|outline|opacity)`;
const TRANSITION_LIST = `(?:all|${TRANSITION_PROP}(?:\\s*,\\s*${TRANSITION_PROP})*)`;
const TRANSFORM = `(?:none|translate[XY]\\(\\s*(?:0|${SNUM}(?:px|rem|em|%))\\s*\\))`;
const BORDER_STYLE = String.raw`(?:none|solid|dashed|dotted|double|inherit)`;
const BORDER = `(?:${LEN}\\s+${BORDER_STYLE}\\s+(?:${COLOR_ATOM}))`;
const SHADOW_COLOR = `(?:${HEX}|${RGB}|${HSL}|${OKLCH}|${VAR})`;
const SHADOW_SINGLE = String.raw`(?:inset\s+)?${SLEN}(?:\s+${SLEN}){1,3}(?:\s+${SHADOW_COLOR})?`;
// Layered shadows are legitimate: newer shipped themes stack two soft
// shadows (`"0 1px 2px rgb(20 17 37 / 0.06), 0 1px 3px rgb(20 17 37 / 0.10)"`).
const SHADOW = `${SHADOW_SINGLE}(?:\\s*,\\s*${SHADOW_SINGLE}){0,3}`;
// A bare colour is a valid outline-color: shipped diagram tokens use
// `flowFocusOutline: "#001f33"` alongside `2px solid …` focus outlines.
const OUTLINE = `(?:none|${COLOR_ATOM}|${BORDER})`;
// SVG path data (shipped `flowArrowPath: "M0 0L10 5L0 10Z"`): path commands,
// digits and separators only — never `;{}<>&` or quotes.
const PATH_DATA = String.raw`(?:[MmLlHhVvCcSsQqTtAaZz0-9eE\s.,+-]+)`;
// Percent-encoded svg+xml payload: letters, digits and the safe data-URI
// punctuation only. No raw `"`, `\` (handled separately), `<`, `>`, `&`,
// `;`, `{`, `}` or whitespace beyond plain spaces inside path data.
const SVG_DATA = String.raw`(?:[A-Za-z0-9%_.~*'()=+/, :?!-]*?)`;
const CHEVRON =
  `url\\("data:image/svg\\+xml(?:;charset=utf-8)?,${SVG_DATA}(?:\\\\)?"\\)\\s+no-repeat\\s+right\\s+(?:${LEN}\\s+center|0/${N}px\\s+auto)`;

const KEYWORDS = String.raw`(?:none|inherit|transparent|currentColor|auto|normal|solid)`;

const FULL = (body: string) => new RegExp(`^(?:${body})$`);

const RE = {
  color: FULL(COLOR),
  varRef: FULL(VAR),
  duration: FULL(`(?:${DURATION}|${VAR})`),
  easing: FULL(`(?:${EASING}|${VAR})`),
  weight: FULL(WEIGHT),
  lineHeight: FULL(LINE_HEIGHT),
  letterSpacing: FULL(LETTER_SPACING),
  fontStack: FULL(FONT_STACK),
  opacity: FULL(OPACITY),
  zIndex: FULL(ZINDEX),
  // Lengths that also accept `inherit`: shipped themes use inherit for
  // link typography size and alert fontSize (they follow the surrounding
  // text size instead of pinning one).
  // Both also accept bare numbers: shipped diagram geometry uses unitless
  // SVG pixel counts (`flowTargetMinSize: "24"`, `flowArrowWidth: "10"`).
  // Bare numbers cannot inject — they carry no punctuation at all.
  // Box lengths accept 1-4 space-separated values: shipped themes use
  // `"0.875rem 0.75rem"` padding and `"0.75rem 0"` per-side radius.
  length: FULL(`(?:${LEN}(?:\\s+${LEN}){0,3}|-?${N}|${VAR})`),
  size: FULL(`(?:${LEN}|-?${N}|inherit|${VAR})`),
  pathData: FULL(PATH_DATA),
  transitionList: FULL(TRANSITION_LIST),
  transform: FULL(`(?:${TRANSFORM}|${VAR})`),
  border: FULL(`(?:none|${COLOR_ATOM}|${BORDER})`),
  shadow: FULL(`(?:none|${SHADOW})`),
  outline: FULL(OUTLINE),
  chevron: FULL(`(?:none|${CHEVRON})`),
  keyword: FULL(KEYWORDS)
};

// Fallback for token keys with no specific kind: the union of every closed
// piece above. Still closed — anything outside these shapes is rejected.
const GENERAL = FULL(
  `${COLOR}|${VAR}|${LEN}|${DURATION}|${EASING}|${WEIGHT}|${LINE_HEIGHT}|${LETTER_SPACING}|${FONT_STACK}|${OPACITY}|${ZINDEX}|${TRANSITION_LIST}|${TRANSFORM}|${BORDER}|${SHADOW}|${OUTLINE}|${CHEVRON}|${KEYWORDS}`
);

const FOCUS_STRATEGY = FULL(String.raw`(?:outline|ring|inset|double)`);
const FIELD_STYLE = FULL(String.raw`(?:outline|filled-underline)`);
const UNDERLINE_MODE = FULL(String.raw`(?:shadow|border)`);
const SELECT_APPEARANCE = FULL(String.raw`(?:auto|none)`);
const INDICATOR_SIDE = FULL(String.raw`(?:top|bottom)`);
// Assistant-UI and OpenRouter themes draw the active tab indicator as a
// background fill rather than a border or shadow.
const INDICATOR_MODE = FULL(String.raw`(?:border|shadow|background)`);
const TEXT_TRANSFORM = FULL(`(?:none|uppercase|lowercase|capitalize|inherit|${VAR})`);
const TEXT_DECORATION = FULL(`(?:none|underline|line-through|overline|inherit|${VAR})`);
const BORDER_STYLE_RE = FULL(String.raw`(?:none|solid|dashed|dotted|double|groove|ridge|inset|outset|inherit)`);
const CURSOR = FULL(String.raw`(?:auto|default|pointer|text|not-allowed|inherit)`);

// Substrings that are never legitimate in a token value. The chevron lane
// runs CHEVRON_GUARDS instead: the same vectors, minus the narrow pieces
// its closed shape needs (`url("…")`, the `;charset=utf-8` segment, and the
// single shipped `\"` quirk before the closing quote). Each guard maps to
// one injection vector from the security brief.
const GUARDS: Array<{ test: RegExp; reason: string }> = [
  { test: /</, reason: "must not contain < (vector: < / </style)" },
  { test: />/, reason: "must not contain > (vector: < / </style)" },
  { test: /<\/style/i, reason: "must not contain </style" },
  { test: /;/, reason: "must not contain ; (vector: declaration breakout)" },
  { test: /[{}]/, reason: "must not contain { or } (vector: rule breakout)" },
  { test: /[\n\r\0]/, reason: "must not contain newlines (vector: newline)" },
  { test: /\/\*/, reason: "must not contain comments (vector: /* */)" },
  { test: /\*\//, reason: "must not contain comments (vector: /* */)" },
  { test: /\\/, reason: "must not contain backslashes" },
  { test: /url\(/i, reason: "must not contain url( (vector: url()" },
  { test: /expression\(/i, reason: "must not contain expression( (vector: expression()" },
  { test: /@import/i, reason: "must not contain @import (vector: @import)" },
  { test: /@/, reason: "must not contain @ rules" },
  { test: /!important/i, reason: "must not contain !important" },
  { test: /javascript:/i, reason: "must not contain javascript: URLs" },
  { test: /&/, reason: "must not contain & (entity smuggling)" },
  { test: /\/\//, reason: "must not contain // (comment smuggling)" }
];

// Guards that hold on the chevron lane too. The chevron shape is closed, so
// these can only fire on payload content inside the data URI (for example
// `!important`), never on a shipped chevron. Exempted by construction, and
// pinned by RE.chevron instead: the single `url("…")` wrapper, the optional
// `;charset=utf-8` segment, the `//` inside an `http://` xmlns, and one
// backslash directly before the closing quote (checked in checkValue).
const CHEVRON_GUARDS: Array<{ test: RegExp; reason: string }> = [
  { test: /</, reason: "must not contain < (vector: < / </style)" },
  { test: />/, reason: "must not contain > (vector: < / </style)" },
  { test: /<\/style/i, reason: "must not contain </style" },
  { test: /[{}]/, reason: "must not contain { or } (vector: rule breakout)" },
  { test: /[\n\r\0]/, reason: "must not contain newlines (vector: newline)" },
  { test: /\/\*/, reason: "must not contain comments (vector: /* */)" },
  { test: /\*\//, reason: "must not contain comments (vector: /* */)" },
  { test: /expression\(/i, reason: "must not contain expression( (vector: expression()" },
  { test: /@import/i, reason: "must not contain @import (vector: @import)" },
  { test: /@/, reason: "must not contain @ rules" },
  { test: /!important/i, reason: "must not contain !important" },
  { test: /javascript:/i, reason: "must not contain javascript: URLs" },
  { test: /&/, reason: "must not contain & (entity smuggling)" }
];

function trunc(value: string): string {
  return value.length > 80 ? `${value.slice(0, 80)}…` : value;
}

type KindName =
  | "general"
  | "color"
  | "length"
  | "weight"
  | "lineHeight"
  | "letterSpacing"
  | "family"
  | "duration"
  | "easing"
  | "zIndex"
  | "opacity"
  | "transform"
  | "transition"
  | "border"
  | "shadow"
  | "outline"
  | "chevron"
  | "enum";

function kindForKey(segments: string[]): { kind: KindName; re: RegExp; label: string } {
  const last = segments[segments.length - 1] ?? "";
  const parent = segments[segments.length - 2] ?? "";
  const low = last.toLowerCase();

  if (last === "selectChevron") return { kind: "chevron", re: RE.chevron, label: "none or a data:image/svg+xml chevron" };
  if (last === "strategy") return { kind: "enum", re: FOCUS_STRATEGY, label: "outline | ring | inset | double" };
  if (last === "style" && parent === "field") return { kind: "enum", re: FIELD_STYLE, label: "outline | filled-underline" };
  if (last === "underlineMode") return { kind: "enum", re: UNDERLINE_MODE, label: "shadow | border" };
  if (last === "selectAppearance") return { kind: "enum", re: SELECT_APPEARANCE, label: "auto | none" };
  if (last === "indicatorSide") return { kind: "enum", re: INDICATOR_SIDE, label: "top | bottom" };
  if (last === "indicatorMode") return { kind: "enum", re: INDICATOR_MODE, label: "border | shadow" };
  // `*TextTransform` (not only bare `textTransform`): diagram cards ship
  // `kickerTextTransform: "uppercase"`.
  if (low.endsWith("texttransform")) return { kind: "enum", re: TEXT_TRANSFORM, label: "a text-transform keyword" };
  if (last.startsWith("textDecoration")) return { kind: "enum", re: TEXT_DECORATION, label: "a text-decoration keyword" };
  if (last.startsWith("decorationThickness")) return { kind: "length", re: FULL(`(?:auto|${LEN}|${VAR})`), label: "auto or a length" };
  if (last.startsWith("decorationOffset")) return { kind: "length", re: FULL(`(?:auto|${LEN}|${VAR})`), label: "auto or a length" };
  if (last === "borderStyle") return { kind: "enum", re: BORDER_STYLE_RE, label: "a border-style keyword" };
  if (parent === "cursor") return { kind: "enum", re: CURSOR, label: "a cursor keyword" };
  if (last === "easing") return { kind: "easing", re: RE.easing, label: "an easing keyword or cubic-bezier()" };
  if (last === "duration") return { kind: "duration", re: RE.duration, label: "a duration" };
  if (last === "property") return { kind: "transition", re: RE.transitionList, label: "a transition-property list" };
  if (low.endsWith("weight")) return { kind: "weight", re: RE.weight, label: "a font weight" };
  if (low.endsWith("lineheight")) return { kind: "lineHeight", re: RE.lineHeight, label: "a line height" };
  if (low.endsWith("letterspacing")) return { kind: "letterSpacing", re: RE.letterSpacing, label: "a letter spacing" };
  if (last === "family" || last === "fontFamily") return { kind: "family", re: RE.fontStack, label: "a font stack" };
  if (low === "opacity" || low.endsWith("opacity")) return { kind: "opacity", re: RE.opacity, label: "an opacity 0-1" };
  if (low.endsWith("transform") && !low.endsWith("texttransform"))
    return { kind: "transform", re: RE.transform, label: "none or a translate" };
  if (last === "underline" || low.endsWith("shadow")) return { kind: "shadow", re: RE.shadow, label: "none or a box shadow" };
  if (last === "focusShadow") return { kind: "shadow", re: RE.shadow, label: "none or a box shadow" };
  if (low.endsWith("outline")) return { kind: "outline", re: RE.outline, label: "none or a 2px-solid-style outline" };
  if (/border(top|right|bottom|left)?$/i.test(last)) return { kind: "border", re: RE.border, label: "none, a colour or a border shorthand" };
  if (parent === "z" || /zindex$/i.test(last)) return { kind: "zIndex", re: RE.zIndex, label: "a z-index integer" };
  if (
    /(size|minsize|maxsize|controlheight|thumbsize|fontsize|iconsize|labelsize|nodewidth)$/.test(low)
  )
    return { kind: "length", re: RE.size, label: "a length or inherit" };
  // Unitless stroke widths are SVG user units: the shipped icon anatomy
  // resolves to `strokeWidth: "2.25"` (and brand themes to e.g. "1.5").
  // Placed before the box-length rule whose `width` stem would catch it.
  if (low.endsWith("strokewidth"))
    return { kind: "length", re: FULL(`(?:${N}|${LEN}|${VAR})`), label: "a stroke width" };
  // Space-separated dash lengths for SVG stroke-dasharray: shipped diagram
  // tokens use unitless pairs (`proposedDashArray: "4 5"`, `linkDashDashed:
  // "8 6"`, `gapDashArray: "6 4"`) and derived tokens alias them through
  // var(--st-…).
  if (low.includes("dash"))
    return {
      kind: "length",
      re: FULL(`(?:${N}(?:px|rem|em|%)?(?:\\s+${N}(?:px|rem|em|%)?){0,7}|${VAR})`),
      label: "a dash array"
    };
  if (low.endsWith("path")) return { kind: "general", re: RE.pathData, label: "SVG path data" };
  // SVG viewBox (`diagramIcon.viewBox: "0 0 64 64"`): exactly four numbers.
  if (low.endsWith("viewbox"))
    return { kind: "general", re: FULL(`${N}(?:\\s+${N}){3}`), label: "an SVG viewBox" };
  if (
    /(height|width|radius|padding|paddingblock|paddinginline|paddingleft|paddingright|gap|inset|offset|gutter|indent|minwidth|maxwidth|minheight|maxheight|trackheight|corneradius|accentwidth|filetwidth|borderwidth|underlinewidth|activebordertopwidth|activeborderbottomwidth)$/.test(
      low
    )
  )
    return { kind: "length", re: RE.length, label: "a length" };

  return { kind: "general", re: GENERAL, label: "a closed token value" };
}

function checkValue(path: string, value: string, segments: string[], errors: ThemeValueError[]): void {
  // The chevron shape carries url("/quotes by design, so it cannot run the
  // generic guards verbatim. It still runs CHEVRON_GUARDS plus the two
  // position-pinned checks below, so no guard vector is skipped silently.
  if (segments[segments.length - 1] === "selectChevron" && RE.chevron.test(value)) {
    for (const guard of CHEVRON_GUARDS) {
      if (guard.test.test(value)) {
        errors.push({ path, reason: `Rejected token value ${JSON.stringify(trunc(value))}: ${guard.reason}` });
        return;
      }
    }
    // One backslash is tolerated, only directly before the closing quote
    // (the shipped `\"` quirk). Any other backslash is rejected.
    if (value.replace('\\")', '")').includes("\\")) {
      errors.push({
        path,
        reason: `Rejected token value ${JSON.stringify(trunc(value))}: must not contain backslashes`
      });
      return;
    }
    // The only tolerated semicolon is the `;charset=utf-8` segment.
    if (value.replace(";charset=utf-8", "").includes(";")) {
      errors.push({
        path,
        reason: `Rejected token value ${JSON.stringify(trunc(value))}: must not contain ; (vector: declaration breakout)`
      });
      return;
    }
    return;
  }

  for (const guard of GUARDS) {
    if (guard.test.test(value)) {
      errors.push({ path, reason: `Rejected token value ${JSON.stringify(trunc(value))}: ${guard.reason}` });
      return;
    }
  }

  const { re, label } = kindForKey(segments);
  if (!re.test(value)) {
    errors.push({ path, reason: `Rejected token value ${JSON.stringify(trunc(value))}: expected ${label}` });
  }
}

function walkTree(
  node: unknown,
  segments: string[],
  base: string,
  errors: ThemeValueError[]
): void {
  if (errors.length >= MAX_ERRORS) return;
  if (node === undefined) return; // TokenTree permits undefined (skipped by the flattener)
  if (typeof node === "number") {
    if (!Number.isFinite(node)) {
      errors.push({ path: base, reason: "Rejected token value: number must be finite" });
    }
    return; // JSON numbers cannot inject; z-index is the legitimate user.
  }
  if (typeof node === "string") {
    checkValue(base, node, segments, errors);
    return;
  }
  if (node === null || typeof node !== "object" || Array.isArray(node)) {
    errors.push({ path: base, reason: "Unsupported token value: expected a string, a number or a token object" });
    return;
  }
  if (segments.length >= MAX_DEPTH) {
    errors.push({ path: base, reason: "Unsupported token tree: maximum nesting depth exceeded" });
    return;
  }
  for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
    if (!KEY_RE.test(key)) {
      errors.push({
        path: base,
        reason: `Invalid token key ${JSON.stringify(trunc(key))}: must match /^[A-Za-z0-9_-]{1,64}$/`
      });
      continue;
    }
    const childPath = base ? `${base}.${key}` : key;
    walkTree(child, [...segments, key], childPath, errors);
    if (errors.length >= MAX_ERRORS) return;
  }
}

/**
 * Validate a tenant theme value (structure + closed value grammar).
 * Never throws; returns `{ ok: true, theme }` or `{ ok: false, errors }`
 * where each error carries the token path.
 */
export function validateTenantTheme(input: unknown): ThemeValidation {
  const errors: ThemeValueError[] = [];

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: [{ path: "", reason: "Theme must be an object" }] };
  }
  const theme = input as Record<string, unknown>;

  if (typeof theme.id !== "string" || theme.id.trim().length === 0) {
    errors.push({ path: "id", reason: "Theme id is required" });
  } else if (!ID_RE.test(theme.id)) {
    errors.push({ path: "id", reason: "Theme id must match /^[a-z0-9-]{1,64}$/" });
  }

  if (typeof theme.label !== "string" || theme.label.trim().length === 0) {
    errors.push({ path: "label", reason: "Theme label is required" });
  } else if (!LABEL_RE.test(theme.label)) {
    errors.push({
      path: "label",
      reason: "Theme label must be printable text (1-120 chars, no angle brackets or control characters)"
    });
  }

  if (theme.mode !== "light" && theme.mode !== "dark") {
    errors.push({ path: "mode", reason: "Theme mode must be light or dark" });
  }

  if (!theme.tokens || typeof theme.tokens !== "object" || Array.isArray(theme.tokens)) {
    errors.push({ path: "tokens", reason: "Theme tokens are required" });
  } else {
    walkTree(theme.tokens, [], "tokens", errors);
  }

  if (theme.tokensDark !== undefined) {
    if (!theme.tokensDark || typeof theme.tokensDark !== "object" || Array.isArray(theme.tokensDark)) {
      errors.push({ path: "tokensDark", reason: "Theme tokensDark must be an object when present" });
    } else {
      walkTree(theme.tokensDark, [], "tokensDark", errors);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, theme: theme as unknown as TenantTheme };
}

/**
 * Assert a tenant theme value against the closed grammar. Throws on the
 * first batch of errors (up to 50), naming each token path.
 */
export function assertTenantThemeValues(input: unknown): asserts input is TenantTheme {
  const result = validateTenantTheme(input);
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.path || "(theme)"}: ${e.reason}`).join("; ");
    throw new Error(`Invalid tenant theme values: ${detail}`);
  }
}
