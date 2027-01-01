/**
 * A very small CSS reader, just enough to bundle selectively.
 *
 * WHY NOT A CSS PARSER DEPENDENCY
 * The standalone export has to stay buildable from the locked dependency set,
 * and the only thing needed is a stable split between "keep this rule" and
 * "drop it", plus a declaration-level filter for the theme token block. A
 * brace/quote aware scanner does that in a few dozen lines, without a new
 * dependency and without ever rewriting a declaration it keeps.
 */

export interface CssRule {
  /** Selector list, or the at-rule prelude, without the braces. */
  readonly prelude: string;
  /** Raw body, braces excluded. */
  readonly body: string;
  readonly kind: "rule" | "at";
}

function stripComments(css: string): string {
  let out = "";
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === "/" && css[index + 1] === "*") {
      const end = css.indexOf("*/", index + 2);
      index = end < 0 ? css.length : end + 1;
      out += " ";
      continue;
    }
    out += char;
  }
  return out;
}

/** Read a `{...}` block starting at `start` (the opening brace). */
function readBlock(css: string, start: number): { body: string; end: number } {
  let depth = 0;
  let quote: string | null = null;
  for (let index = start; index < css.length; index += 1) {
    const char = css[index];
    if (quote !== null) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return { body: css.slice(start + 1, index), end: index + 1 };
    }
  }
  return { body: css.slice(start + 1), end: css.length };
}

export function parseStylesheet(css: string): CssRule[] {
  const text = stripComments(css);
  const rules: CssRule[] = [];
  let prelude = "";
  for (let index = 0; index < text.length; ) {
    const char = text[index];
    if (char === "{") {
      const block = readBlock(text, index);
      const head = prelude.trim();
      prelude = "";
      index = block.end;
      if (head !== "") rules.push({ prelude: head, body: block.body, kind: head.startsWith("@") ? "at" : "rule" });
      continue;
    }
    if (char === ";") {
      // `@charset` / `@import` / `@namespace`: dropped on purpose, an export
      // never pulls a stylesheet from elsewhere.
      prelude = "";
      index += 1;
      continue;
    }
    prelude += char;
    index += 1;
  }
  return rules;
}

/** One rule per line, body on its own indented lines: byte-stable output. */
export function serializeStylesheet(rules: readonly CssRule[]): string {
  return rules.map((rule) => `${rule.prelude} {${rule.body.replace(/\s+$/, "")}\n}`).join("\n");
}

export function selectorParts(prelude: string): string[] {
  return prelude
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

/**
 * Characters that end a class token. `_` is one of them on purpose: BEM
 * suffixes (`st-tab__label`, `focus-card__header`) belong to the class root, so
 * a rule styling a part must count as using the whole component.
 */
const CLASS_BOUNDARY = /[\s>+~:.,#[)\]|_]/;

/** Does one selector target a class whose root is `prefix`? */
export function selectorUsesClass(selector: string, prefix: string): boolean {
  const needle = `.${prefix}`;
  let from = 0;
  for (;;) {
    const at = selector.indexOf(needle, from);
    if (at < 0) return false;
    const after = selector[at + needle.length];
    if (after === undefined || CLASS_BOUNDARY.test(after)) return true;
    from = at + needle.length;
  }
}

/**
 * Keep the rules whose selector targets one of `prefixes`; recurse into at-rules
 * and drop the wrapper when nothing inside survives.
 */
export function filterRules(rules: readonly CssRule[], prefixes: readonly string[]): CssRule[] {
  const keeps = (selector: string) => prefixes.some((prefix) => selectorUsesClass(selector, prefix));
  const out: CssRule[] = [];
  for (const rule of rules) {
    if (rule.kind === "rule") {
      if (selectorParts(rule.prelude).some(keeps)) out.push(rule);
      continue;
    }
    const inner = filterRules(parseStylesheet(rule.body), prefixes);
    if (inner.length > 0) out.push({ prelude: rule.prelude, body: `\n${serializeStylesheet(inner)}`, kind: "at" });
  }
  return out;
}

const VAR_REFERENCE = /var\(\s*(--[A-Za-z0-9_-]+)/g;

/** Every custom property read through `var()` in a stylesheet. */
export function collectVariableReferences(css: string, into: Set<string> = new Set()): Set<string> {
  for (const match of css.matchAll(VAR_REFERENCE)) into.add(match[1]);
  return into;
}

/** Split a declaration block on `;`, respecting quotes and parentheses. */
export function splitDeclarations(body: string): string[] {
  const out: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | null = null;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (quote !== null) {
      current += char;
      if (char === "\\") {
        current += body[index + 1] ?? "";
        index += 1;
      } else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === ";" && depth === 0) {
      out.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim() !== "") out.push(current.trim());
  return out.filter((declaration) => declaration !== "");
}

/**
 * Keep only the custom properties `used` asks for, transitively: a kept token
 * whose value reads another token pulls that one in too. Source order is kept,
 * so the filtered block is a subsequence of the original and stays diffable.
 */
export function filterTokenDeclarations(body: string, used: Set<string>): { text: string; names: string[] } {
  const declarations = splitDeclarations(body);
  const wanted = new Set(used);
  const kept: string[] = [];
  // Two passes settle the common alias chains; the loop is bounded by the
  // declaration count so a cyclic theme cannot hang the build.
  for (let pass = 0; pass <= declarations.length; pass += 1) {
    kept.length = 0;
    let grew = false;
    for (const declaration of declarations) {
      const name = /^(--[A-Za-z0-9_-]+)\s*:/.exec(declaration)?.[1];
      if (name === undefined || !wanted.has(name)) continue;
      kept.push(declaration);
      const before = wanted.size;
      collectVariableReferences(declaration.replace(/^[^:]*:/, ""), wanted);
      if (wanted.size !== before) grew = true;
    }
    if (!grew) break;
  }
  const names = kept.map((declaration) => /^(--[A-Za-z0-9_-]+)/.exec(declaration)?.[1] ?? "");
  return { text: kept.join(";\n"), names };
}

/** The first top-level rule whose selector is exactly the theme attribute. */
export function findRule(rules: readonly CssRule[], selector: string): CssRule | undefined {
  return rules.find((rule) => rule.kind === "rule" && rule.prelude.replace(/\s+/g, "") === selector.replace(/\s+/g, ""));
}
