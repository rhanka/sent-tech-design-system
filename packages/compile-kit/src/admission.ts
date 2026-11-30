// Preact htm admission for L1a: parse and validate source, emit admitted ESM
// bytes and imports, return diagnostics. Zero transformations: the emitted
// code is the admitted source bytes. Applies the shared rules for the active
// manifest: static bare imports and named pack exports only; no relative,
// absolute, URL, dynamic or undeclared imports; no authored styles; no
// hand-drawn SVG and no raw-HTML sinks (both under svg-hand-drawn-not-allowed);
// no eval or code constructors; no JSX/TSX; versioned policy limits.

import { manifestExports } from "./manifest.js";
import { POLICY_LIMITS } from "./policy.js";
import type { Diagnostic } from "./types.js";

export interface AdmissionOk {
  ok: true;
  imports: string[];
}

export interface AdmissionRefused {
  ok: false;
  code: string;
  diagnostics: Diagnostic[];
}

const PATH = "Island.mjs";

function diag(
  code: string,
  stage: Diagnostic["stage"],
  message: string,
  source: string,
  needle?: string,
): Diagnostic {
  const out: Diagnostic = { code, severity: "error", stage, message, path: PATH };
  if (needle !== undefined) {
    const start = source.indexOf(needle);
    if (start >= 0) {
      out.start = start;
      out.end = start + needle.length;
    }
  }
  return out;
}

interface ParsedImport {
  specifier: string;
  locals: string[];
  raw: string;
}

function parseStaticImports(source: string): { imports: ParsedImport[]; sideEffect: ParsedImport[] } {
  const imports: ParsedImport[] = [];
  const sideEffect: ParsedImport[] = [];
  const fromRe = /import\s+([^'";]+?)\s+from\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = fromRe.exec(source)) !== null) {
    const clause = (match[1] ?? "").trim();
    const specifier = match[2] as string;
    imports.push({ specifier, locals: parseLocals(clause), raw: match[0] });
  }
  const bareRe = /import\s*['"]([^'"]+)['"]/g;
  while ((match = bareRe.exec(source)) !== null) {
    sideEffect.push({ specifier: match[1] as string, locals: [], raw: match[0] });
  }
  return { imports, sideEffect };
}

function parseLocals(clause: string): string[] {
  const trimmed = clause.trim();
  if (trimmed.startsWith("*")) return ["*"];
  const locals: string[] = [];
  const named = trimmed.match(/\{([^}]*)\}/);
  const def = trimmed.split("{")[0]?.trim().replace(/,$/, "");
  if (def !== undefined && def.length > 0 && def !== "*") {
    const name = def.split(/\s+/)[0];
    if (name !== undefined && name.length > 0) locals.push(name);
  }
  if (named !== null) {
    for (const part of (named[1] ?? "").split(",")) {
      const item = part.trim();
      if (item.length === 0) continue;
      const alias = item.split(/\s+as\s+/);
      const local = (alias[1] ?? alias[0] ?? "").trim();
      if (local.length > 0) locals.push(local);
    }
  }
  return locals;
}

function namedImportsOf(clause: string): string[] {
  const named = clause.match(/\{([^}]*)\}/);
  if (named === null) return [];
  const out: string[] = [];
  for (const part of ((named[1] ?? "") as string).split(",")) {
    const item = part.trim();
    if (item.length === 0) continue;
    const imported = item.split(/\s+as\s+/)[0]?.trim() ?? "";
    if (imported.length > 0 && imported !== "*") out.push(imported);
  }
  return out;
}

function isDefaultOnly(clause: string): boolean {
  return !clause.includes("{") && !clause.trim().startsWith("*");
}

