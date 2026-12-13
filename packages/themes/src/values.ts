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
 *    COLOUR TOKENS ARE CLASSIFIED EXPLICITLY: a key ending in `color`,
 *    `colour` or `background` is a colour, always, and never reaches the
 *    general fallback (which also carries the font-stack grammar).
 *  - lengths: px, rem, em, %, ch or 0 (sign allowed where CSS allows it).
 *  - font stacks: quoted or bare family names, commas and generic families.
 *    Quoted families exclude control characters and backslashes outright.
 *  - weights (incl. variable 650 observed in shipped themes), line heights,
 *    letter spacing (incl. negative and px values observed in shipped themes).
 *  - shadows: 2-4 lengths plus an optional colour, optional leading inset.
 *  - durations (ms/s) and easing keywords incl. cubic-bezier().
 *  - z-index integers; opacity 0-1; known enums (field.style,
 *    focus.strategy, underlineMode, selectAppearance, indicatorSide/Mode,
 *    textTransform/textDecoration, borderStyle, cursor, transition-property,
 *    transform).
 *  - selectChevron: `none`, or a chevron REBUILT from a trusted template.
 *    The SVG payload is never caller-controlled: six templates cover every
 *    shipped shape and only the percent-encoded hex colour and the position
 *    (a length, then `center`) vary. A value is accepted only when it equals
 *    the template rendering byte for byte, so an arbitrary data URI — even a
 *    well-formed one carrying a foreign payload — is rejected.
 *
 * LEGACY NORMALISATION: shipped chevrons carry one stray backslash before the
 * closing quote (`…%3E\")`), which makes the CSS string malformed and the data
 * URI unloadable. The grammar has no backslash escape and no exception for it:
 * `normalizeChevronValue` repairs that single occurrence once, and the
 * repaired value must still rebuild from a template. Only the NORMALISATION
 * path repairs: `validateTenantTheme` and `normalizeTenantTheme` return the
 * normalised theme, so compiled CSS is always well-formed.
 *
 * CANONICAL ASSERTION: `assertTenantThemeValues` is strict — it asserts that
 * the input it narrows is ALREADY canonical, so a legacy malformed chevron is
 * rejected there with a message naming the normalisation API. An `asserts`
 * signature cannot hand a repaired copy back to the caller, so the assertion
 * must not repair: a theme either is canonical or is rejected.
 *
 * Anything else — `}`, `;`, `<`, `>`, comments, newlines and every other
 * control character, backslashes, `url(`, `expression(`, `@import`/`@…`,
 * `!important`, `&`, `//`, `</style` — is rejected with the token path.
 *
 * NUMBERS: numeric leaves are validated by an exhaustive per-kind table
 * (`NUMERIC_KINDS`), so a kind must OPT IN to accept a number. The kinds that
 * do are exactly the ones whose CSS form is a bare number (z-index, opacity,
 * font weight, line height, lengths); every other kind — colours, font stacks,
 * chevrons, durations, letter spacing, shadows, enums — rejects a number
 * outright, and an accepted number must also serialise to a form its kind's
 * grammar matches.
 *
 * BOUNDS: two payload bounds, kept apart because they bound different things.
 * TEXT is measured exactly: `parseTenantTheme` runs an O(1) code-unit pre-check
 * and then the real UTF-8 byte length against MAX_SERIALIZED_PAYLOAD_BYTES,
 * BEFORE `JSON.parse` is called, so an oversized document is refused without
 * being parsed — the strict limit callers can rely on. An OBJECT payload
 * cannot be measured (its bytes are gone), so the walk charges it against the
 * separate MAX_OBJECT_PAYLOAD_BYTES as keys and values are read: an
 * application-level accounting, not a serialization measurement. JavaScript has
 * no lazy enumeration primitive and a Proxy can enumerate forever, so no walk
 * can bound an engine's enumeration of an object it is handed; untrusted text
 * must therefore enter through `parseTenantTheme`. The top-level scan is a lazy
 * `for…in` bounded by MAX_THEME_PROPERTIES. Strings are capped at
 * MAX_VALUE_LENGTH, and ONE traversal state — shared by the light and dark
 * trees — bounds the whole theme at MAX_TOKEN_COUNT leaves and
 * MAX_VISITED_ENTRIES visited entries (object nodes and `undefined`
 * placeholders included). Nothing is materialised up front: no
 * Object.keys/Object.entries, and traversal stops AT ONCE when a budget is
 * exceeded, the top-level scan included, so neither a wide tree of empty
 * objects nor a doubled pair of trees can turn validation into unbounded work.
 * Diagnostics are bounded in count AND size: MAX_ERRORS rejections, paths
 * truncated to MAX_PATH_LENGTH, MAX_DIAGNOSTIC_CHARS characters in total — the
 * truncation marker reserved and charged inside that same budget — and
 * MAX_UNKNOWN_PROPERTIES unknown top-level properties before the rest are
 * summarised in a single error.
 *
 * PROTOTYPE SAFETY: `__proto__`, `constructor` and `prototype` are rejected as
 * token keys and as theme properties, and the normalised trees are built on
 * `Object.create(null)` then converted to ordinary objects at the boundary by
 * installing every member as an own data property. An admitted key can
 * therefore never reach a prototype, in either direction.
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

