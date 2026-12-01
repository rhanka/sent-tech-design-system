// Preact htm admission for L1a: parse and validate source against the real
// module AST (acorn, pinned), emit admitted ESM bytes and imports, return
// diagnostics. Zero transformations: the emitted code is the admitted source
// bytes. Applies the shared rules for the active manifest: static bare
// imports and named pack exports only; no relative, absolute, URL, dynamic
// or undeclared imports; no authored styles; no hand-drawn SVG markup, SVG
// factories (h/createElement/createElementNS with any SVG element name) and
// no raw-HTML sinks (all bound markup under svg-hand-drawn-not-allowed);
// no eval or code constructors, including aliases and member access;
// no JSX/TSX or non-erasable TypeScript (rejected by the parse itself);
// PERMITTED_INTRINSICS enforced inside every htm template; versioned policy
// limits. Diagnostics are capped at maxDiagnostics.

import { Parser } from "acorn";
import { manifestExports } from "./manifest.js";
import { PERMITTED_INTRINSICS, POLICY_LIMITS } from "./policy.js";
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

/** Resolve a MemberExpression key: numeric indices are safe, other dynamic keys are not. */
function memberKey(node: AstNode): MemberKey {
  const property = asNode(node["property"]);
  if (node["computed"] === true) {
    if (property !== undefined && property.type === "Literal" && typeof property["value"] === "number") {
      return { name: undefined, dynamic: false };
    }
    const value = staticString(property);
    if (value !== undefined) return { name: value, dynamic: false };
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

interface PendingCall {
  callee: AstNode;
  construct: boolean;
  node: AstNode;
}

interface Binding {
  name: string;
  init: AstNode | undefined;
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
const ATTR_SINK_PATTERN = /[<'"\s](dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML)\s*=/;
const V_HTML_PATTERN = /[<'"\s]v-html(?=[\s=/>])/;
const STYLE_TAG_PATTERN = /<style[\s>/]/i;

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
  const templates: Array<{ quasis: AstNode[]; expressions: AstNode[]; node: AstNode }> = [];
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
        if (node["source"] !== undefined && node["source"] !== null) reExports.push(node);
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
        if (tag !== undefined && tag.type === "Identifier" && tag["name"] === "html") {
          const quasi = asNode(node["quasi"]);
          if (quasi !== undefined && quasi.type === "TemplateLiteral") {
            const quasis = Array.isArray(quasi["quasis"]) ? (quasi["quasis"] as unknown[]).filter(isNode) : [];
            const expressions = Array.isArray(quasi["expressions"])
              ? (quasi["expressions"] as unknown[]).filter(isNode)
              : [];
            templates.push({ quasis, expressions, node });
          }
        }
        break;
      }
      case "VariableDeclarator": {
        const id = asNode(node["id"]);
        const init = asNode(node["init"]);
        if (id !== undefined && id.type === "Identifier" && typeof id["name"] === "string") {
          bindings.push({ name: id["name"] as string, init });
        } else if (id !== undefined && id.type === "ObjectPattern") {
          const rootName = rootIdentifier(init);
          if (rootName === "globalThis" || rootName === "window" || rootName === "self" || rootName === "global") {
            const properties = id["properties"];
            if (Array.isArray(properties)) {
              for (const property of properties) {
                if (!isNode(property) || property.type !== "Property") continue;
                const key = property["computed"] === true
                  ? staticString(asNode(property["key"]))
                  : asNode(property["key"])?.type === "Identifier" &&
                      typeof asNode(property["key"])?.["name"] === "string"
                    ? (asNode(property["key"])?.["name"] as string)
                    : undefined;
                const value = asNode(property["value"]);
                if (
                  value !== undefined && value.type === "Identifier" && typeof value["name"] === "string" &&
                  key !== undefined && (key.toLowerCase() === "eval" || key.toLowerCase() === "function")
                ) {
                  bindings.push({ name: value["name"] as string, init });
                }
              }
            }
          }
        }
        break;
      }
      case "AssignmentExpression": {
        const left = asNode(node["left"]);
        const right = asNode(node["right"]);
        if (left !== undefined && left.type === "Identifier" && typeof left["name"] === "string") {
          bindings.push({ name: left["name"] as string, init: right });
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
  const htmAliases = new Set<string>();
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
      if (named.imported === "h") htmAliases.add(named.local);
    }
    if (namedRefused) continue;
    emitted.push(entry.specifier);
    if (entry.defaultLocal !== undefined) boundNames.add(entry.defaultLocal);
    for (const named of entry.named) boundNames.add(named.local);
  }
  if (violations.length > 0) return finish();

  if (templates.length > POLICY_LIMITS.maxHtmlTemplates) {
    add(
      "limit-exceeded",
      `source has ${templates.length} htm templates, limit is ${POLICY_LIMITS.maxHtmlTemplates}`,
    );
    return finish();
  }

  for (const template of templates) {
    const text = templateText(template.quasis);
    const styleMatch = STYLE_TAG_PATTERN.exec(text);
    if (styleMatch !== null) {
      add("style-not-allowed", "authored <style> blocks are not admitted", styleMatch[0]);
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
    let tagRefused = false;
    TAG_PATTERN.lastIndex = 0;
    let tagMatch: RegExpExecArray | null;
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
      if (!(PERMITTED_INTRINSICS as readonly string[]).includes(name)) {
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
    for (let index = 0; index < template.expressions.length; index += 1) {
      const previous = template.quasis[index];
      const ending = previous !== undefined ? quasiText(previous) : "";
      const expression = template.expressions[index] as AstNode;
      if (ending.endsWith("<")) {
        const rootName = rootIdentifier(expression);
        if (rootName === undefined || !boundNames.has(rootName)) {
          add(
            "import-not-allowed",
            `dynamic tag ${rootName ?? "?"} does not resolve to a permitted binding`,
            needleOf(expression, "<${"),
          );
        }
      } else if (ending.endsWith("</")) {
        add("import-not-allowed", "dynamic closing tag is not admitted", needleOf(expression, "</${"));
      }
    }
    let spreadHit = false;
    for (let index = 0; index < template.expressions.length; index += 1) {
      const previous = template.quasis[index];
      if (previous === undefined) continue;
      if (/\.\.\.\s*$/.test(quasiText(previous))) {
        const before = templateText(template.quasis.slice(0, index + 1));
        if (before.lastIndexOf("<") > before.lastIndexOf(">")) {
          add("eval-not-allowed", "unrestricted prop spread is not admitted", "...${");
          spreadHit = true;
          break;
        }
      }
    }
    if (spreadHit) continue;
    const everyQuasiBlank = template.quasis.every((quasi) => quasiText(quasi).trim().length === 0);
    if (everyQuasiBlank && template.expressions.length > 0) {
      add("eval-not-allowed", "computed markup sink is not admitted", "${");
    }
  }
  if (violations.length > 0) return finish();

  for (const write of memberWrites) {
    const left = asNode(write["left"]) as AstNode;
    const key = memberKey(left);
    if (key.dynamic) {
      add(
        "svg-hand-drawn-not-allowed",
        "computed member write with an unresolvable key is not admitted",
        needleOf(write),
      );
      continue;
    }
    if (key.name !== undefined && RAW_SINK_NAMES.has(key.name.toLowerCase())) {
      add(
        "svg-hand-drawn-not-allowed",
        `raw-HTML sink ${key.name} is not admitted; render through a packed DS component`,
        needleOf(write, key.name),
      );
    }
  }
  if (violations.length > 0) return finish();

  const evalAliases = new Set<string>();
  const isEvalish = (init: AstNode | undefined): boolean => {
    if (init === undefined) return false;
    if (init.type === "Identifier" && typeof init["name"] === "string") {
      const name = init["name"] as string;
      return name === "eval" || name === "Function" || evalAliases.has(name);
    }
    if (init.type === "MemberExpression" || init.type === "OptionalMemberExpression") {
      const key = memberKey(init);
      if (key.dynamic || key.name === undefined) return false;
      const lowered = key.name.toLowerCase();
      return lowered === "eval" || lowered === "function";
    }
    if (init.type === "ChainExpression") return isEvalish(asNode(init["expression"]));
    return false;
  };
  for (let round = 0; round < bindings.length + 1; round += 1) {
    let grown = false;
    for (const binding of bindings) {
      if (!evalAliases.has(binding.name) && isEvalish(binding.init)) {
        evalAliases.add(binding.name);
        grown = true;
      }
    }
    if (!grown) break;
  }

  const evalCallee = (callee: AstNode): string | undefined => {
    if (callee.type === "Identifier" && typeof callee["name"] === "string") {
      const name = callee["name"] as string;
      if (name === "eval" || name === "Function" || evalAliases.has(name)) return name;
      return undefined;
    }
    if (callee.type === "MemberExpression" || callee.type === "OptionalMemberExpression") {
      const key = memberKey(callee);
      if (!key.dynamic && key.name !== undefined) {
        const lowered = key.name.toLowerCase();
        if (lowered === "eval" || lowered === "function") return key.name;
      }
      return undefined;
    }
    if (callee.type === "ChainExpression") {
      const inner = asNode(callee["expression"]);
      return inner !== undefined ? evalCallee(inner) : undefined;
    }
    return undefined;
  };

  for (const call of calls) {
    const direct = evalCallee(call.callee);
    if (direct !== undefined) {
      add("eval-not-allowed", "eval and code constructors are not admitted", needleOf(call.node, direct));
      continue;
    }
    if (
      (call.callee.type === "MemberExpression" || call.callee.type === "OptionalMemberExpression")
    ) {
      const key = memberKey(call.callee);
      if (!key.dynamic && key.name !== undefined && RAW_SINK_NAMES.has(key.name.toLowerCase())) {
        add(
          "svg-hand-drawn-not-allowed",
          `raw-HTML sink ${key.name} is not admitted; render through a packed DS component`,
          needleOf(call.node, key.name),
        );
        continue;
      }
    }
    let factory = "";
    if (call.callee.type === "Identifier" && typeof call.callee["name"] === "string") {
      factory = call.callee["name"] as string;
    } else if (call.callee.type === "MemberExpression" || call.callee.type === "OptionalMemberExpression") {
      const key = memberKey(call.callee);
      if (!key.dynamic && key.name !== undefined) factory = key.name;
    }
    const loweredFactory = factory.toLowerCase();
    if (loweredFactory === "createelementns") {
      add(
        "svg-hand-drawn-not-allowed",
        "createElementNS is not admitted; use a packed DS figure",
        needleOf(call.node, factory),
      );
      continue;
    }
    if (factory === "h" || htmAliases.has(factory) || loweredFactory === "createelement") {
      const args = call.node["arguments"];
      const first = Array.isArray(args) && args.length > 0 ? asNode(args[0]) : undefined;
      if (first === undefined) continue;
      const tag = staticString(first);
      if (tag !== undefined) {
        if (SVG_ELEMENTS.has(tag.toLowerCase())) {
          add(
            "svg-hand-drawn-not-allowed",
            `hand-drawn <${tag}> is not admitted; use a packed DS figure`,
            needleOf(call.node, tag),
          );
        }
        continue;
      }
      add(
        "svg-hand-drawn-not-allowed",
        `dynamic ${factory}() tag is not admitted; use a literal intrinsic or a permitted binding`,
        needleOf(call.node, factory),
      );
    }
  }

  return finish();
}
