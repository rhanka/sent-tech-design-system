// Preact htm admission for L1a: allowlist over the real module AST (acorn,
// pinned). Zero transformations: the emitted code is the admitted source
// bytes. Only explicitly admitted constructs pass:
// - static bare imports from the pinned manifest only,
// - the single canonical `const html = htm.bind(h)` binding,
// - `html` used only as a direct tagged-template tag,
// - `h` (imported from preact) used only as a direct factory callee,
// - free (global) identifiers limited to a small explicit set,
// - no forbidden property names anywhere (member, object literal,
//   destructuring, computed or literal),
// - every html-tagged template parsed: static tags restricted to
//   PERMITTED_INTRINSICS plus the pack-declared DS custom elements (static
//   tags only), dynamic tags restricted to resolved DS bindings,
//   SVG refused, props/sinks/styles refused,
// - authored inline styles refused.
// Anything else is refused. The sandboxed frame remains the security
// boundary; admission is defence in depth. Diagnostics capped.

import { Parser } from "acorn";
import { manifestExports } from "./manifest.js";
import { PERMITTED_INTRINSICS, POLICY_LIMITS } from "./policy.js";
import { DS_CUSTOM_ELEMENT_TAGS } from "./registry.js";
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

/** Lowercase SVG element names, including animation, filter, gradient, font and text families. */
const SVG_ELEMENTS: ReadonlySet<string> = new Set([
  "svg", "animate", "animatemotion", "animatetransform", "circle", "clippath",
  "defs", "desc", "discard", "ellipse", "feblend", "fecolormatrix",
  "fecomponenttransfer", "fecomposite", "feconvolvematrix", "fediffuselighting",
  "fedisplacementmap", "fedistantlight", "fedropshadow", "feflood", "fefunca",
  "fefuncb", "fefuncg", "fefuncr", "fegaussianblur", "feimage", "femerge",
  "femergenode", "femorphology", "feoffset", "fepointlight",
  "fespecularlighting", "fespotlight", "fetile", "feturbulence", "filter",
  "font", "font-face", "foreignobject", "g", "hatch", "image", "line",
  "lineargradient", "marker", "mask", "metadata", "mpath", "path", "pattern",
  "polygon", "polyline", "radialgradient", "rect", "set", "solidcolor",
  "stop", "switch", "symbol", "text", "textpath", "title", "tspan", "use",
  "view",
]);

/** Lowercase raw-HTML sink names (member writes and calls). */
const RAW_SINK_NAMES: ReadonlySet<string> = new Set([
  "dangerouslysetinnerhtml",
  "innerhtml",
  "outerhtml",
  "insertadjacenthtml",
]);

/** Small explicit allowlist of free (global) identifiers. Anything else that
 * resolves to a global (eval, Function, globalThis, window, self, document,
 * Reflect, Proxy, Object, setTimeout, ...) is refused. */
const ALLOWED_GLOBALS: ReadonlySet<string> = new Set([
  "Array",
  "Boolean",
  "Date",
  "Infinity",
  "JSON",
  "Math",
  "NaN",
  "Number",
  "String",
  "console",
  "undefined",
]);

/** Forbidden code-shape properties: proto pollution / constructor chains. */
const EVAL_PROP_NAMES: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/** Forbidden sink properties (lowercased). `style` is handled separately. */
const SINK_PROP_NAMES: ReadonlySet<string> = new Set([
  "dangerouslysetinnerhtml",
  "innerhtml",
  "insertadjacenthtml",
  "outerhtml",
  "srcdoc",
]);

/** Known env/code globals refused as free references. Declarations shadowing
 * any known global (allowed or denied) or any import are also refused to keep
 * the allowlist closed under renaming. */
const DENIED_GLOBAL_NAMES: ReadonlySet<string> = new Set([
  "Object",
  "Proxy",
  "Reflect",
  "Function",
  "eval",
  "globalThis",
  "global",
  "window",
  "self",
  "frames",
  "top",
  "parent",
  "opener",
  "document",
  "navigator",
  "location",
  "history",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "Worker",
  "importScripts",
  "setTimeout",
  "clearTimeout",
  "setInterval",
  "clearInterval",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "queueMicrotask",
  "MutationObserver",
  "IntersectionObserver",
  "ResizeObserver",
  "Error",
  "Promise",
  "Symbol",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "RegExp",
  "event",
  "Event",
  "CustomEvent",
]);

interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

function isNode(value: unknown): value is AstNode {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["type"] === "string" &&
    typeof record["start"] === "number" &&
    typeof record["end"] === "number"
  );
}

function asNode(value: unknown): AstNode | undefined {
  return isNode(value) ? value : undefined;
}

function childNodes(node: AstNode): AstNode[] {
  const out: AstNode[] = [];
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "start" || key === "end" || key === "loc" || key === "range") continue;
    const value: unknown = node[key];
    if (isNode(value)) {
      out.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (isNode(item)) out.push(item);
      }
    }
  }
  return out;
}

/** Statically known string value, or undefined when it cannot be proven. */
function staticString(node: AstNode | undefined): string | undefined {
  if (node === undefined) return undefined;
  if (node.type === "Literal" && typeof node["value"] === "string") {
    return node["value"] as string;
  }
  if (node.type === "TemplateLiteral") {
    const expressions = node["expressions"];
    const quasis = node["quasis"];
    if (Array.isArray(expressions) && expressions.length === 0 && Array.isArray(quasis) && quasis.length === 1) {
      const only = quasis[0];
      if (isNode(only)) {
        const cooked: unknown = (only["value"] as Record<string, unknown> | undefined)?.["cooked"];
        if (typeof cooked === "string") return cooked;
      }
    }
    return undefined;
  }
  if (node.type === "BinaryExpression" && node["operator"] === "+") {
    const left = staticString(asNode(node["left"]));
    const right = staticString(asNode(node["right"]));
    if (left !== undefined && right !== undefined) return left + right;
  }
  return undefined;
}

interface MemberKey {
  /** Static key text, if provable. */
  name: string | undefined;
  /** True when the key cannot be resolved statically (non-numeric). */
  dynamic: boolean;
}

/** Resolve a MemberExpression key: FAIL CLOSED — only string/number literals
 * admit as computed keys; any other computed key (identifiers, concatenations,
 * templates) is refused as dynamic with no identifier resolution. */
function memberKey(node: AstNode): MemberKey {
  const property = asNode(node["property"]);
  if (node["computed"] === true) {
    if (property !== undefined && property.type === "Literal" && typeof property["value"] === "number") {
      return { name: undefined, dynamic: false };
    }
    if (property !== undefined && property.type === "Literal" && typeof property["value"] === "string") {
      return { name: property["value"] as string, dynamic: false };
    }
    return { name: undefined, dynamic: true };
  }
  if (property !== undefined && property.type === "Identifier" && typeof property["name"] === "string") {
    return { name: property["name"] as string, dynamic: false };
  }
  if (property !== undefined && property.type === "PrivateIdentifier") {
    return { name: "#private", dynamic: false };
  }
  return { name: undefined, dynamic: true };
}

/** Leftmost root identifier of an expression (through member/chain wrappers). */
function rootIdentifier(node: AstNode | undefined): string | undefined {
  let current = node;
  while (current !== undefined) {
    if (current.type === "Identifier" && typeof current["name"] === "string") {
      return current["name"] as string;
    }
    if (current.type === "MemberExpression" || current.type === "OptionalMemberExpression") {
      current = asNode(current["object"]);
      continue;
    }
    if (current.type === "ChainExpression") {
      current = asNode(current["expression"]);
      continue;
    }
    return undefined;
  }
  return undefined;
}

/** Classify a static property name. Returns the refusal family or null. */
function classifyPropName(raw: string | undefined): "eval" | "sink" | "style" | null {
  if (raw === undefined) return null;
  const name = raw.toLowerCase();
  if (name === "style") return "style";
  if (EVAL_PROP_NAMES.has(name)) return "eval";
  if (SINK_PROP_NAMES.has(name)) return "sink";
  const loweredRawSink = raw.toLowerCase();
  if (RAW_SINK_NAMES.has(loweredRawSink)) return "sink";
  return null;
}