import { MAX_THEME_ID_LENGTH, MAX_THEME_LABEL_LENGTH, type TenantTheme } from "./schema.js";

export interface ThemeValueError {
  path: string;
  reason: string;
}

export type ThemeValidation =
  | { ok: true; theme: TenantTheme }
  | { ok: false; errors: ThemeValueError[] };

const ID_RE = /^[a-z0-9-]{1,64}$/;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Longest accepted token key, matching KEY_RE. */
const MAX_KEY_LENGTH = 64;
const MAX_DEPTH = 10;
const MAX_ERRORS = 50;
/** Longest accepted token value. The longest shipped value (a chevron) is 317. */
const MAX_VALUE_LENGTH = 512;
/** Most token leaves one theme may carry, light and dark trees together. */
const MAX_TOKEN_COUNT = 4096;
/**
 * Most entries one theme may present, light and dark trees together, counting
 * every object node as well as every leaf — `undefined` placeholders included,
 * since they are traversed and copied like any other entry. A tree of empty
 * objects (or of undefined-valued keys) carries no leaves at all, so the leaf
 * budget alone cannot bound it.
 */
const MAX_VISITED_ENTRIES = MAX_TOKEN_COUNT * 2;
/** Most unknown top-level properties reported before the rest are summarised. */
const MAX_UNKNOWN_PROPERTIES = 8;
/**
 * Most top-level properties one theme may present. Only the five THEME_KEYS can
 * ever be accepted, so the scan stops well before an unbounded enumeration.
 */
const MAX_THEME_PROPERTIES = 256;
/**
 * Largest accepted serialized payload, in UTF-8 bytes. The largest shipped
 * theme (`devmtl`) serialises to 29 KB, so 256 KiB leaves room for a doubled
 * light + dark pair while still bounding a hostile document.
 *
 * This is the STRICT limit, and it applies to text: `parseTenantTheme` refuses
 * an oversized document BEFORE it is parsed — one O(1) code-unit pre-check,
 * then the real UTF-8 byte count — so an oversized payload is never handed to
 * `JSON.parse`, and the property enumeration that follows is bounded by the
 * limit the document already passed.
 */
const MAX_SERIALIZED_PAYLOAD_BYTES = 262_144;
/**
 * Largest object payload one theme may charge, in JSON bytes, light and dark
 * trees together. This is the OBJECT-LEVEL budget, kept separate from the
 * serialized limit because it is an application-level accounting rather than a
 * measurement: an object handed to `validateTenantTheme` has already been
 * parsed, so its bytes are gone and the walk charges 4 bytes of member syntax,
 * the key length and the value length as it reads each entry.
 *
 * JavaScript has no lazy property-enumeration primitive, and a Proxy can
 * enumerate forever, so no walk can bound an engine's enumeration of an object
 * it is handed: this budget bounds this module's own processing — leaves,
 * visited entries and charged bytes — never the caller's enumeration. Untrusted
 * JSON text therefore enters through `parseTenantTheme`, where the strict
 * serialized limit applies before anything is parsed.
 */
const MAX_OBJECT_PAYLOAD_BYTES = 262_144;
/** Estimated JSON syntax cost of one `"key":value,` member. */
const ENTRY_JSON_OVERHEAD = 4;
/** Longest diagnostic path kept verbatim; longer paths are truncated. */
const MAX_PATH_LENGTH = 200;
/** Total characters of diagnostics one theme may produce, all errors together. */
const MAX_DIAGNOSTIC_CHARS = 8192;
/**
 * Reason appended when the aggregate diagnostic budget is exhausted. Its length
 * is reserved inside MAX_DIAGNOSTIC_CHARS, so the marker is charged like any
 * other rejection and the aggregate — marker included — cannot exceed the
 * declared budget.
 */
const TRUNCATION_MARKER_REASON = `Diagnostics truncated: more than ${MAX_DIAGNOSTIC_CHARS} characters of rejections`;
/** Characters the truncation marker costs, reserved inside the same budget. */
const TRUNCATION_MARKER_COST = TRUNCATION_MARKER_REASON.length;

/** Top-level Theme properties, matching the JSON Schema's additionalProperties: false. */
const THEME_KEYS = new Set(["id", "label", "mode", "tokens", "tokensDark"]);

/**
 * Property names that every ordinary object treats specially. The key grammar
 * accepts them (`__proto__` is `[A-Za-z0-9_-]+`), so they are rejected
 * explicitly, at the top level and inside token trees alike: a normalised tree
 * must never carry a key that could reach a prototype, in either direction.
 */
