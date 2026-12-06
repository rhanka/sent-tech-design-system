/**
 * Security guard for the untrusted files our Office importers read back (`CE-22`, DESIGN r7 §4.6 items 3 and 4). A prefix is
 * a spelling, not an identity: `<x:script xmlns:x="…/svg">` is a script, `xmlns="…/xhtml"` switches the default namespace
 * under our feet, and an attribute in a namespace we never declared still reaches the browser's event handler. So every name
 * is resolved to `(namespaceURI, localName)` and judged on that pair against a closed allowlist; a file we cannot prove is
 * refused whole, never half-read.
 */

/** Element tree of one presentation file, every name resolved. */
export interface PresentationNode {
  /** Qualified name as written, the only handle a diagnostic has. */
  readonly qname: string;
  /** Resolved namespace URI of the element. */
  readonly namespaceURI: string;
  readonly localName: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: PresentationNode[];
  /** Concatenated text of the direct text children, entities decoded. */
  text: string;
}

/** Stable refusal codes of the presentation import gate. */
export type OfficeImportRefusalCode =
  | "import-xml-too-large"
  | "import-xml-too-deep"
  | "import-xml-too-many-elements"
  | "import-xml-too-many-attributes"
  | "import-xml-too-much-text"
  | "import-xml-entity-forbidden"
  | "import-xml-syntax"
  | "xmlns-prefix-undeclared"
  | "import-xml-namespace-forbidden"
  | "import-xml-executable-element"
  | "import-xml-executable-attribute"
  | "import-external-reference-forbidden"
  | "import-duplicate-id"
  | "import-metadata-invalid"
  | "emf-is-export-only"
  | "unsupported-import-format";

/** A file the import gate refuses; the message always carries the code. */
export class OfficeImportRefusal extends Error {
  readonly code: OfficeImportRefusalCode;
  readonly detail: string | undefined;

  constructor(code: OfficeImportRefusalCode, detail?: string) {
    super(detail === undefined ? code : `${code}: ${detail}`);
    this.name = "OfficeImportRefusal";
    this.code = code;
    this.detail = detail;
  }
}

/** Build a refusal, for callers that gate a file before reading it. */
export function refuseImport(code: OfficeImportRefusalCode, detail?: string): OfficeImportRefusal {
  return new OfficeImportRefusal(code, detail);
}

/** The `O(N)` framing caps every untrusted presentation parser shares. */
export const IMPORT_XML_LIMITS = { maxBytes: 10 * 1024 * 1024, maxDepth: 64, maxElements: 25_000, maxAttributes: 64, maxTextBytes: 256 * 1024 } as const;

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";
const XML_NS = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";

/** Closed presentation allowlist: SVG, the reference and XML namespaces, and the metadata LibreOffice/Inkscape write. */
const ALLOWED_NAMESPACES: ReadonlySet<string> = new Set([
  SVG_NS,
  XLINK_NS,
  XML_NS,
  XMLNS_NS,
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  "http://creativecommons.org/ns#",
  "http://purl.org/dc/elements/1.1/",
  "http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd",
  "http://www.inkscape.org/namespaces/inkscape",
]);

/** `localName`s that execute or embed, in any namespace. */
const BLOCKED_ELEMENTS = new Set(["script", "foreignObject", "iframe", "object", "embed", "audio", "video", "applet", "set"]);

/** Attributes whose value is a URL the importer must not follow. */
const URI_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "src", "action", "poster", "data"]);