function extractHtmlTemplates(source: string): { contents: string[]; stripped: string } {
  const contents: string[] = [];
  let stripped = "";
  let cursor = 0;
  while (cursor < source.length) {
    const tag = source.indexOf("html", cursor);
    if (tag < 0) {
      stripped += source.slice(cursor);
      break;
    }
    const after = source.slice(tag + 4).match(/^\s*`/);
    if (after === null) {
      stripped += source.slice(cursor, tag + 4);
      cursor = tag + 4;
      continue;
    }
    const open = tag + 4 + after[0].length - 1;
    let index = open + 1;
    let content = "";
    let closed = false;
    while (index < source.length) {
      const char = source[index];
      if (char === "\\") {
        content += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (char === "`") {
        closed = true;
        break;
      }
      content += char;
      index += 1;
    }
    if (!closed) {
      stripped += source.slice(cursor);
      break;
    }
    contents.push(content);
    stripped += source.slice(cursor, tag) + " ";
    cursor = index + 1;
  }
  return { contents, stripped };
}

function isBareSpecifier(specifier: string): boolean {
  if (specifier.startsWith(".") || specifier.startsWith("/")) return false;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) return false;
  if (specifier.includes("\\")) return false;
  return true;
}

export function admitPreactHtm(source: string): AdmissionOk | AdmissionRefused {
  const refused = (code: string, message: string, needle?: string): AdmissionRefused => ({
    ok: false,
    code,
    diagnostics: [diag(code, "admission", message, source, needle)],
  });

  if (typeof source !== "string") {
    return {
      ok: false,
      code: "invalid-request",
      diagnostics: [
        { code: "invalid-request", severity: "error", stage: "request", message: "source must be a string", path: PATH },
      ],
    };
  }

  const bytes = new TextEncoder().encode(source).length;
  if (bytes > POLICY_LIMITS.maxSourceBytes) {
    return refused("limit-exceeded", `source has ${bytes} bytes, limit is ${POLICY_LIMITS.maxSourceBytes}`);
  }

  if (!/\bexport\s+default\b/.test(source)) {
    return refused("syntax-not-erasable", "missing default component export", "export");
  }

  if (/import\s*\(/.test(source)) {
    return refused("import-not-allowed", "dynamic import is not admitted", "import(");
  }
  const reExport = /export\s+[^'";]*?\s+from\s*['"]([^'"]+)['"]/.exec(source);
  if (reExport !== null) {
    return refused("import-not-allowed", `re-export from ${reExport[1] ?? ""} is not admitted`, reExport[0]);
  }

  const { imports, sideEffect } = parseStaticImports(source);
  if (imports.length + sideEffect.length > POLICY_LIMITS.maxImports) {
    return refused(
      "limit-exceeded",
      `source has ${imports.length + sideEffect.length} imports, limit is ${POLICY_LIMITS.maxImports}`,
    );
  }

  const emitted: string[] = [];
  const boundNames = new Set<string>();
  for (const entry of [...imports, ...sideEffect]) {
    if (entry.specifier.endsWith(".css") || /<style[\s>]/i.test(entry.raw)) {
      return refused("style-not-allowed", `stylesheet import ${entry.specifier} is not admitted`, entry.raw);
    }
    if (!isBareSpecifier(entry.specifier)) {
      return refused("import-not-allowed", `specifier ${entry.specifier} is not a static bare import`, entry.raw);
    }
    const allowed = manifestExports(entry.specifier);
    if (allowed === undefined) {
      return refused("import-not-allowed", `undeclared import ${entry.specifier}`, entry.raw);
    }
    if (entry.locals.includes("*")) {
      return refused("import-not-allowed", `namespace import from ${entry.specifier} is not admitted`, entry.raw);
    }
    const clauseMatch = /import\s+([^'";]+?)\s+from\s*['"]/.exec(entry.raw);
    const clause = clauseMatch?.[1] ?? "";
    if (clause.length > 0) {
      if (isDefaultOnly(clause) && !allowed.includes("default")) {
        return refused("import-not-allowed", `default import from ${entry.specifier} is not admitted`, entry.raw);
      }
      for (const name of namedImportsOf(clause)) {
        if (!allowed.includes(name)) {
          return refused(
            "import-not-allowed",
            `named import ${name} from ${entry.specifier} is not in the manifest`,
            entry.raw,
          );
        }
      }
    }
    emitted.push(entry.specifier);
    for (const local of entry.locals) boundNames.add(local);
  }

  if (/<style[\s>]/i.test(source)) {
    return refused("style-not-allowed", "authored <style> blocks are not admitted", "<style");
  }

  const svgNeedle =
    source.match(/<svg[\s>]/i)?.[0] ??
    source.match(/<(circle|rect|path|line|polyline|polygon|ellipse)[\s>]/i)?.[0] ??
    (source.includes("createElementNS") ? "createElementNS" : undefined) ??
    (source.match(/h\(\s*['"]svg['"]/)?.[0] ?? source.match(/createElement\(\s*['"]svg['"]/)?.[0]);
  if (svgNeedle !== undefined) {
    return refused("svg-hand-drawn-not-allowed", "hand-drawn SVG is not admitted; use a packed DS figure", svgNeedle);
  }
  const rawNeedle =
    (source.includes("dangerouslySetInnerHTML") ? "dangerouslySetInnerHTML" : undefined) ??
    (source.includes("{@html}") ? "{@html}" : undefined) ??
    (source.includes("v-html") ? "v-html" : undefined) ??
    (source.includes("innerHTML") ? "innerHTML" : undefined) ??
    (source.includes("outerHTML") ? "outerHTML" : undefined) ??
    (source.includes("insertAdjacentHTML") ? "insertAdjacentHTML" : undefined);
  if (rawNeedle !== undefined) {
    return refused(
      "svg-hand-drawn-not-allowed",
      "raw-HTML sinks are not admitted; render through a packed DS component",
      rawNeedle,
    );
  }

  const { contents: templates, stripped } = extractHtmlTemplates(source);
  if (templates.length > POLICY_LIMITS.maxHtmlTemplates) {
    return refused(
      "limit-exceeded",
      `source has ${templates.length} htm templates, limit is ${POLICY_LIMITS.maxHtmlTemplates}`,
    );
  }

  for (const content of templates) {
    const dynamicTag = /<\$\{([^}]+)\}/.exec(content);
    if (dynamicTag !== null) {
      const inner = (dynamicTag[1] ?? "").trim().split(/[^A-Za-z0-9_$]/)[0] ?? "";
      if (!boundNames.has(inner)) {
        return refused(
          "import-not-allowed",
          `dynamic tag ${inner || "?"} does not resolve to a permitted binding`,
          dynamicTag[0],
        );
      }
    }
    if (/\.\.\.\s*\$\{/.test(content)) {
      return refused("eval-not-allowed", "unrestricted prop spread is not admitted", "...${");
    }
    if (/^\s*\$\{[^}]+\}\s*$/.test(content)) {
      return refused("eval-not-allowed", "computed markup sink is not admitted", "${");
    }
  }

  const evalNeedle =
    (source.match(/\beval\s*\(/)?.[0] ?? source.match(/new\s+Function\s*\(/)?.[0] ?? source.match(/\bFunction\s*\(/)?.[0]);
  if (evalNeedle !== undefined) {
    return refused("eval-not-allowed", "eval and code constructors are not admitted", evalNeedle);
  }

  if (/<[A-Za-z][^<>]*>/.test(stripped)) {
    const jsx = stripped.match(/<[A-Za-z][^<>]*>/)?.[0] ?? "<";
    return refused("syntax-not-erasable", "JSX/TSX is not admitted in the htm profile", jsx);
  }
  if (/^\s*interface\s+/m.test(source) || /\benum\s+\w+/.test(source)) {
    return refused("syntax-not-erasable", "non-erasable TypeScript is not admitted", "interface");
  }

  return { ok: true, imports: [...new Set(emitted)].sort() };
}