const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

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
const OKLCH = String.raw`oklch\(\s*${PCT}\s+${N}\s+${N}(?:\s*\/\s*${COMP})?\s*\)`;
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
// Quoted or bare family names. Control characters and backslashes are excluded
// here as well as by GUARDS, so a quoted family can never carry a CSS newline
// (\n, \r, \f or the rest of C0) nor an escape sequence.
const FONT_ITEM = String.raw`(?:'[^'\u0000-\u001F\u007F\\]*'|"[^"\u0000-\u001F\u007F\\]*"|[A-Za-z-][A-Za-z0-9-]*(?:\s+[A-Za-z-][A-Za-z0-9-]*)*)`;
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

// --- Trusted chevron templates ---------------------------------------------

/** Placeholder replaced by the percent-encoded hex colour in every template. */
const COLOUR_SLOT = "{{colour}}";

/**
 * The six chevron shapes shipped by the brand themes, byte for byte. Only the
 * colour placeholder is substituted; everything else is constant, so no
 * caller-controlled byte can reach the SVG payload.
 */
const CHEVRON_TEMPLATES = {
  "chevron-16":
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath fill='{{colour}}' d='M8 11L3 6l1-1 4 4 4-4 1 1z'/%3E%3C/svg%3E",
  "chevron-12":
    "data:image/svg+xml,%3csvg%20width='12'%20height='10'%20viewBox='0%200%2012%2010'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M1.5%203L6%207L10.5%203'%20stroke='{{colour}}'%20stroke-width='1.5'%20stroke-linecap='round'/%3e%3c/svg%3e",
  "chevron-13":
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='13' height='8' viewBox='0 0 13 8'%3E%3Cpath fill='{{colour}}' d='M13.1.5c-.4-.4-1.1-.4-1.5 0L6.9 5.2 2.1.5C1.7.1 1 .1.7.5.3.9.3 1.6.7 2l5.5 5.5c.2.2.5.3.7.3.3 0 .5-.1.7-.3L13.1 2c.4-.5.4-1.1 0-1.5z'/%3E%3C/svg%3E",
  "chevron-16-outline":
    "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='10' fill='none'%3E%3Cpath stroke='{{colour}}' stroke-width='2' d='M15 1 8 8 1 1'/%3E%3C/svg%3E",
  "chevron-12-outline":
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='10' viewBox='0 0 12 10'%3E%3Cpath d='M11 2.5L6 7.5L1 2.5' fill='none' stroke='{{colour}}'/%3E%3C/svg%3E",
  "chevron-32":
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath fill='{{colour}}' d='M10 12h13l-6.5 7z'/%3E%3C/svg%3E"
} as const;

export type ChevronTemplateId = keyof typeof CHEVRON_TEMPLATES;