/** URI schemes a presentation file may reference: fragments and raster data. */
const SAFE_URI = /^(?:#|data:image\/(?:png|jpe?g|gif|webp|bmp)[;,])/i;
/** CSS `url(...)` in a style or attribute value. */
const CSS_URL = /url\(\s*['"]?([^'")]*)/gi;

/** Format of a presentation `source`; `.emf`/`.wmf` are export-only (`CE-22`/`CE-26a`), archives are `CE-24`/`CE-25`. */
export function classifyImportFormat(name: string):
  | { readonly kind: "svg" | "archive" }
  | { readonly kind: "refused"; readonly code: OfficeImportRefusalCode } {
  const [extension] = name.toLowerCase().split(".").slice(-1);
  if (extension === "emf" || extension === "wmf") return { kind: "refused", code: "emf-is-export-only" };
  if (extension === "svg") return { kind: "svg" };
  if (extension === "odg" || extension === "odp" || extension === "pptx" || extension === "zip") return { kind: "archive" };
  return { kind: "refused", code: "unsupported-import-format" };
}

const ENTITIES: Readonly<Record<string, string>> = { quot: '"', apos: "'", lt: "<", gt: ">", amp: "&" };

function decodeEntities(text: string): string {
  return text.replace(/&(quot|apos|lt|gt|amp);/g, (_all, name: string) => ENTITIES[name]!)
    .replace(/&#(\d+);/g, (_all, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_all, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

/** Prolog and doctype gate: an entity declaration or an external DTD is refused. */
function guardProlog(source: string): void {
  if (/<!(?:ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i.test(source)) throw new OfficeImportRefusal("import-xml-entity-forbidden", "ENTITY declaration");
  for (const found of source.matchAll(/<!DOCTYPE\b[^[>]*(?:\[[\s\S]*?\])?[^>]*>/gi)) {
    const external = /\b(?:SYSTEM|PUBLIC)\b/i.exec(found[0])?.[0];
    if (external) throw new OfficeImportRefusal("import-xml-entity-forbidden", `DOCTYPE ${external}`);
  }
}

/** Resolve one lexical name against a namespace scope, updating it for `xmlns`. */
function resolveName(raw: string, scope: ReadonlyMap<string, string>, isAttribute: boolean):
  { readonly uri: string | undefined; readonly local: string; readonly xmlns: boolean } {
  if (raw === "xmlns" || raw.startsWith("xmlns:")) return { uri: XMLNS_NS, local: raw.slice(raw === "xmlns" ? 0 : 6), xmlns: true };
  const colon = raw.indexOf(":");
  if (colon === -1) return { uri: isAttribute ? undefined : scope.get(""), local: raw, xmlns: false };
  const prefix = raw.slice(0, colon);
  const uri = scope.get(prefix);
  if (uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", prefix);
  return { uri, local: raw.slice(colon + 1), xmlns: false };
}

/** Refuse a value that would make a reader fetch, execute or nest active content. */
function guardUriValue(name: string, value: string): void {
  const plain = value.trim();
  const active = !SAFE_URI.test(plain) || /data:image\/svg\+xml/i.test(plain);
  if (name !== "style" && URI_ATTRIBUTES.has(name) && active) {
    throw new OfficeImportRefusal("import-external-reference-forbidden", `${name}="${plain.slice(0, 80)}"`);
  }
  for (const found of plain.matchAll(CSS_URL)) {
    const target = found[1]!.trim();
    if (!target.startsWith("#")) throw new OfficeImportRefusal("import-external-reference-forbidden", `url(${target.slice(0, 80)})`);
  }
}

/** Judge one element once its names are resolved, then guard its attributes. */
function guardElement(node: PresentationNode, scope: ReadonlyMap<string, string>): void {
  if (BLOCKED_ELEMENTS.has(node.localName) || /^animate/i.test(node.localName)) throw new OfficeImportRefusal("import-xml-executable-element", node.localName);
  if (node.namespaceURI !== XMLNS_NS && !ALLOWED_NAMESPACES.has(node.namespaceURI)) throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${node.qname} in ${node.namespaceURI}`);
  for (const [name, value] of Object.entries(node.attrs)) {
    // The local name is what the browser matches a handler on, whatever prefix
    // carries it: `ns1:onclick` is an `onclick`.
    const local = resolveName(name, scope, true).local;
    if (/^on[a-z]/i.test(local)) throw new OfficeImportRefusal("import-xml-executable-attribute", name);
    guardUriValue(local, value);
  }
}

/**
 * Scan one untrusted document into a resolved tree. Comments, PIs and CDATA are lifted out first so markup a construct
 * escapes never reaches the tag scanner; the prolog is gated before scanning, so a refusal never depends on scan progress.
 */
export function parsePresentationXml(source: string): PresentationNode {
  if (source.length > IMPORT_XML_LIMITS.maxBytes) throw new OfficeImportRefusal("import-xml-too-large", `${source.length} bytes`);
  guardProlog(source);
  const cdata: string[] = [];
  const cleaned = source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_all, body: string) => {
      cdata.push(body);
      return `\u0000${cdata.length - 1}\u0000`;
    })
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE\b[^[>]*(?:\[[\s\S]*?\])?[^>]*>/gi, "");
  const restore = (text: string): string =>
    decodeEntities(text.replace(/\u0000(\d+)\u0000/g, (_all, index: string) => cdata[Number(index)] ?? ""));

  const attributes = (body: string): Record<string, string> => {
    const attrs: Record<string, string> = {};
    for (const found of body.matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[found[1]!] = decodeEntities(found[2] ?? found[3] ?? "");
    }
    const count = Object.keys(attrs).length;
    if (count > IMPORT_XML_LIMITS.maxAttributes) throw new OfficeImportRefusal("import-xml-too-many-attributes", `${count} attributes`);
    return attrs;
  };

  let elements = 0;
  const root: PresentationNode = { qname: "#document", namespaceURI: "#document", localName: "#document", attrs: {}, children: [], text: "" };
  const stack: { node: PresentationNode; scope: ReadonlyMap<string, string> }[] = [
    { node: root, scope: new Map([["xml", XML_NS]]) },
  ];
  const token = /<(\/?)([A-Za-z_:][-A-Za-z0-9_:.]*)([^>]*?)(\/?)>/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = token.exec(cleaned)) !== null) {
    const top = stack[stack.length - 1]!;
    const between = restore(cleaned.slice(cursor, match.index));
    if (between !== "") top.node.text += between;
    if (top.node.text.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", top.node.qname);
    cursor = match.index + match[0].length;
    const qname = match[2]!;
    if (match[1] === "/") {
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index]!.node.qname === qname) {
          stack.length = index;
          break;
        }
      }
      continue;
    }
    const raw = attributes(match[3]!);
    const scope = new Map(top.scope);
    for (const [name, value] of Object.entries(raw)) {
      if (name === "xmlns") scope.set("", value);
      else if (name.startsWith("xmlns:")) scope.set(name.slice(6), value);
    }
    const resolved = resolveName(qname, scope, false);
    if (resolved.uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", `default namespace of ${qname}`);
    const node: PresentationNode = { qname, namespaceURI: resolved.uri, localName: resolved.local, attrs: raw, children: [], text: "" };
    guardElement(node, scope);
    elements += 1;
    if (elements > IMPORT_XML_LIMITS.maxElements) throw new OfficeImportRefusal("import-xml-too-many-elements", `${elements} elements`);
    top.node.children.push(node);
    if (match[4] !== "/") {
      if (stack.length > IMPORT_XML_LIMITS.maxDepth) throw new OfficeImportRefusal("import-xml-too-deep", `${stack.length} levels`);
      stack.push({ node, scope });
    }
  }
  const tail = restore(cleaned.slice(cursor));
  if (tail !== "") stack[stack.length - 1]!.node.text += tail;
  const document = root.children[0];
  if (document === undefined) throw new OfficeImportRefusal("import-xml-syntax", "no document element");
  return document;
}

/** Every element of a resolved tree, in document order. */
export function* presentationElements(root: PresentationNode): Generator<PresentationNode> {
  yield root;
  for (const child of root.children) yield* presentationElements(child);
}

/** Keys that would reach the prototype chain of whoever merges the manifest we just parsed. */
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** Largest coordinate a manifest may claim, in scene units. */
const MAX_COORDINATE = 1e6;

/** `true` when a parsed manifest holds a prototype key or a box that is not a finite in-range rectangle. */
function manifestIsUnsafe(value: unknown): boolean {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === null || typeof current !== "object") continue;
    if (Array.isArray(current)) {
      pending.push(...current);
      continue;
    }
    for (const [key, child] of Object.entries(current)) {
      if (PROTOTYPE_KEYS.has(key)) return true;
      pending.push(child);
    }
    const box = current as Partial<Record<"x" | "y" | "width" | "height", unknown>>;
    const edges = [box.x, box.y, box.width, box.height];
    if (edges.some((edge) => typeof edge === "number" && !(Number.isFinite(edge) && Math.abs(edge) <= MAX_COORDINATE))) {
      return true;
    }
  }
  return false;
}

/** Refuse a `<metadata>` manifest whose JSON could poison or misplace a reader. */
function guardMetadata(node: PresentationNode): void {
  for (const child of node.children) guardMetadata(child);
  if (node.namespaceURI !== SVG_NS || node.localName !== "metadata") return;
  const body = node.text.trim();
  if (body === "" || !body.startsWith("{")) return;
  const parsed = ((): unknown => {
    try {
      return JSON.parse(body);
    } catch {
      throw new OfficeImportRefusal("import-metadata-invalid", "metadata is not JSON");
    }
  })();
  if (manifestIsUnsafe(parsed)) throw new OfficeImportRefusal("import-metadata-invalid", "metadata manifest");
}

/**
 * Gate one untrusted file before an importer reads it: framing, prolog, namespaces, active content, external references
 * and identity uniqueness. Returns the resolved tree so the caller never re-parses what was already judged.
 */
export function assertOfficeSvgImportable(source: string): PresentationNode {
  const root = parsePresentationXml(source);
  guardMetadata(root);
  const ids = new Set<string>();
  for (const node of presentationElements(root)) {
    for (const name of ["id", "data-engram-id"]) {
      const value = node.attrs[name];
      if (value === undefined || value === "") continue;
      if (ids.has(value)) throw new OfficeImportRefusal("import-duplicate-id", `${name}="${value}"`);
      ids.add(value);
    }
  }
  if (!ALLOWED_NAMESPACES.has(root.namespaceURI)) throw new OfficeImportRefusal("import-xml-namespace-forbidden", `root ${root.qname} in ${root.namespaceURI}`);
  return root;
}