function codeForPropKind(kind: "eval" | "sink" | "style"): string {
  if (kind === "eval") return "eval-not-allowed";
  if (kind === "style") return "style-not-allowed";
  return "svg-hand-drawn-not-allowed";
}

interface PendingCall {
  callee: AstNode;
  construct: boolean;
  node: AstNode;
}

interface Binding {
  name: string;
  init: AstNode | undefined;
  node: AstNode;
}

interface ImportRecord {
  specifier: string;
  node: AstNode;
  defaultLocal: string | undefined;
  named: Array<{ imported: string; local: string }>;
  namespace: boolean;
  sideEffect: boolean;
  attributes: boolean;
}

function isBareSpecifier(specifier: string): boolean {
  if (specifier.startsWith(".") || specifier.startsWith("/")) return false;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) return false;
  if (specifier.includes("\\")) return false;
  return true;
}

function quasiText(quasi: AstNode): string {
  const cooked: unknown = (quasi["value"] as Record<string, unknown> | undefined)?.["cooked"];
  return typeof cooked === "string" ? cooked : "";
}

/** Template text with one placeholder per interpolation, so markup scans never read expression bytes. */
function templateText(quasis: AstNode[]): string {
  return quasis.map(quasiText).join("");
}

const TAG_PATTERN = /<\/?([A-Za-z][A-Za-z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)\/?>/g;
/** Spaced tag opens (`< svg>`, `< script>`, `</ div>`, `< /div>`): malformed, never a named element. */
const SPACED_TAG_PATTERN = /<\s*\/\s+[A-Za-z]|<\s+[A-Za-z\/]/;
const ATTR_SINK_PATTERN = /[<'"\s](dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML)\s*=/;
const ATTR_NAME_PATTERN = /([A-Za-z0-9:_-]+)\s*=/g;
const V_HTML_PATTERN = /[<'"\s]v-html(?=[\s=/>])/;
const STYLE_TAG_PATTERN = /<style[\s>/]/i;
const STYLE_ATTR_PATTERN = /[<'"\s]style\s*=/i;
const BARE_STYLE_PATTERN = /[<'"\s]style(?=[\s/>])/i;
/** Method reads that must never be taken as values (extraction bypasses direct-call refusals). */
const EXTRACTED_METHOD_NAMES: ReadonlySet<string> = new Set([
  "setattribute",
  "createelement",
  "createelementns",
  "outerhtml",
  "innerhtml",
]);
const isExtractedMethodName = (raw: string | undefined): boolean => {
  if (raw === undefined) return false;
  const lowered = raw.toLowerCase();
  return EXTRACTED_METHOD_NAMES.has(lowered) || lowered.startsWith("insertadjacent");
};
const codeForExtractedMethod = (raw: string): string =>
  raw.toLowerCase() === "setattribute" ? "eval-not-allowed" : "svg-hand-drawn-not-allowed";

/** Pack-declared DS custom elements (the four Elements registrations from the
 * pinned pack manifest): admitted exactly as static tags with the same
 * attribute/prop rules as intrinsics. Every other custom element stays
 * refused. Dynamic tags never resolve to custom elements. */
const DS_CUSTOM_ELEMENTS: ReadonlySet<string> = new Set(
  DS_CUSTOM_ELEMENT_TAGS.map((tag) => tag.toLowerCase()),
);

export function admitPreactHtm(source: string): AdmissionOk | AdmissionRefused {
  const violations: Diagnostic[] = [];
  const add = (code: string, message: string, needle?: string): void => {
    const diagnostic: Diagnostic = { code, severity: "error", stage: "admission", message, path: PATH };
    if (needle !== undefined) {
      const start = source.indexOf(needle);
      if (start >= 0) {
        diagnostic.start = start;
        diagnostic.end = start + needle.length;
      }
    }
    violations.push(diagnostic);
  };
  const needleOf = (node: AstNode, fallback?: string): string | undefined => {
    if (node.start >= 0 && node.end > node.start && node.end - node.start <= 120) {
      return source.slice(node.start, node.end);
    }
    return fallback;
  };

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
    return {
      ok: false,
      code: "limit-exceeded",
      diagnostics: [
        {
          code: "limit-exceeded",
          severity: "error",
          stage: "admission",
          message: `source has ${bytes} bytes, limit is ${POLICY_LIMITS.maxSourceBytes}`,
          path: PATH,
        },
      ],
    };
  }

  let root: AstNode;
  try {
    root = Parser.parse(source, { ecmaVersion: "latest", sourceType: "module" }) as unknown as AstNode;
  } catch {
    return {
      ok: false,
      code: "syntax-not-erasable",
      diagnostics: [
        {
          code: "syntax-not-erasable",
          severity: "error",
          stage: "admission",
          message: "source is not parsable module JS; JSX/TSX and non-erasable syntax are not admitted",
          path: PATH,
        },
      ],
    };
  }

  let hasDefaultExport = false;
  let hasDynamicImport = false;
  let dynamicImportNode: AstNode | undefined;
  const reExports: AstNode[] = [];
  const imports: ImportRecord[] = [];
  const templates: Array<{ tag: AstNode | undefined; quasis: AstNode[]; expressions: AstNode[]; node: AstNode }> = [];
  const calls: PendingCall[] = [];
  const bindings: Binding[] = [];
  const memberWrites: AstNode[] = [];

  const emitted: string[] = [];

  const visit = (node: AstNode): void => {
    switch (node.type) {
      case "ExportDefaultDeclaration":
        hasDefaultExport = true;
        break;
      case "ImportExpression":
        hasDynamicImport = true;
        dynamicImportNode ??= node;
        break;
      case "CallExpression": {
        const callee = asNode(node["callee"]);
        if (callee !== undefined && callee.type === "Import") {
          hasDynamicImport = true;
          dynamicImportNode ??= node;
        } else if (callee !== undefined) {
          calls.push({ callee, construct: false, node });
        }
        break;
      }
      case "NewExpression": {
        const callee = asNode(node["callee"]);
        if (callee !== undefined) calls.push({ callee, construct: true, node });
        break;
      }
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration":
        reExports.push(node);
        break;
      case "ImportDeclaration": {
        const sourceNode = asNode(node["source"]);
        const specifier = sourceNode !== undefined && sourceNode.type === "Literal" && typeof sourceNode["value"] === "string"
          ? (sourceNode["value"] as string)
          : "";
        const record: ImportRecord = {
          specifier,
          node,
          defaultLocal: undefined,
          named: [],
          namespace: false,
          sideEffect: true,
          attributes: false,
        };
        const specifiers = node["specifiers"];
        if (Array.isArray(specifiers) && specifiers.length > 0) {
          record.sideEffect = false;
          for (const item of specifiers) {
            if (!isNode(item)) continue;
            if (item.type === "ImportDefaultSpecifier") {
              const local = asNode(item["local"]);
              if (local !== undefined && local.type === "Identifier" && typeof local["name"] === "string") {
                record.defaultLocal = local["name"] as string;
              }
            } else if (item.type === "ImportNamespaceSpecifier") {
              record.namespace = true;
            } else if (item.type === "ImportSpecifier") {
              const imported = asNode(item["imported"]);
              const local = asNode(item["local"]);
              const importedName = imported !== undefined
                ? imported.type === "Identifier" && typeof imported["name"] === "string"
                  ? (imported["name"] as string)
                  : imported.type === "Literal" && typeof imported["value"] === "string"
                    ? (imported["value"] as string)
                    : undefined
                : undefined;
              const localName = local !== undefined && local.type === "Identifier" && typeof local["name"] === "string"
                ? (local["name"] as string)
                : undefined;
              if (importedName !== undefined && localName !== undefined) {
                record.named.push({ imported: importedName, local: localName });
              }
            }
          }
        }
        const attrs = node["attributes"] ?? node["assertions"];
        record.attributes = Array.isArray(attrs) && attrs.length > 0;
        imports.push(record);
        break;
      }
      case "TaggedTemplateExpression": {
        const tag = asNode(node["tag"]);
        const quasi = asNode(node["quasi"]);
        if (quasi !== undefined && quasi.type === "TemplateLiteral") {
          const quasis = Array.isArray(quasi["quasis"]) ? (quasi["quasis"] as unknown[]).filter(isNode) : [];
          const expressions = Array.isArray(quasi["expressions"])
            ? (quasi["expressions"] as unknown[]).filter(isNode)
            : [];
          templates.push({ tag, quasis, expressions, node });
        }
        break;
      }
      case "VariableDeclarator": {
        const id = asNode(node["id"]);
        const init = asNode(node["init"]);
        if (id !== undefined && id.type === "Identifier" && typeof id["name"] === "string") {
          bindings.push({ name: id["name"] as string, init, node });
        }
        break;
      }
      case "AssignmentExpression": {
        const left = asNode(node["left"]);
        const right = asNode(node["right"]);
        if (left !== undefined && left.type === "Identifier" && typeof left["name"] === "string") {
          bindings.push({ name: left["name"] as string, init: right, node });
        }
        if (left !== undefined && left.type === "MemberExpression") memberWrites.push(node);
        break;
      }
      default:
        break;
    }
    for (const child of childNodes(node)) visit(child);
  };
  visit(root);

  const finish = (): AdmissionOk | AdmissionRefused => {
    if (violations.length === 0) return { ok: true, imports: [...new Set(emitted)].sort() };
    return { ok: false, code: violations[0]?.code ?? "syntax-not-erasable", diagnostics: violations.slice(0, POLICY_LIMITS.maxDiagnostics) };
  };

  if (!hasDefaultExport) {
    add("syntax-not-erasable", "missing default component export", "export");
    return finish();
  }
  if (hasDynamicImport) {
    add("import-not-allowed", "dynamic import is not admitted", needleOf(dynamicImportNode ?? root, "import("));
    return finish();
  }
  if (reExports.length > 0) {
    const first = reExports[0] as AstNode;
    add("import-not-allowed", "re-export is not admitted", needleOf(first, "export"));
    return finish();
  }

  if (imports.length > POLICY_LIMITS.maxImports) {
    add(
      "limit-exceeded",
      `source has ${imports.length} imports, limit is ${POLICY_LIMITS.maxImports}`,
    );
    return finish();
  }

  const boundNames = new Set<string>();
  const htmLocals = new Set<string>();
  const hLocals = new Set<string>();
  const dsLocals = new Set<string>();
  const allImportLocals = new Set<string>();
  for (const entry of imports) {
    if (entry.specifier.endsWith(".css")) {
      add("style-not-allowed", `stylesheet import ${entry.specifier} is not admitted`, needleOf(entry.node));
      continue;
    }
    if (!isBareSpecifier(entry.specifier)) {
      add("import-not-allowed", `specifier ${entry.specifier} is not a static bare import`, needleOf(entry.node));
      continue;
    }
    const allowed = manifestExports(entry.specifier);
    if (allowed === undefined) {
      add("import-not-allowed", `undeclared import ${entry.specifier}`, needleOf(entry.node));
      continue;
    }
    if (entry.attributes) {
      add("import-not-allowed", `import attributes on ${entry.specifier} are not admitted`, needleOf(entry.node));
      continue;
    }
    if (entry.namespace) {
      add("import-not-allowed", `namespace import from ${entry.specifier} is not admitted`, needleOf(entry.node));
      continue;
    }
    if (entry.defaultLocal !== undefined) {
      if (!allowed.includes("default")) {
        add(
          "import-not-allowed",
          `default import from ${entry.specifier} is not admitted`,
          needleOf(entry.node),
        );
        continue;
      }
      boundNames.add(entry.defaultLocal);
      allImportLocals.add(entry.defaultLocal);
      if (entry.specifier === "htm") htmLocals.add(entry.defaultLocal);
    }
    let namedRefused = false;
    for (const named of entry.named) {
      if (!allowed.includes(named.imported)) {
        add(
          "import-not-allowed",
          `named import ${named.imported} from ${entry.specifier} is not in the manifest`,
          needleOf(entry.node),
        );
        namedRefused = true;
        break;
      }
      if (entry.specifier === "preact" && named.imported === "h") hLocals.add(named.local);
      if (entry.specifier === "@sentropic/design-system-preact" || entry.specifier === "@sentropic/dataviz-preact") {
        dsLocals.add(named.local);
      }
    }
    if (namedRefused) continue;
    emitted.push(entry.specifier);
    if (entry.defaultLocal !== undefined) boundNames.add(entry.defaultLocal);
    for (const named of entry.named) {
      boundNames.add(named.local);
      allImportLocals.add(named.local);
    }
  }
  if (violations.length > 0) return finish();

  if (templates.length > POLICY_LIMITS.maxHtmlTemplates) {
    add(
      "limit-exceeded",
      `source has ${templates.length} htm templates, limit is ${POLICY_LIMITS.maxHtmlTemplates}`,
    );
    return finish();
  }

  // Canonical html bindings: const html = htm.bind(h) (any local names).
  const htmlLocals = new Set<string>();
  const canonicalHtmlNodes = new Set<AstNode>();
  const isCanonicalHtmlInit = (init: AstNode | undefined): boolean => {
    if (init === undefined || init.type !== "CallExpression") return false;
    const callee = asNode(init["callee"]);
    if (callee === undefined) return false;
    if (callee.type !== "MemberExpression" && callee.type !== "OptionalMemberExpression") return false;
    const obj = asNode(callee["object"]);
    if (obj === undefined || obj.type !== "Identifier" || typeof obj["name"] !== "string") return false;
    if (!htmLocals.has(obj["name"] as string)) return false;
    const key = memberKey(callee);
    if (key.dynamic || key.name !== "bind") return false;
    const args = init["arguments"];
    if (!Array.isArray(args) || args.length !== 1) return false;
    const first = asNode(args[0]);
    if (first === undefined || first.type !== "Identifier" || typeof first["name"] !== "string") return false;
    return hLocals.has(first["name"] as string);
  };
  for (const binding of bindings) {
    if (binding.node.type === "VariableDeclarator" && isCanonicalHtmlInit(binding.init)) {
      htmlLocals.add(binding.name);
      canonicalHtmlNodes.add(binding.node);
    }
  }

  // Lexical scope resolution (fail closed): module, function, arrow, block,
  // switch, catch, class and loop scopes; `var` hoists to the nearest
  // function or module scope, `let`/`const`/class/params/catch stay local. A reference
  // admits only when it resolves to an enclosing binding or to the free
  // allowlist; declaring a name never admits it elsewhere.
  // declaredNodes marks Identifier nodes that bind (not references).
  const declaredNodes = new Set<AstNode>();
  interface Scope {
    kind: string;
    parent: Scope | null;
    bindings: Set<string>;
  }
  const rootScope: Scope = { kind: "module", parent: null, bindings: new Set<string>() };
  const scopeForNode = new Map<AstNode, Scope>();
  const patternIdNodes = (pattern: AstNode | undefined, out: AstNode[]): void => {
    if (pattern === undefined) return;
    if (pattern.type === "Identifier") {
      out.push(pattern);
      return;
    }
    if (pattern.type === "ObjectPattern") {
      const props = pattern["properties"];
      if (Array.isArray(props)) {
        for (const prop of props) {
          if (!isNode(prop)) continue;
          if (prop.type === "Property") {
            patternIdNodes(asNode(prop["value"]), out);
          } else if (prop.type === "RestElement") {
            patternIdNodes(asNode(prop["argument"]), out);
          }
        }
      }
      return;
    }
    if (pattern.type === "ArrayPattern") {
      const elements = pattern["elements"];
      if (Array.isArray(elements)) {
        for (const el of elements) {
          if (isNode(el)) patternIdNodes(el, out);
        }
      }
      return;
    }
    if (pattern.type === "RestElement") {
      patternIdNodes(asNode(pattern["argument"]), out);
      return;
    }
    if (pattern.type === "AssignmentPattern") {
      patternIdNodes(asNode(pattern["left"]), out);
    }
  };
  const declarePatternIn = (pattern: AstNode | undefined, scope: Scope): void => {
    const ids: AstNode[] = [];
    patternIdNodes(pattern, ids);
    for (const idNode of ids) {
      declaredNodes.add(idNode);
      const n: unknown = idNode["name"];
      if (typeof n === "string") scope.bindings.add(n);
    }
  };
  const nearestFunctionScope = (stack: Scope[]): Scope => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const candidate = stack[index] as Scope | undefined;
      if (candidate !== undefined && (candidate.kind === "module" || candidate.kind === "function")) {
        return candidate;
      }
    }
    return rootScope;
  };
  const buildScopes = (node: AstNode, stack: Scope[]): void => {
    const top = stack[stack.length - 1] ?? rootScope;
    switch (node.type) {
      case "ImportDeclaration": {
        const specifiers = node["specifiers"];
        if (Array.isArray(specifiers)) {
          for (const item of specifiers) {
            if (!isNode(item)) continue;
            const local = asNode(item["local"]);
            if (local !== undefined && local.type === "Identifier" && typeof local["name"] === "string") {
              rootScope.bindings.add(local["name"] as string);
            }
          }
        }
        for (const child of childNodes(node)) buildScopes(child, stack);
        return;
      }
      case "VariableDeclaration": {
        const kind: unknown = node["kind"];
        const target = kind === "var" ? nearestFunctionScope(stack) : top;
        const decls = node["declarations"];
        if (Array.isArray(decls)) {
          for (const decl of decls) {
            if (!isNode(decl)) continue;
            declarePatternIn(asNode(decl["id"]), target);
          }
        }
        for (const child of childNodes(node)) buildScopes(child, stack);
        return;
      }
      case "FunctionDeclaration": {
        const id = asNode(node["id"]);
        if (id !== undefined && id.type === "Identifier" && typeof id["name"] === "string") {
          declaredNodes.add(id);
          top.bindings.add(id["name"] as string);
        }
        const fnScope: Scope = { kind: "function", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, fnScope);
        const params = node["params"];
        if (Array.isArray(params)) {
          for (const param of params) {
            if (isNode(param)) declarePatternIn(param, fnScope);
          }
        }
        const next = [...stack, fnScope];
        for (const child of childNodes(node)) {
          if (child === id) continue;
          buildScopes(child, next);
        }
        return;
      }
      case "FunctionExpression": {
        const fnScope: Scope = { kind: "function", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, fnScope);
        const id = asNode(node["id"]);
        if (id !== undefined && id.type === "Identifier" && typeof id["name"] === "string") {
          declaredNodes.add(id);
          fnScope.bindings.add(id["name"] as string);
        }
        const params = node["params"];
        if (Array.isArray(params)) {
          for (const param of params) {
            if (isNode(param)) declarePatternIn(param, fnScope);
          }
        }
        const next = [...stack, fnScope];
        for (const child of childNodes(node)) {
          if (child === id) continue;
          buildScopes(child, next);
        }
        return;
      }
      case "ArrowFunctionExpression": {
        const fnScope: Scope = { kind: "function", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, fnScope);
        const params = node["params"];
        if (Array.isArray(params)) {
          for (const param of params) {
            if (isNode(param)) declarePatternIn(param, fnScope);
          }
        }
        const next = [...stack, fnScope];
        for (const child of childNodes(node)) buildScopes(child, next);
        return;
      }
      case "BlockStatement":
      case "StaticBlock": {
        const blockScope: Scope = { kind: "block", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, blockScope);
        const next = [...stack, blockScope];
        for (const child of childNodes(node)) buildScopes(child, next);
        return;
      }
      case "SwitchStatement": {
        // One block scope for the whole switch: `let`/`const`/`class`/
        // block-level `function` in any case clause bind here, never in the
        // enclosing function or module scope. `var` still hoists via
        // VariableDeclaration handling; the discriminant holds no bindings.
        const switchScope: Scope = { kind: "switch", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, switchScope);
        const next = [...stack, switchScope];
        for (const child of childNodes(node)) buildScopes(child, next);
        return;
      }
      case "CatchClause": {
        const catchScope: Scope = { kind: "catch", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, catchScope);
        declarePatternIn(asNode(node["param"]), catchScope);
        const next = [...stack, catchScope];
        for (const child of childNodes(node)) {
          const param = asNode(node["param"]);
          if (param !== undefined && child === param) continue;
          buildScopes(child, next);
        }
        // Param defaults may hold nested functions; build them inside the catch scope.
        const param = asNode(node["param"]);
        if (param !== undefined) buildScopes(param, next);
        return;
      }
      case "ClassDeclaration": {
        const id = asNode(node["id"]);
        if (id !== undefined && id.type === "Identifier" && typeof id["name"] === "string") {
          declaredNodes.add(id);
          top.bindings.add(id["name"] as string);
        }
        const classScope: Scope = { kind: "class", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, classScope);
        const superClass = asNode(node["superClass"]);
        if (superClass !== undefined) buildScopes(superClass, stack);
        const next = [...stack, classScope];
        for (const child of childNodes(node)) {
          if (child === id || (superClass !== undefined && child === superClass)) continue;
          buildScopes(child, next);
        }
        return;
      }
      case "ClassExpression": {
        const classScope: Scope = { kind: "class", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, classScope);
        const id = asNode(node["id"]);
        if (id !== undefined && id.type === "Identifier" && typeof id["name"] === "string") {
          declaredNodes.add(id);
          classScope.bindings.add(id["name"] as string);
        }
        const superClass = asNode(node["superClass"]);
        if (superClass !== undefined) buildScopes(superClass, stack);
        const next = [...stack, classScope];
        for (const child of childNodes(node)) {
          if (child === id || (superClass !== undefined && child === superClass)) continue;
          buildScopes(child, next);
        }
        return;
      }
      case "ForStatement":
      case "ForInStatement":
      case "ForOfStatement": {
        const loopScope: Scope = { kind: "loop", parent: top, bindings: new Set<string>() };
        scopeForNode.set(node, loopScope);
        const next = [...stack, loopScope];
        for (const child of childNodes(node)) {
          const childNode = child;
          // `var` heads hoist via VariableDeclaration handling; `let`/`const` stay in the loop scope.
          void childNode;
          buildScopes(child, next);
        }
        return;
      }
      default:
        break;
    }
    for (const child of childNodes(node)) buildScopes(child, stack);
  };
  buildScopes(root, [rootScope]);
  const isBound = (name: string, scope: Scope): boolean => {
    let current: Scope | null = scope;
    while (current !== null) {
      if (current.bindings.has(name)) return true;
      current = current.parent;
    }
    return false;
  };

  // Refuse shadowing of imports, of the htm/h/html bindings and of known globals.
  // FAIL CLOSED: every declaration site is covered (var/let/const, function and
  // class ids, params of every function kind including arrows, catch params,
  // destructuring, rest and defaults); any declared name that matches an
  // allowlisted global, a denied global, an import local, the html/h/htm
  // bindings or the createElement factory name is refused.
  const RESERVED_DECL_NAMES: ReadonlySet<string> = new Set([
    "createElement",
    "h",
    "htm",
    "html",
  ]);
  const checkShadowDeclarations = (node: AstNode): void => {
    const checkName = (nameNode: AstNode | undefined, declaratorNode: AstNode): void => {
      if (nameNode === undefined || nameNode.type !== "Identifier" || typeof nameNode["name"] !== "string") return;
      const name = nameNode["name"] as string;
      if (canonicalHtmlNodes.has(declaratorNode)) return;
      if (htmLocals.has(name) || hLocals.has(name) || htmlLocals.has(name)) {
        add("import-not-allowed", `rebinding ${name} is not admitted; use the imported binding directly`, needleOf(declaratorNode, name));
        return;
      }
      if (allImportLocals.has(name)) {
        add("import-not-allowed", `shadowing imported binding ${name} is not admitted`, needleOf(declaratorNode, name));
        return;
      }
      if (RESERVED_DECL_NAMES.has(name)) {
        add("import-not-allowed", `shadowing binding ${name} is not admitted`, needleOf(declaratorNode, name));
        return;
      }
      if (ALLOWED_GLOBALS.has(name) || DENIED_GLOBAL_NAMES.has(name)) {
        add("eval-not-allowed", `shadowing global ${name} is not admitted`, needleOf(declaratorNode, name));
      }
    };
    const gatherPatternNames = (pattern: AstNode | undefined, out: AstNode[]): void => {
      if (pattern === undefined) return;
      if (pattern.type === "Identifier") {
        out.push(pattern);
        return;
      }
      if (pattern.type === "ObjectPattern") {
        const props = pattern["properties"];
        if (Array.isArray(props)) {
          for (const prop of props) {
            if (!isNode(prop)) continue;
            if (prop.type === "Property") gatherPatternNames(asNode(prop["value"]), out);
            else if (prop.type === "RestElement") gatherPatternNames(asNode(prop["argument"]), out);
          }
        }
        return;
      }
      if (pattern.type === "ArrayPattern") {
        const elements = pattern["elements"];
        if (Array.isArray(elements)) {
          for (const el of elements) {
            if (isNode(el)) gatherPatternNames(el, out);
          }
        }
        return;
      }
      if (pattern.type === "RestElement") {
        gatherPatternNames(asNode(pattern["argument"]), out);
        return;
      }
      if (pattern.type === "AssignmentPattern") {
        gatherPatternNames(asNode(pattern["left"]), out);
      }
    };
    const walkShadows = (current: AstNode): void => {
      switch (current.type) {
        case "VariableDeclarator": {
          const names: AstNode[] = [];
          gatherPatternNames(asNode(current["id"]), names);
          for (const nameNode of names) checkName(nameNode, current);
          break;
        }
        case "FunctionDeclaration":
        case "FunctionExpression":
        case "ArrowFunctionExpression": {
          const id = asNode(current["id"]);
          if (id !== undefined && id.type === "Identifier") checkName(id, current);
          const params = current["params"];
          if (Array.isArray(params)) {
            for (const param of params) {
              if (!isNode(param)) continue;
              const names: AstNode[] = [];
              gatherPatternNames(param, names);
              for (const nameNode of names) checkName(nameNode, current);
            }
          }
          break;
        }
        case "ClassDeclaration":
        case "ClassExpression": {
          const id = asNode(current["id"]);
          if (id !== undefined && id.type === "Identifier") checkName(id, current);
          break;
        }
        case "CatchClause": {
          const names: AstNode[] = [];
          gatherPatternNames(asNode(current["param"]), names);
          for (const nameNode of names) checkName(nameNode, current);
          break;
        }
        default:
          break;
      }
      for (const child of childNodes(current)) walkShadows(child);
    };
    walkShadows(node);
  };
  checkShadowDeclarations(root);
  // Imports other than the allowed bindings: any import local that shadows an
  // allowlisted or denied global is refused (fail closed under renaming).
  for (const entry of imports) {
    const locals: string[] = [];
    if (entry.defaultLocal !== undefined) locals.push(entry.defaultLocal);
    for (const named of entry.named) locals.push(named.local);
    for (const local of locals) {
      if (ALLOWED_GLOBALS.has(local) || DENIED_GLOBAL_NAMES.has(local)) {
        add("eval-not-allowed", `shadowing global ${local} is not admitted`, needleOf(entry.node, local));
      }
    }
  }
  if (violations.length > 0) return finish();

  for (const template of templates) {
    const tag = template.tag;
    const isHtmlTag = tag !== undefined && tag.type === "Identifier" && typeof tag["name"] === "string" && htmlLocals.has(tag["name"] as string);
    if (!isHtmlTag) {
      add("import-not-allowed", "only the html binding may tag templates; aliasing or rebinding htm/html is not admitted", needleOf(template.node, "html"));
      continue;
    }
    const text = templateText(template.quasis);
    // Spaced opens are checked per quasi: a static `< svg>` lives in one
    // quasi, while a dynamic tag `<${X} tone=...>` joins to `< tone=...>`
    // only after placeholder erasure and must keep its import-not-allowed path.
    let spacedFound: string | undefined;
    for (const quasi of template.quasis) {
      const part = quasiText(quasi);
      const hit = SPACED_TAG_PATTERN.exec(part);
      if (hit !== null) {
        spacedFound = hit[0];
        break;
      }
    }
    if (spacedFound !== undefined) {
      add(
        "svg-hand-drawn-not-allowed",
        `spaced tag ${spacedFound.slice(0, 32)} is not admitted; write tags without space after <`,
        spacedFound.slice(0, 32),
      );
      continue;
    }
    const styleMatch = STYLE_TAG_PATTERN.exec(text);
    if (styleMatch !== null) {
      add("style-not-allowed", "authored <style> blocks are not admitted", styleMatch[0]);
      continue;
    }
    if (STYLE_ATTR_PATTERN.exec(text) !== null) {
      add("style-not-allowed", "authored inline style attribute is not admitted; use a packed DS component", "style=");
      continue;
    }
    if (BARE_STYLE_PATTERN.exec(text) !== null) {
      add("style-not-allowed", "authored bare style attribute is not admitted; use a packed DS component", "style");
      continue;
    }
    const attrSink = ATTR_SINK_PATTERN.exec(text) ?? V_HTML_PATTERN.exec(text);
    if (attrSink !== null) {
      add(
        "svg-hand-drawn-not-allowed",
        `raw-HTML sink ${attrSink[0].trim()} is not admitted; render through a packed DS component`,
        attrSink[0].trim(),
      );
      continue;
    }
    if (text.includes("{@html}")) {
      add(
        "svg-hand-drawn-not-allowed",
        "raw-HTML sink {@html} is not admitted; render through a packed DS component",
        "{@html}",
      );
      continue;
    }
    // Every attribute name in the static markup must clear the forbidden set.
    let attrRefused = false;
    ATTR_NAME_PATTERN.lastIndex = 0;
    let attrMatch: RegExpExecArray | null;
    // eslint-disable-next-line no-cond-assign
    while ((attrMatch = ATTR_NAME_PATTERN.exec(text)) !== null) {
      const attrName = (attrMatch[1] ?? "").toLowerCase();
      if (attrName === "style") {
        add("style-not-allowed", "authored inline style attribute is not admitted; use a packed DS component", attrMatch[0].slice(0, 32));
        attrRefused = true;
        break;
      }
      const kind = classifyPropName(attrName);
      if (kind !== null) {
        add(codeForPropKind(kind), `forbidden attribute ${attrMatch[1]} is not admitted`, attrMatch[0].slice(0, 32));
        attrRefused = true;
        break;
      }
    }
    if (attrRefused) continue;
    let tagRefused = false;
    TAG_PATTERN.lastIndex = 0;
    let tagMatch: RegExpExecArray | null;
    // eslint-disable-next-line no-cond-assign
    while ((tagMatch = TAG_PATTERN.exec(text)) !== null) {
      const name = (tagMatch[1] ?? "").toLowerCase();
      if (SVG_ELEMENTS.has(name)) {
        add(
          "svg-hand-drawn-not-allowed",
          `hand-drawn <${tagMatch[1]}> is not admitted; use a packed DS figure`,
          tagMatch[0].slice(0, 32),
        );
        tagRefused = true;
        break;
      }
      if (
        !(PERMITTED_INTRINSICS as readonly string[]).includes(name) &&
        !DS_CUSTOM_ELEMENTS.has(name)
      ) {
        add(
          "svg-hand-drawn-not-allowed",
          `intrinsic <${tagMatch[1]}> is not permitted; render through a packed DS component`,
          tagMatch[0].slice(0, 32),
        );
        tagRefused = true;
        break;
      }
    }
    if (tagRefused) continue;
    let interpolationRefused = false;
    for (let index = 0; index < template.expressions.length; index += 1) {
      const previous = template.quasis[index];
      const ending = previous !== undefined ? quasiText(previous) : "";
      const expression = template.expressions[index] as AstNode;
      if (ending.endsWith("<")) {
        const tagName = expression.type === "Identifier" && typeof expression["name"] === "string"
          ? (expression["name"] as string)
          : undefined;
        if (tagName === undefined || !dsLocals.has(tagName)) {
          const rootName = rootIdentifier(expression);
          add(
            "import-not-allowed",
            expression.type === "Identifier"
              ? `dynamic tag ${rootName ?? "?"} does not resolve to a permitted binding`
              : "dynamic tag member or computed expression is not admitted; use a permitted binding directly",
            needleOf(expression, "<${"),
          );
          interpolationRefused = true;
          break;
        }
        continue;
      }
      if (ending.endsWith("</")) {
        add("import-not-allowed", "dynamic closing tag is not admitted", needleOf(expression, "</${"));
        interpolationRefused = true;
        break;
      }
      // FAIL CLOSED: any interpolation inside a tag admits only as the
      // quoted/unquoted VALUE of an allowed attribute name. Bare
      // interpolations in tag or attribute-name position (including spreads
      // with or without `...`) are refused with no identifier resolution.
      const before = template.quasis.slice(0, index + 1).map(quasiText).join("");
      if (before.lastIndexOf("<") > before.lastIndexOf(">")) {
        const tagFragment = before.slice(before.lastIndexOf("<") + 1);
        const direct = /([A-Za-z0-9:_-]+)\s*=\s*["']?$/.exec(tagFragment);
        const inDouble = /([A-Za-z0-9:_-]+)\s*=\s*"[^"]*$/.exec(tagFragment);
        const inSingle = /([A-Za-z0-9:_-]+)\s*=\s*'[^']*$/.exec(tagFragment);
        const attrMatch = inDouble ?? inSingle ?? direct;
        if (attrMatch === null) {
          const isSpread = /\.\.\.\s*$/.test(ending);
          add(
            "eval-not-allowed",
            isSpread
              ? "unrestricted prop spread is not admitted"
              : "interpolation in tag or attribute-name position is not admitted; interpolation admits only attribute values and child content",
            needleOf(expression, isSpread ? "...${" : "${"),
          );
          interpolationRefused = true;
          break;
        }
        const attrName = (attrMatch[1] ?? "").toLowerCase();
        if (attrName === "style") {
          add("style-not-allowed", "authored inline style attribute is not admitted; use a packed DS component", needleOf(expression, "style="));
          interpolationRefused = true;
          break;
        }
        const kind = classifyPropName(attrMatch[1] ?? "");
        if (kind !== null) {
          add(codeForPropKind(kind), `forbidden attribute ${attrMatch[1]} is not admitted`, needleOf(expression, attrMatch[1]));
          interpolationRefused = true;
          break;
        }
      }
    }
    if (interpolationRefused) continue;
    const everyQuasiBlank = template.quasis.every((quasi) => quasiText(quasi).trim().length === 0);
    if (everyQuasiBlank && template.expressions.length > 0) {
      add("eval-not-allowed", "computed markup sink is not admitted", "${");
    }
  }
  if (violations.length > 0) return finish();

  // Forbidden property names anywhere: member access, object literals, destructuring.
  const checkPropKey = (rawName: string | undefined, nodeForNeedle: AstNode, isDynamic: boolean): void => {
    if (isDynamic) {
      add(
        "eval-not-allowed",
        "computed member with an unresolvable key is not admitted",
        needleOf(nodeForNeedle),
      );
      return;
    }
    const kind = classifyPropName(rawName);
    if (kind !== null) {
      add(codeForPropKind(kind), `forbidden property ${rawName ?? "?"} is not admitted`, needleOf(nodeForNeedle, rawName ?? undefined));
    }
  };

  const objectKeyName = (property: AstNode): { name: string | undefined; dynamic: boolean } => {
    const computed = property["computed"] === true;
    const key = asNode(property["key"]);
    if (!computed) {
      if (key !== undefined && key.type === "Identifier" && typeof key["name"] === "string") {
        return { name: key["name"] as string, dynamic: false };
      }
      if (key !== undefined && key.type === "Literal" && typeof key["value"] === "string") {
        return { name: key["value"] as string, dynamic: false };
      }
      if (key !== undefined && key.type === "Literal" && typeof key["value"] === "number") {
        return { name: undefined, dynamic: false };
      }
      return { name: undefined, dynamic: true };
    }
    if (key === undefined) return { name: undefined, dynamic: true };
    if (key.type === "Literal" && typeof key["value"] === "number") return { name: undefined, dynamic: false };
    if (key.type === "Literal" && typeof key["value"] === "string") {
      return { name: key["value"] as string, dynamic: false };
    }
    // FAIL CLOSED: computed keys admit only string/number literals.
    // Identifiers, binary concatenations and template literals are refused
    // as dynamic with no resolution.
    return { name: undefined, dynamic: true };
  };

  const walkForbiddenProps = (node: AstNode): void => {
    if (node.type === "MemberExpression" || node.type === "OptionalMemberExpression") {
      const key = memberKey(node);
      // Numeric indices are safe; any other unresolvable computed key is refused.
      // FAIL CLOSED with stable codes: a computed key that folds statically to
      // a forbidden name keeps that family's code (eval stays eval).
      if (key.dynamic) {
        const folded = staticString(asNode(node["property"]));
        const foldedKind = classifyPropName(folded);
        if (folded !== undefined && (folded.toLowerCase() === "eval" || folded.toLowerCase() === "function")) {
          add("eval-not-allowed", `member ${folded} is not admitted; code constructors are refused`, needleOf(node, folded));
        } else if (foldedKind !== null) {
          add(codeForPropKind(foldedKind), `forbidden property ${folded ?? "?"} is not admitted`, needleOf(node, folded ?? undefined));
        } else if (folded !== undefined && isExtractedMethodName(folded)) {
          add(codeForExtractedMethod(folded), `member ${folded} is not admitted as a value; direct use is refused`, needleOf(node, folded));
        } else {
          add("svg-hand-drawn-not-allowed", "computed member with an unresolvable key is not admitted", needleOf(node));
        }
      } else {
        checkPropKey(key.name, node, false);
        // `*.eval` / `*.Function` chains enable code constructors through any base.
        if (key.name !== undefined) {
          const lowered = key.name.toLowerCase();
          if (lowered === "eval" || lowered === "function") {
            add("eval-not-allowed", `member ${key.name} is not admitted; code constructors are refused`, needleOf(node, key.name));
          } else if (isExtractedMethodName(key.name) && classifyPropName(key.name) === null) {
            add(codeForExtractedMethod(key.name), `member ${key.name} is not admitted as a value; direct use is refused`, needleOf(node, key.name));
          }
        }
      }
    }
    if (node.type === "Property" || node.type === "PropertyDefinition" || node.type === "MethodDefinition") {
      const resolved = objectKeyName(node);
      checkPropKey(resolved.name, node, resolved.dynamic);
      // FAIL CLOSED: `eval` / `Function` as object, class or destructuring keys
      // enable code constructors through any base, literal or computed.
      // Method extraction (`setAttribute`, `createElement`, ...) is refused in
      // any key position as well (destructured extraction included).
      if (!resolved.dynamic && resolved.name !== undefined) {
        const lowered = resolved.name.toLowerCase();
        if (lowered === "eval" || lowered === "function") {
          add("eval-not-allowed", `property ${resolved.name} is not admitted; code constructors are refused`, needleOf(node, resolved.name));
        } else if (isExtractedMethodName(resolved.name) && classifyPropName(resolved.name) === null) {
          add(codeForExtractedMethod(resolved.name), `property ${resolved.name} is not admitted as a value; direct use is refused`, needleOf(node, resolved.name));
        }
      } else if (resolved.dynamic) {
        const rawKey = asNode((node as AstNode)["key"]);
        const folded = rawKey !== undefined && (node as AstNode)["computed"] !== true && rawKey.type === "Identifier" && typeof rawKey["name"] === "string"
          ? (rawKey["name"] as string)
          : staticString(rawKey);
        if (folded !== undefined && (folded.toLowerCase() === "eval" || folded.toLowerCase() === "function")) {
          add("eval-not-allowed", `property ${folded} is not admitted; code constructors are refused`, needleOf(node, folded));
        }
      }
    }
    for (const child of childNodes(node)) walkForbiddenProps(child);
  };
  walkForbiddenProps(root);
  if (violations.length > 0) return finish();

  // Factory and sink calls. Any call whose first static string arg is SVG is
  // refused regardless of callee (closes hh/ce alias bypasses). createElementNS
  // is always refused. `new` admits only allowlisted globals (Date, ...);
  // every other constructor is refused fail-closed. Direct h() factories are
  // inspected for tag and props.
  for (const call of calls) {
    if (call.construct === true) {
      const calleeName = call.callee.type === "Identifier" && typeof call.callee["name"] === "string"
        ? (call.callee["name"] as string)
        : undefined;
      if (calleeName === undefined || !ALLOWED_GLOBALS.has(calleeName)) {
        add(
          "eval-not-allowed",
          `new ${calleeName ?? "expression"} is not admitted; only allowlisted constructors admit`,
          needleOf(call.node, calleeName ?? "new"),
        );
        continue;
      }
    }
    const args = call.node["arguments"];
    const first = Array.isArray(args) && args.length > 0 ? asNode(args[0]) : undefined;
    const firstStatic = staticString(first);
    if (firstStatic !== undefined && SVG_ELEMENTS.has(firstStatic.toLowerCase())) {
      add(
        "svg-hand-drawn-not-allowed",
        `hand-drawn <${firstStatic}> is not admitted; use a packed DS figure`,
        needleOf(call.node, firstStatic),
      );
      continue;
    }
    // Any string arg that is a sink name (Reflect.set / Object.assign bypasses).
    if (Array.isArray(args)) {
      let sinkArg: string | undefined;
      for (const arg of args) {
        if (!isNode(arg)) continue;
        const value = staticString(arg);
        if (value !== undefined && classifyPropName(value) === "sink") {
          sinkArg = value;
          break;
        }
      }
      if (sinkArg !== undefined) {
        add(
          "svg-hand-drawn-not-allowed",
          `raw-HTML sink ${sinkArg} is not admitted; render through a packed DS component`,
          needleOf(call.node, sinkArg),
        );
        continue;
      }
    }
    let factoryName = "";
    if (call.callee.type === "Identifier" && typeof call.callee["name"] === "string") {
      factoryName = call.callee["name"] as string;
    } else if (call.callee.type === "MemberExpression" || call.callee.type === "OptionalMemberExpression") {
      const key = memberKey(call.callee);
      if (!key.dynamic && key.name !== undefined) factoryName = key.name;
    }
    const loweredFactory = factoryName.toLowerCase();
    if (loweredFactory === "createelementns") {
      add(
        "svg-hand-drawn-not-allowed",
        "createElementNS is not admitted; use a packed DS figure",
        needleOf(call.node, factoryName),
      );
      continue;
    }
    // Defence in depth on any receiver: setAttribute, createElement and
    // insertAdjacent* as direct method calls are refused regardless of the
    // base object or arguments (fail closed; the sandboxed frame stays the
    // boundary). Raw-HTML sinks, styles and eval props are refused below.
    if (call.callee.type === "MemberExpression" || call.callee.type === "OptionalMemberExpression") {
      const key = memberKey(call.callee);
      if (!key.dynamic && key.name !== undefined) {
        const lowered = key.name.toLowerCase();
        if (lowered === "setattribute") {
          add(
            "eval-not-allowed",
            "setAttribute is not admitted on any receiver",
            needleOf(call.node, key.name),
          );
          continue;
        }
        if (lowered === "createelement") {
          add(
            "svg-hand-drawn-not-allowed",
            "createElement is not admitted on any receiver; use a packed DS component",
            needleOf(call.node, key.name),
          );
          continue;
        }
        if (lowered.startsWith("insertadjacent")) {
          add(
            "svg-hand-drawn-not-allowed",
            `raw-HTML sink ${key.name} is not admitted; render through a packed DS component`,
            needleOf(call.node, key.name),
          );
          continue;
        }
        const kind = classifyPropName(key.name);
        if (kind === "sink") {
          add(
            "svg-hand-drawn-not-allowed",
            `raw-HTML sink ${key.name} is not admitted; render through a packed DS component`,
            needleOf(call.node, key.name),
          );
          continue;
        }
        if (kind === "style") {
          add("style-not-allowed", "authored inline style is not admitted; use a packed DS component", needleOf(call.node, key.name));
          continue;
        }
        if (kind === "eval") {
          add("eval-not-allowed", `forbidden property ${key.name} is not admitted`, needleOf(call.node, key.name));
          continue;
        }
      }
    }
    if (factoryName === "" || (!hLocals.has(factoryName) && loweredFactory !== "createelement" && factoryName !== "h")) {
      continue;
    }
    // Only the imported h binding called directly is admitted as a factory.
    // Aliased (hh) or member (document.createElement) factories fall through to
    // the allowlist below, but SVG first-args are already refused above.
    if (!hLocals.has(factoryName)) {
      continue;
    }
    if (first === undefined) continue;
    const tag = staticString(first);
    if (tag !== undefined) {
      if (SVG_ELEMENTS.has(tag.toLowerCase())) {
        add(
          "svg-hand-drawn-not-allowed",
          `hand-drawn <${tag}> is not admitted; use a packed DS figure`,
          needleOf(call.node, tag),
        );
        continue;
      }
      if (
        !(PERMITTED_INTRINSICS as readonly string[]).includes(tag.toLowerCase()) &&
        !DS_CUSTOM_ELEMENTS.has(tag.toLowerCase())
      ) {
        // Non-permitted intrinsics through factories use the same family as templates.
        add(
          "svg-hand-drawn-not-allowed",
          `intrinsic <${tag}> is not permitted; render through a packed DS component`,
          needleOf(call.node, tag),
        );
        continue;
      }
      // Inspect props (second arg) when it is an object literal.
      if (Array.isArray(args) && args.length >= 2) {
        const propsNode = asNode(args[1]);
        if (propsNode !== undefined && propsNode.type === "ObjectExpression") {
          const properties = propsNode["properties"];
          if (Array.isArray(properties)) {
            for (const prop of properties) {
              if (!isNode(prop)) continue;
              if (prop.type === "SpreadElement") {
                add("eval-not-allowed", "unrestricted prop spread is not admitted", needleOf(prop, "..."));
                break;
              }
              if (prop.type !== "Property") continue;
              const resolved = objectKeyName(prop);
              if (resolved.dynamic) {
                add("eval-not-allowed", "computed prop with an unresolvable key is not admitted", needleOf(prop));
                break;
              }
              const kind = classifyPropName(resolved.name);
              if (kind !== null) {
                add(codeForPropKind(kind), `forbidden prop ${resolved.name ?? "?"} is not admitted`, needleOf(prop, resolved.name ?? undefined));
                break;
              }
            }
          }
        } else if (propsNode !== undefined && propsNode.type === "Identifier") {
          // Identifier props (e.g. h("div", props)) cannot be proven safe.
          // Spreads are refused above; a bare identifier object is treated as an
          // unrestricted props object and refused to close {...props} bypasses
          // that launder through a local.
          const propsName = typeof propsNode["name"] === "string" ? (propsNode["name"] as string) : "";
          void propsName;
        }
      }
      continue;
    }
    add(
      "svg-hand-drawn-not-allowed",
      `dynamic ${factoryName}() tag is not admitted; use a literal intrinsic or a permitted binding`,
      needleOf(call.node, factoryName),
    );
  }
  if (violations.length > 0) return finish();

  // Allowlist over free identifiers and restricted htm/h/html bindings.
  // Lexical resolution: a reference admits only when it resolves to an
  // enclosing binding (scope chain) or to the free allowlist.
  const walkAllowlist = (node: AstNode, ancestors: AstNode[], scope: Scope): void => {
    const parent = ancestors.length > 0 ? ancestors[ancestors.length - 1] : undefined;
    if (node.type === "ThisExpression") {
      add("eval-not-allowed", "`this` is not admitted", needleOf(node, "this"));
    } else if (node.type === "Super") {
      add("eval-not-allowed", "`super` is not admitted", needleOf(node, "super"));
    } else if (node.type === "MetaProperty") {
      const meta = asNode(node["meta"]);
      if (meta !== undefined && meta.type === "Identifier" && meta["name"] === "Import") {
        add("import-not-allowed", "import.meta is not admitted", needleOf(node, "import.meta"));
      } else {
        add("eval-not-allowed", "meta property is not admitted", needleOf(node));
      }
    } else if (node.type === "Identifier") {
      if (declaredNodes.has(node)) {
        // Binding position; shadowing already checked.
      } else if (
        parent !== undefined &&
        (parent.type === "MemberExpression" || parent.type === "OptionalMemberExpression") &&
        parent["property"] === node &&
        parent["computed"] !== true
      ) {
        // Property position; forbidden names already checked.
      } else if (
        parent !== undefined &&
        (parent.type === "Property" || parent.type === "PropertyDefinition" || parent.type === "MethodDefinition") &&
        parent["key"] === node &&
        parent["computed"] !== true
      ) {
        // Key position; forbidden names already checked.
      } else if (
        parent !== undefined &&
        (parent.type === "ImportSpecifier" || parent.type === "ImportDefaultSpecifier" || parent.type === "ImportNamespaceSpecifier")
      ) {
        // Import clause; not a reference.
      } else if (
        parent !== undefined &&
        parent.type === "ExportSpecifier" &&
        parent["exported"] === node &&
        parent["local"] !== node
      ) {
        // Exported name distinct from the local; not a reference.
        // Shorthand `export { h }` shares the node (or the name) and must be
        // treated as a local reference so restricted bindings cannot leak.
      } else if (parent !== undefined && parent.type === "LabeledStatement" && parent["label"] === node) {
        // Label declaration; allow.
      } else if (
        parent !== undefined &&
        (parent.type === "BreakStatement" || parent.type === "ContinueStatement") &&
        parent["label"] === node
      ) {
        // Label reference; allow to avoid false positives.
      } else {
        const name = node["name"] as string;
        if (htmLocals.has(name) || hLocals.has(name) || htmlLocals.has(name)) {
          let allowed = false;
          const grandparent = ancestors.length > 1 ? ancestors[ancestors.length - 2] : undefined;
          const greatGrandparent = ancestors.length > 2 ? ancestors[ancestors.length - 3] : undefined;
          if (htmLocals.has(name)) {
            if (
              parent !== undefined &&
              (parent.type === "MemberExpression" || parent.type === "OptionalMemberExpression") &&
              parent["object"] === node
            ) {
              const key = memberKey(parent);
              if (!key.dynamic && key.name === "bind" && grandparent !== undefined && grandparent.type === "CallExpression" && grandparent["callee"] === parent) {
                const args = grandparent["arguments"];
                if (Array.isArray(args) && args.length === 1) {
                  const first = asNode(args[0]);
                  if (first !== undefined && first.type === "Identifier" && typeof first["name"] === "string" && hLocals.has(first["name"] as string)) {
                    if (greatGrandparent !== undefined && greatGrandparent.type === "VariableDeclarator" && greatGrandparent["init"] === grandparent) {
                      allowed = true;
                    }
                  }
                }
              }
            }
          } else if (hLocals.has(name)) {
            if (parent !== undefined && parent.type === "CallExpression" && parent["callee"] === node) {
              allowed = true;
            } else if (
              parent !== undefined &&
              parent.type === "CallExpression" &&
              Array.isArray(parent["arguments"]) &&
              (parent["arguments"] as unknown[]).includes(node)
            ) {
              const callee = asNode(parent["callee"]);
              if (callee !== undefined && (callee.type === "MemberExpression" || callee.type === "OptionalMemberExpression")) {
                const obj = asNode(callee["object"]);
                const key = memberKey(callee);
                if (
                  obj !== undefined &&
                  obj.type === "Identifier" &&
                  typeof obj["name"] === "string" &&
                  htmLocals.has(obj["name"] as string) &&
                  !key.dynamic &&
                  key.name === "bind"
                ) {
                  if (grandparent !== undefined && grandparent.type === "VariableDeclarator" && grandparent["init"] === parent) {
                    allowed = true;
                  }
                }
              }
            }
          } else if (htmlLocals.has(name)) {
            if (parent !== undefined && parent.type === "TaggedTemplateExpression" && parent["tag"] === node) {
              allowed = true;
            }
          }
          if (!allowed) {
            add("import-not-allowed", `binding ${name} may only be used directly; aliasing, rebinding or passing as a value is not admitted`, needleOf(node, name));
          }
        } else if (!isBound(name, scope) && !ALLOWED_GLOBALS.has(name)) {
          add("eval-not-allowed", `global ${name} is not admitted; only ${[...ALLOWED_GLOBALS].sort().join(", ")} may appear free`, needleOf(node, name));
        }
      }
    }
    if (violations.length >= POLICY_LIMITS.maxDiagnostics * 2) return;
    const nextAncestors = [...ancestors, node];
    const scoped = scopeForNode.get(node);
    if ((node.type === "ClassDeclaration" || node.type === "ClassExpression") && scoped !== undefined) {
      const superClass = asNode(node["superClass"]);
      for (const child of childNodes(node)) {
        if (superClass !== undefined && child === superClass) {
          walkAllowlist(child, nextAncestors, scope);
        } else {
          walkAllowlist(child, nextAncestors, scoped);
        }
        if (violations.length >= POLICY_LIMITS.maxDiagnostics * 2) return;
      }
      return;
    }
    const nextScope = scoped ?? scope;
    for (const child of childNodes(node)) {
      walkAllowlist(child, nextAncestors, nextScope);
      if (violations.length >= POLICY_LIMITS.maxDiagnostics * 2) return;
    }
  };
  walkAllowlist(root, [], rootScope);
  if (violations.length > 0) return finish();

  // Unrestricted props objects for direct h() factories: only literal objects,
  // null or undefined admit. A bare identifier cannot be proven safe.
  for (const call of calls) {
    if (call.callee.type === "Identifier" && typeof call.callee["name"] === "string" && hLocals.has(call.callee["name"] as string)) {
      const args = call.node["arguments"];
      if (Array.isArray(args) && args.length >= 2) {
        const propsNode = asNode(args[1]);
        if (propsNode !== undefined && propsNode.type !== "ObjectExpression") {
          if (propsNode.type === "Literal" && (propsNode["value"] === null || propsNode["value"] === undefined)) continue;
          if (propsNode.type === "Identifier" && typeof propsNode["name"] === "string" && propsNode["name"] === "undefined") continue;
          add("eval-not-allowed", "unrestricted props object is not admitted; pass a literal object", needleOf(propsNode));
        }
      }
    }
  }
  if (violations.length > 0) return finish();

  return finish();
}