/** A CSS hex colour: the only colour a chevron template accepts. */
const CHEVRON_COLOUR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
/** Percent-encoded hex colour as it appears inside the data URI. */
const CHEVRON_PAYLOAD_COLOUR_RE = /^%23(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
/** `background-position` tail of the shorthand: a length then `center`. */
const CHEVRON_POSITION_RE = new RegExp(`^(?:${LEN} center|0/${N}px auto)$`);
const CHEVRON_OPEN = 'url("';
const CHEVRON_CLOSE = '") no-repeat ';
/** One stray backslash directly before the closing quote (legacy quirk). */
const CHEVRON_LEGACY_ESCAPE = /\\(?="\) no-repeat )/;

/**
 * Build a select-chevron value from a trusted template.
 *
 * This is the only supported way to author a `selectChevron` data URI: the SVG
 * is a constant, and the caller supplies a colour (hex, validated) and,
 * optionally, a position (a length then `center`, validated). Throws on
 * anything else — there is no arbitrary-payload entry point.
 */
export function buildChevron(
  colour: string,
  options: { template?: ChevronTemplateId; position?: string } = {}
): string {
  if (typeof colour !== "string" || !CHEVRON_COLOUR_RE.test(colour)) {
    throw new Error(
      "Invalid chevron colour: expected a hex colour (#rgb, #rgba, #rrggbb or #rrggbbaa)"
    );
  }
  const template: string | undefined = CHEVRON_TEMPLATES[options.template ?? "chevron-16"];
  if (!template) {
    throw new Error(
      `Invalid chevron template: expected one of ${Object.keys(CHEVRON_TEMPLATES).join(", ")}`
    );
  }
  const position = options.position ?? "0.75rem center";
  if (!CHEVRON_POSITION_RE.test(position)) {
    throw new Error("Invalid chevron position: expected '<length> center' or '0/<n>px auto'");
  }
  return `${CHEVRON_OPEN}${template.replace(COLOUR_SLOT, colour.replace("#", "%23"))}${CHEVRON_CLOSE}right ${position}`;
}

/**
 * Normalise a select-chevron value: repair the legacy stray backslash once,
 * then require the value to rebuild from a trusted template byte for byte.
 * Returns the canonical value, or null when the value is not a trusted chevron
 * (and is not `none`).
 */
function normalizeChevronValue(value: string): string | null {
  if (value === "none") return value;
  const repaired = value.replace(CHEVRON_LEGACY_ESCAPE, "");
  if (!repaired.startsWith(CHEVRON_OPEN)) return null;
  const closeAt = repaired.indexOf(CHEVRON_CLOSE, CHEVRON_OPEN.length);
  if (closeAt < 0) return null;
  const body = repaired.slice(CHEVRON_OPEN.length, closeAt);
  const tailValue = repaired.slice(closeAt + CHEVRON_CLOSE.length);
  if (!tailValue.startsWith("right ")) return null;
  const position = tailValue.slice("right ".length);
  if (!CHEVRON_POSITION_RE.test(position)) return null;
  for (const template of Object.values(CHEVRON_TEMPLATES)) {
    const [head, tail] = template.split(COLOUR_SLOT) as [string, string];
    if (body.length <= head.length + tail.length) continue;
    if (!body.startsWith(head) || !body.endsWith(tail)) continue;
    const colour = body.slice(head.length, body.length - tail.length);
    if (!CHEVRON_PAYLOAD_COLOUR_RE.test(colour)) continue;
    const canonical = `${CHEVRON_OPEN}${head}${colour}${tail}${CHEVRON_CLOSE}right ${position}`;
    return canonical === repaired ? canonical : null;
  }
  return null;
}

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
  keyword: FULL(KEYWORDS)
};

// Fallback for token keys with no specific kind: the union of every closed
// piece above. Still closed — anything outside these shapes is rejected.
// The chevron lane is deliberately absent: a data-URI chevron is only valid on
// `selectChevron`, where it must rebuild from a trusted template.
const GENERAL = FULL(
  `${COLOR}|${VAR}|${LEN}|${DURATION}|${EASING}|${WEIGHT}|${LINE_HEIGHT}|${LETTER_SPACING}|${FONT_STACK}|${OPACITY}|${ZINDEX}|${TRANSITION_LIST}|${TRANSFORM}|${BORDER}|${SHADOW}|${OUTLINE}|${KEYWORDS}`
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

// Substrings that are never legitimate in a token value. Each guard maps to
// one injection vector from the security brief. Control characters are
// rejected wholesale: CSS preprocessing turns form-feed into a newline, so a
// "\f" inside a quoted font family is a declaration breakout, not data.
const GUARDS: Array<{ test: RegExp; reason: string }> = [
  { test: /</, reason: "must not contain < (vector: < / </style)" },
  { test: />/, reason: "must not contain > (vector: < / </style)" },
  { test: /<\/style/i, reason: "must not contain </style" },
  { test: /;/, reason: "must not contain ; (vector: declaration breakout)" },
  { test: /[{}]/, reason: "must not contain { or } (vector: rule breakout)" },
  {
    test: /[\u0000-\u001F\u007F]/,
    reason: "must not contain newlines or other control characters (vector: newline)"
  },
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

function trunc(value: string): string {
  return value.length > 80 ? `${value.slice(0, 80)}…` : value;
}

/** Own-property test: `for…in` also walks inherited enumerable properties. */
function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/**
 * UTF-8 byte length of a string, counted from its code points so no encoder has
 * to allocate a buffer. Only called on strings the grammar can still accept
 * (values up to MAX_VALUE_LENGTH, keys up to MAX_KEY_LENGTH), so it never scans
 * a caller-controlled megabyte.
 */
function byteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Whether a JSON text fits the strict serialized payload limit, measured in
 * UTF-8 bytes. `text.length` counts UTF-16 code units, which never exceeds the
 * byte count, so it is a sound O(1) pre-check: an over-long text is refused
 * without being measured. Below that bound the exact byte count is computed
 * once, so a payload of multi-byte characters cannot pass on a code-unit
 * reading.
 */
function withinSerializedPayload(text: string): boolean {
  if (text.length > MAX_SERIALIZED_PAYLOAD_BYTES) return false;
  return byteLength(text) <= MAX_SERIALIZED_PAYLOAD_BYTES;
}

/** The single rejection for a serialized payload above the strict limit. */
function serializedPayloadError(): ThemeValueError {
  return {
    path: "",
    reason: `Unsupported theme payload: more than ${MAX_SERIALIZED_PAYLOAD_BYTES} bytes of JSON`
  };
}

/**
 * Truncate a diagnostic path, keeping its head and its leaf segment: an
 * attacker controls both, so a rejection must never echo an unbounded name.
 */
function truncatePath(path: string): string {
  if (path.length <= MAX_PATH_LENGTH) return path;
  const half = Math.floor((MAX_PATH_LENGTH - 1) / 2);
  return `${path.slice(0, half)}…${path.slice(-half)}`;
}

/**
 * Convert a normalised tree — built on `Object.create(null)` — into ordinary
 * objects at the boundary. Every member is installed as an own data property,
 * so no key can ever reach a prototype setter. Depth and entry count are
 * already bounded by the walk.
 */
function toPlainObject(node: unknown): unknown {
  if (node === null || typeof node !== "object") return node;
  const source = node as Record<string, unknown>;
  const plain: Record<string, unknown> = {};
  for (const key in source) {
    if (!hasOwn(source, key)) continue;
    Object.defineProperty(plain, key, {
      value: toPlainObject(source[key]),
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  return plain;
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

  if (last === "selectChevron") return { kind: "chevron", re: /^none$/, label: "none or a trusted-template chevron" };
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
  // Colour tokens are classified explicitly, before the general fallback:
  // `color`, `*Color`, `*Colour` and `*Background` are colours, so they can
  // never reach the font-stack grammar that GENERAL also carries.
  if (low === "color" || low === "colour" || low.endsWith("color") || low.endsWith("colour"))
    return { kind: "color", re: RE.color, label: "a colour" };
  if (low === "background" || low.endsWith("background")) return { kind: "color", re: RE.color, label: "a colour" };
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

/**
 * Numeric admission per token kind. `null` rejects numbers outright; otherwise
 * the check returns the reason a number is refused, or null when its bounds
 * hold. Typing this as a `Record` over the kind union makes the switch
 * exhaustive by construction: a new kind cannot be added without deciding its
 * numeric policy, so no kind can silently inherit "accept any finite number".
 */
const NUMERIC_KINDS: Record<KindName, ((value: number) => string | null) | null> = {
  // Kinds whose CSS form is a bare number.
  zIndex: (value) => (Number.isInteger(value) ? null : "z-index must be an integer"),
  opacity: (value) => (value >= 0 && value <= 1 ? null : "opacity must be within 0 and 1"),
  // The CSS font-weight range: 1-1000 inclusive.
  weight: (value) =>
    Number.isInteger(value) && value >= 1 && value <= 1000
      ? null
      : "font weight must be an integer within 1 and 1000",
  lineHeight: (value) => (value >= 0 ? null : "line heights must be non-negative"),
  length: (value) => (value >= 0 ? null : "sizes must be non-negative"),
  // Every other kind's CSS form starts with something a number cannot produce
  // (a colour is `#` or a function, a font stack a family name, a duration a
  // number plus a unit, a chevron `url("…`), so a number is rejected outright.
  letterSpacing: null,
  color: null,
  family: null,
  duration: null,
  easing: null,
  transform: null,
  transition: null,
  border: null,
  shadow: null,
  outline: null,
  chevron: null,
  enum: null,
  general: null
};

/**
 * Validate one string leaf. Returns the value to store in the normalised theme
 * (identical to the input, except for a repaired legacy chevron and only when
 * `state.repairLegacyChevron` is on), or null when rejected.
 */
function checkValue(path: string, value: string, segments: string[], state: WalkState): string | null {
  if (value.length > MAX_VALUE_LENGTH) {
    record(state, path, `Rejected token value: longer than the ${MAX_VALUE_LENGTH}-character limit`);
    return null;
  }

  // The chevron lane has no free-form payload at all: the value must rebuild
  // from a trusted template, so the substring guards below (which the `url("…")`
  // wrapper and the `//` inside the xmlns would trip) are not what closes it.
  if (segments[segments.length - 1] === "selectChevron") {
    const normalized = normalizeChevronValue(value);
    if (normalized === null) {
      record(
        state,
        path,
        `Rejected token value ${JSON.stringify(trunc(value))}: expected none or a chevron rebuilt from a trusted template (hex colour and a length position)`
      );
      return null;
    }
    // The only way a trusted chevron normalises to a different string is the
    // legacy stray backslash. Repair belongs to the normalisation API: an
    // `asserts` signature cannot hand the repaired copy back, so a value that
    // would change under validation fails closed instead.
    if (normalized !== value && !state.repairLegacyChevron) {
      record(
        state,
        path,
        `Rejected token value ${JSON.stringify(trunc(value))}: the legacy chevron spelling is not canonical and would be repaired during validation — normalise the theme with normalizeTenantTheme (or author the value with buildChevron) before asserting it`
      );
      return null;
    }
    return normalized;
  }

  for (const guard of GUARDS) {
    if (guard.test.test(value)) {
      record(state, path, `Rejected token value ${JSON.stringify(trunc(value))}: ${guard.reason}`);
      return null;
    }
  }

  const { re, label } = kindForKey(segments);
  if (!re.test(value)) {
    record(state, path, `Rejected token value ${JSON.stringify(trunc(value))}: expected ${label}`);
    return null;
  }
  return value;
}

/**
 * Validate one numeric leaf against its token kind. Fail-closed: a number is
 * rejected unless its kind opts in through `NUMERIC_KINDS`, and an accepted
 * number must also serialise to a form its kind's grammar accepts, since
 * `String(value)` is exactly what the flattener emits as CSS.
 */
function checkNumber(path: string, value: number, segments: string[], state: WalkState): void {
  if (!Number.isFinite(value)) {
    record(state, path, "Rejected token value: number must be finite");
    return;
  }
  const { kind, re, label } = kindForKey(segments);
  const bounds = NUMERIC_KINDS[kind];
  if (!bounds) {
    record(
      state,
      path,
      `Rejected token value ${value}: ${label} does not accept numbers, so its CSS form is not a bare number — supply a string`
    );
    return;
  }
  const violation = bounds(value);
  if (violation !== null) {
    record(state, path, `Rejected token value ${value}: ${violation}`);
    return;
  }
  const cssForm = String(value);
  if (!re.test(cssForm)) {
    record(
      state,
      path,
      `Rejected token value ${value}: serialises to ${JSON.stringify(cssForm)}, which is not ${label}`
    );
    return;
  }
}

/**
 * One traversal state, shared by the top-level scan, the light tree and the
 * dark tree: the budgets are per theme, not per tree. Any budget being exceeded
 * stops the walk at once, so no further node is visited or copied.
 */
interface WalkState {
  errors: ThemeValueError[];
  /** Leaves seen so far, both trees together. */
  leaves: number;
  /** Entries visited so far, both trees together (object nodes, leaves and undefined placeholders). */
  visited: number;
  /** JSON bytes charged so far: keys, values and member syntax, top level included. */
  bytes: number;
  /** Diagnostic characters kept so far, paths and reasons together. */
  errorChars: number;
  /** Set as soon as a budget is exceeded; every later step returns at once. */
  stopped: boolean;
  /** Repair the legacy chevron spelling (normalisation only, never the assertion). */
  repairLegacyChevron: boolean;
}

/**
 * Record one rejection, truncated to MAX_PATH_LENGTH and bounded by the
 * aggregate diagnostic budget. The truncation marker is reserved and charged
 * inside that same budget, so the aggregate never exceeds it. Pushing is a
 * no-op once the walk has stopped.
 */
function record(state: WalkState, path: string, reason: string): void {
  if (state.stopped) return;
  const entry: ThemeValueError = { path: truncatePath(path), reason };
  const cost = entry.path.length + entry.reason.length;
  if (state.errorChars + cost + TRUNCATION_MARKER_COST > MAX_DIAGNOSTIC_CHARS) {
    // Never drop rejections silently: the caller is told the list is partial.
    // The marker's own length was reserved above, so it fits the budget too.
    state.errorChars += TRUNCATION_MARKER_COST;
    state.errors.push({ path: "", reason: TRUNCATION_MARKER_REASON });
    state.stopped = true;
    return;
  }
  state.errorChars += cost;
  state.errors.push(entry);
  if (state.errors.length >= MAX_ERRORS) state.stopped = true;
}

/** Record a resource-budget rejection and stop the walk immediately. */
function stop(state: WalkState, path: string, reason: string): void {
  record(state, path, reason);
  state.stopped = true;
}

/**
 * Charge the object-level payload budget and stop the walk as soon as it is
 * exceeded. Charging happens before the entry is inspected, so an oversized
 * value is refused without being scanned. The charge is an accounting of the
 * bytes this module reads, not a measurement of the caller's serialization:
 * see MAX_OBJECT_PAYLOAD_BYTES.
 */
function charge(state: WalkState, path: string, bytes: number): boolean {
  if (state.stopped) return false;
  state.bytes += bytes;
  if (state.bytes > MAX_OBJECT_PAYLOAD_BYTES) {
    stop(
      state,
      path,
      `Unsupported theme payload: more than ${MAX_OBJECT_PAYLOAD_BYTES} bytes of JSON (object budget, charged as the tree is read)`
    );
    return false;
  }
  return true;
}

/**
 * Walk a token tree, validating every leaf and rebuilding a normalised copy
 * (the only difference is a repaired legacy chevron, in normalisation mode
 * only). Rejections are collected with their token path; the copy is discarded
 * when anything fails. The state is shared across both trees, and the walk
 * stops at once when any budget is exceeded.
 */
function walkTree(node: unknown, segments: string[], base: string, state: WalkState): unknown {
  if (state.stopped) return node;

  // Bound the total work before inspecting the node: every entry counts —
  // object nodes, leaves and `undefined` placeholders alike — because a tree of
  // empty objects or of undefined-valued keys carries no leaves at all.
  state.visited += 1;
  if (state.visited > MAX_VISITED_ENTRIES) {
    stop(
      state,
      base,
      `Unsupported token tree: more than ${MAX_VISITED_ENTRIES} entries (leaves and nested objects)`
    );
    return node;
  }

  if (node === undefined) return undefined; // TokenTree permits undefined (skipped by the flattener)

  if (typeof node === "number") {
    state.leaves += 1;
    if (state.leaves > MAX_TOKEN_COUNT) {
      stop(state, base, `Unsupported token tree: more than ${MAX_TOKEN_COUNT} token values`);
      return node;
    }
    if (!charge(state, base, ENTRY_JSON_OVERHEAD)) return node;
    checkNumber(base, node, segments, state);
    return node;
  }
  if (typeof node === "string") {
    state.leaves += 1;
    if (state.leaves > MAX_TOKEN_COUNT) {
      stop(state, base, `Unsupported token tree: more than ${MAX_TOKEN_COUNT} token values`);
      return node;
    }
    // Charge before validating: a value longer than MAX_VALUE_LENGTH only has
    // its length read, and the guards never scan a payload that is too big.
    if (
      !charge(state, base, node.length <= MAX_VALUE_LENGTH ? byteLength(node) : node.length)
    ) {
      return node;
    }
    const normalized = checkValue(base, node, segments, state);
    return normalized === null ? node : normalized;
  }
  if (node === null || typeof node !== "object" || Array.isArray(node)) {
    record(state, base, "Unsupported token value: expected a string, a number or a token object");
    return node;
  }
  if (segments.length >= MAX_DEPTH) {
    record(state, base, "Unsupported token tree: maximum nesting depth exceeded");
    return node;
  }
  // Prototype-free copy: no admitted key can reach a prototype here, and the
  // boundary converts the tree to ordinary objects.
  const copy = Object.create(null) as Record<string, unknown>;
  const source = node as Record<string, unknown>;
  // A `for…in` loop, never Object.entries/Object.keys: those materialise every
  // entry before any budget can apply. Enumeration here is lazy and the loop
  // stops at once when a budget is exhausted.
  for (const key in source) {
    if (!hasOwn(source, key)) continue;
    if (state.stopped) return node;
    if (key.length > MAX_KEY_LENGTH || !KEY_RE.test(key)) {
      record(
        state,
        base,
        `Invalid token key ${JSON.stringify(trunc(key))}: must match /^[A-Za-z0-9_-]{1,64}$/`
      );
      continue;
    }
    if (RESERVED_KEYS.has(key)) {
      record(
        state,
        base,
        `Reserved token key ${JSON.stringify(key)}: __proto__, constructor and prototype are never token names`
      );
      continue;
    }
    if (!charge(state, base, ENTRY_JSON_OVERHEAD + key.length)) return node;
    const childPath = base ? `${base}.${key}` : key;
    copy[key] = walkTree(source[key], [...segments, key], childPath, state);
    if (state.stopped) return node;
  }
  return copy;
}

/** Whether validation may repair the legacy chevron spelling. */
interface ValidationMode {
  repairLegacyChevron: boolean;
}

/**
 * Validate a tenant theme value (structure + closed value grammar) and return
 * its normalised form. Never throws; returns `{ ok: true, theme }` or
 * `{ ok: false, errors }` where each error carries the token path.
 *
 * Unknown top-level properties are rejected, matching the JSON Schema's
 * `additionalProperties: false`, and only the first MAX_UNKNOWN_PROPERTIES are
 * reported individually. Ingestion is bounded before anything is enumerated: a
 * string payload is measured in O(1), and the top-level scan is a lazy
 * `for…in` bounded by MAX_THEME_PROPERTIES and by the payload budget.
 */
function validateTheme(input: unknown, mode: ValidationMode): ThemeValidation {
  const state: WalkState = {
    errors: [],
    leaves: 0,
    visited: 0,
    bytes: 0,
    errorChars: 0,
    stopped: false,
    repairLegacyChevron: mode.repairLegacyChevron
  };

  // Ingestion bound, before any other work. A string is refused on its exact
  // serialized size (O(1) code-unit pre-check, then the UTF-8 byte count); an
  // object cannot be measured here — its bytes are already gone — so it is
  // charged against the separate object-level budget by the walk.
  if (typeof input === "string" && !withinSerializedPayload(input)) {
    return { ok: false, errors: [serializedPayloadError()] };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: [{ path: "", reason: "Theme must be an object" }] };
  }
  const theme = input as Record<string, unknown>;

  let unknownProperties = 0;
  let themeProperties = 0;

  // Lazy, bounded top-level scan: Object.keys would materialise every property
  // before the first budget could apply, and this loop must stop at once when
  // one is exhausted.
  for (const key in theme) {
    if (!hasOwn(theme, key)) continue;
    if (state.stopped) break;
    themeProperties += 1;
    if (themeProperties > MAX_THEME_PROPERTIES) {
      stop(state, "", `Unsupported theme: more than ${MAX_THEME_PROPERTIES} top-level properties`);
      break;
    }
    if (THEME_KEYS.has(key)) continue;
    if (!charge(state, "", ENTRY_JSON_OVERHEAD + key.length)) break;
    if (RESERVED_KEYS.has(key)) {
      record(
        state,
        key,
        `Reserved theme property ${JSON.stringify(trunc(key))}: __proto__, constructor and prototype are never theme properties`
      );
      continue;
    }
    unknownProperties += 1;
    if (unknownProperties > MAX_UNKNOWN_PROPERTIES) continue;
    record(
      state,
      key,
      `Unknown theme property ${JSON.stringify(trunc(key))}: additionalProperties is false`
    );
  }
  if (unknownProperties > MAX_UNKNOWN_PROPERTIES) {
    record(
      state,
      "",
      `Unknown theme properties: reporting the first ${MAX_UNKNOWN_PROPERTIES} of ${unknownProperties}`
    );
  }

  // A length guard before `trim()`: the trim would copy a caller-controlled
  // string of any size, so oversized values are refused on a length read.
  if (typeof theme.id !== "string") {
    record(state, "id", "Theme id is required");
  } else if (theme.id.length > MAX_THEME_ID_LENGTH) {
    record(state, "id", "Theme id must match /^[a-z0-9-]{1,64}$/");
  } else if (theme.id.trim().length === 0) {
    record(state, "id", "Theme id is required");
  } else if (!ID_RE.test(theme.id)) {
    record(state, "id", "Theme id must match /^[a-z0-9-]{1,64}$/");
  }

  if (typeof theme.label !== "string") {
    record(state, "label", "Theme label is required");
  } else if (theme.label.length > MAX_THEME_LABEL_LENGTH) {
    record(
      state,
      "label",
      "Theme label must be printable text (1-120 chars, no angle brackets or control characters)"
    );
  } else if (theme.label.trim().length === 0) {
    record(state, "label", "Theme label is required");
  } else if (!LABEL_RE.test(theme.label)) {
    record(
      state,
      "label",
      "Theme label must be printable text (1-120 chars, no angle brackets or control characters)"
    );
  }

  if (theme.mode !== "light" && theme.mode !== "dark") {
    record(state, "mode", "Theme mode must be light or dark");
  }

  let tokens: unknown = theme.tokens;
  let tokensDark: unknown = theme.tokensDark;

  if (!state.stopped) {
    if (!theme.tokens || typeof theme.tokens !== "object" || Array.isArray(theme.tokens)) {
      record(state, "tokens", "Theme tokens are required");
    } else {
      tokens = walkTree(theme.tokens, [], "tokens", state);
    }
  }

  if (theme.tokensDark !== undefined) {
    if (!state.stopped) {
      if (!theme.tokensDark || typeof theme.tokensDark !== "object" || Array.isArray(theme.tokensDark)) {
        record(state, "tokensDark", "Theme tokensDark must be an object when present");
      } else {
        tokensDark = walkTree(theme.tokensDark, [], "tokensDark", state);
      }
    }
  }

  if (state.errors.length > 0) return { ok: false, errors: state.errors };

  // Boundary: the trees were built prototype-free during the walk; hand the
  // caller ordinary objects, assembled without any prototype-setter path.
  const normalized: Record<string, unknown> = { ...theme, tokens: toPlainObject(tokens) };
  if (tokensDark !== undefined) normalized.tokensDark = toPlainObject(tokensDark);
  return { ok: true, theme: normalized as unknown as TenantTheme };
}

function describeErrors(errors: ThemeValueError[]): string {
  return errors.map((e) => `${e.path || "(theme)"}: ${e.reason}`).join("; ");
}

/**
 * Ingest an untrusted tenant theme document: measure the JSON text, parse it,
 * then validate it exactly like an object payload.
 *
 * This is the entry point for remote tenant themes, and the only one that can
 * enforce a real serialized limit: the strict UTF-8 byte bound is applied
 * BEFORE `JSON.parse` runs, so an oversized document is refused without being
 * parsed, and the property enumeration that follows is bounded by the limit the
 * document already passed. Never throws, and never echoes the text — a
 * rejection names the rule, not the payload.
 */
export function parseTenantTheme(text: unknown): ThemeValidation {
  if (typeof text !== "string") {
    return { ok: false, errors: [{ path: "", reason: "Theme payload must be a JSON string" }] };
  }
  if (!withinSerializedPayload(text)) {
    return { ok: false, errors: [serializedPayloadError()] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: [{ path: "", reason: "Theme payload is not valid JSON" }] };
  }
  return validateTenantTheme(parsed);
}

/**
 * Validate a tenant theme value and return its normalised form. This is the
 * normalisation entry point: the only repair it applies is the legacy chevron
 * spelling, and the normalised copy is returned to the caller.
 */
export function validateTenantTheme(input: unknown): ThemeValidation {
  return validateTheme(input, { repairLegacyChevron: true });
}

/**
 * Return the normalised tenant theme, or throw on the first batch of errors
 * (up to 50), naming each token path. Repairs the legacy chevron spelling.
 */
export function normalizeTenantTheme(input: unknown): TenantTheme {
  const result = validateTenantTheme(input);
  if (!result.ok) {
    throw new Error(`Invalid tenant theme values: ${describeErrors(result.errors)}`);
  }
  return result.theme;
}

/**
 * Assert that a tenant theme value is already canonical. Throws on the first
 * batch of errors (up to 50), naming each token path.
 *
 * STRICT: unlike `normalizeTenantTheme`, this assertion never repairs — an
 * `asserts` signature narrows the caller's own object, so accepting a value
 * that validation had to rewrite would leave that object non-canonical while
 * claiming it valid. Normalise first, then assert.
 */
export function assertTenantThemeValues(input: unknown): asserts input is TenantTheme {
  const result = validateTheme(input, { repairLegacyChevron: false });
  if (!result.ok) {
    throw new Error(`Invalid tenant theme values: ${describeErrors(result.errors)}`);
  }
}
