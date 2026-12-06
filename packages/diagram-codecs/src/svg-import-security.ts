/**
 * Namespace-aware import security guard for untrusted presentation files (`CE-22`, DESIGN r7 §4.6).
 * Resolves every element and attribute lexically to `(namespaceURI, localName)` against a closed allowlist.
 */

/** Element tree of one presentation file with resolved namespaces. */
export interface PresentationNode {
  readonly qname: string;
  readonly namespaceURI: string;
  readonly localName: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: PresentationNode[];
  text: string;
}

/** Stable refusal codes of the presentation import gate. */
export type OfficeImportRefusalCode =
  | "import-xml-too-large" | "import-xml-too-deep" | "import-xml-too-many-elements"
  | "import-xml-too-many-attributes" | "import-xml-too-much-text" | "import-xml-entity-forbidden"
  | "import-xml-syntax" | "xmlns-prefix-undeclared" | "import-xml-namespace-forbidden"
  | "import-xml-executable-element" | "import-xml-executable-attribute"
  | "import-external-reference-forbidden" | "import-duplicate-id" | "import-metadata-invalid"
  | "emf-is-export-only" | "unsupported-import-format";

/** Error thrown when an untrusted presentation import is deterministically refused. */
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

/** Build an {@link OfficeImportRefusal} for pre-read format gating. */
export function refuseImport(code: OfficeImportRefusalCode, detail?: string): OfficeImportRefusal {
  return new OfficeImportRefusal(code, detail);
}

/** `O(N)` framing caps shared by untrusted presentation XML readers. */
export const IMPORT_XML_LIMITS = {
  maxBytes: 10 * 1024 * 1024, maxDepth: 64, maxElements: 25_000, maxAttributes: 64, maxTextBytes: 256 * 1024,
} as const;

export const SVG_NS = "http://www.w3.org/2000/svg";
const XML_NS = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";
const ALLOWED_NAMESPACES: ReadonlySet<string> = new Set([
  SVG_NS, "http://www.w3.org/1999/xlink", XML_NS, XMLNS_NS,
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#", "http://creativecommons.org/ns#",
  "http://purl.org/dc/elements/1.1/", "http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd",
  "http://www.inkscape.org/namespaces/inkscape",
]);
const BLOCKED_ELEMENTS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video", "applet", "set"]);
const URI_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "src", "action", "poster", "data", "formaction"]);
const SAFE_URI = /^(?:#|data:image\/(?:png|jpe?g|gif|webp|bmp)[;,])/i;
const CSS_URL = /url\(\s*['"]?([^'")]*)/gi;
const ENTITIES: Readonly<Record<string, string>> = { quot: '"', apos: "'", lt: "<", gt: ">", amp: "&" };
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);
const MAX_COORDINATE = 1e6;

/** Classify a presentation filename by extension; `.emf`/`.wmf` are export-only (`CE-22`). */
export function classifyImportFormat(name: string):
  | { readonly kind: "svg" | "archive" }
  | { readonly kind: "refused"; readonly code: OfficeImportRefusalCode } {
  const base = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
  const dot = base.lastIndexOf(".");
  const ext = dot <= 0 ? "" : base.slice(dot + 1).toLowerCase();
  if (ext === "emf" || ext === "wmf") return { kind: "refused", code: "emf-is-export-only" };
  if (ext === "svg") return { kind: "svg" };
  if (ext === "odg" || ext === "odp" || ext === "pptx" || ext === "zip") return { kind: "archive" };
  return { kind: "refused", code: "unsupported-import-format" };
}

function fromCodePointSafe(code: number): string {
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) throw new OfficeImportRefusal("import-xml-syntax", `&#${code};`);
  return String.fromCodePoint(code);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&(quot|apos|lt|gt|amp);/g, (_all, name: string) => ENTITIES[name]!)
    .replace(/&#(\d+);/g, (_all, code: string) => fromCodePointSafe(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_all, code: string) => fromCodePointSafe(Number.parseInt(code, 16)));
}

const W3C_SVG_DOCTYPE =
  /^<!DOCTYPE\s+svg\s+PUBLIC\s+"-\/\/W3C\/\/DTD SVG 1\.[01]\/\/EN"\s+"http:\/\/www\.w3\.org\/Graphics\/SVG\/1\.[01]\/DTD\/svg1[01]\.dtd"\s*>$/i;

function guardProlog(source: string): void {
  if (/<!(?:ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i.test(source)) throw new OfficeImportRefusal("import-xml-entity-forbidden", "ENTITY");
  for (const found of source.matchAll(/<!DOCTYPE\b[^[>]*(?:\[[\s\S]*?\])?[^>]*>/gi)) {
    if (W3C_SVG_DOCTYPE.test(found[0])) continue;
    const ext = /\b(?:SYSTEM|PUBLIC)\b/i.exec(found[0])?.[0];
    if (ext) throw new OfficeImportRefusal("import-xml-entity-forbidden", `DOCTYPE ${ext}`);
  }
}

function resolveName(raw: string, scope: ReadonlyMap<string, string>, isAttr: boolean): { readonly uri: string | undefined; readonly local: string } {
  if (raw === "xmlns" || raw.startsWith("xmlns:")) return { uri: XMLNS_NS, local: raw.slice(raw === "xmlns" ? 0 : 6) };
  const colon = raw.indexOf(":");
  if (colon === -1) return { uri: isAttr ? undefined : scope.get(""), local: raw };
  const prefix = raw.slice(0, colon);
  const uri = scope.get(prefix);
  if (uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", prefix);
  return { uri, local: raw.slice(colon + 1) };
}

function guardCssUrls(text: string): void {
  for (const found of text.matchAll(CSS_URL)) {
    const target = found[1]!.trim();
    if (!target.startsWith("#")) throw new OfficeImportRefusal("import-external-reference-forbidden", `url(${target.slice(0, 80)})`);
  }
}

function guardElement(node: PresentationNode, scope: ReadonlyMap<string, string>): void {
  if (BLOCKED_ELEMENTS.has(node.localName.toLowerCase()) || /^animate/i.test(node.localName)) {
    throw new OfficeImportRefusal("import-xml-executable-element", node.localName);
  }
  if (node.namespaceURI !== XMLNS_NS && !ALLOWED_NAMESPACES.has(node.namespaceURI)) {
    throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${node.qname} in ${node.namespaceURI}`);
  }
  for (const [name, value] of Object.entries(node.attrs)) {
    const local = resolveName(name, scope, true).local.toLowerCase();
    if (/^on[a-z]/i.test(local)) throw new OfficeImportRefusal("import-xml-executable-attribute", name);
    const plain = value.trim();
    if (local !== "style" && URI_ATTRIBUTES.has(local) && (!SAFE_URI.test(plain) || /data:image\/svg\+xml/i.test(plain))) {
      throw new OfficeImportRefusal("import-external-reference-forbidden", `${local}="${plain.slice(0, 80)}"`);
    }
    guardCssUrls(plain);
  }
}

/** Parse and security-check an untrusted presentation XML string into a namespace-resolved tree. */
export function parsePresentationXml(source: string): PresentationNode {
  if (source.length > IMPORT_XML_LIMITS.maxBytes) throw new OfficeImportRefusal("import-xml-too-large", `${source.length} bytes`);
  if (source.includes("\u0000")) throw new OfficeImportRefusal("import-xml-syntax", "NUL byte");
  guardProlog(source);
  const cdata: string[] = [];
  const cleaned = source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_all, body: string) => { cdata.push(body); return `\u0000${cdata.length - 1}\u0000`; })
    .replace(/<\?[\s\S]*?\?>/g, "").replace(/<!DOCTYPE\b[^[>]*(?:\[[\s\S]*?\])?[^>]*>/gi, "");
  const restore = (text: string): string =>
    text.split(/\u0000(\d+)\u0000/).map((part, i) => (i % 2 === 0 ? decodeEntities(part) : (cdata[Number(part)] ?? ""))).join("");
  const attributes = (body: string): Record<string, string> => {
    const attrs: Record<string, string> = {};
    for (const found of body.matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const value = decodeEntities(found[2] ?? found[3] ?? "");
      if (value.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", found[1]!);
      attrs[found[1]!] = value;
    }
    if (Object.keys(attrs).length > IMPORT_XML_LIMITS.maxAttributes) throw new OfficeImportRefusal("import-xml-too-many-attributes");
    return attrs;
  };
  let elements = 0;
  const root: PresentationNode = { qname: "#document", namespaceURI: "#document", localName: "#document", attrs: {}, children: [], text: "" };
  const stack: { node: PresentationNode; scope: ReadonlyMap<string, string> }[] = [{ node: root, scope: new Map([["xml", XML_NS]]) }];
  const token = /<(\/?)([A-Za-z_:][-A-Za-z0-9_:.]*)((?:[^>"']+|"[^"]*"|'[^']*')*?)(\/?)>/g;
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
      for (let i = stack.length - 1; i > 0; i -= 1) if (stack[i]!.node.qname === qname) { stack.length = i; break; }
      continue;
    }
    const raw = attributes(match[3]!);
    const scope = new Map(top.scope);
    for (const [k, v] of Object.entries(raw)) if (k === "xmlns") scope.set("", v); else if (k.startsWith("xmlns:")) scope.set(k.slice(6), v);
    const resolved = resolveName(qname, scope, false);
    if (resolved.uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", qname);
    const node: PresentationNode = { qname, namespaceURI: resolved.uri, localName: resolved.local, attrs: raw, children: [], text: "" };
    guardElement(node, scope);
    if (++elements > IMPORT_XML_LIMITS.maxElements) throw new OfficeImportRefusal("import-xml-too-many-elements", `${elements}`);
    top.node.children.push(node);
    if (match[4] !== "/") {
      if (stack.length > IMPORT_XML_LIMITS.maxDepth) throw new OfficeImportRefusal("import-xml-too-deep", `${stack.length}`);
      stack.push({ node, scope });
    }
  }
  const tail = restore(cleaned.slice(cursor));
  if (tail !== "") stack[stack.length - 1]!.node.text += tail;
  const document = root.children[0];
  if (document === undefined) throw new OfficeImportRefusal("import-xml-syntax", "no document element");
  for (const node of presentationElements(document)) {
    if (node.namespaceURI === SVG_NS && node.localName.toLowerCase() === "style") {
      if (/@import\b/i.test(node.text)) throw new OfficeImportRefusal("import-external-reference-forbidden", "@import");
      guardCssUrls(node.text);
    }
  }
  return document;
}

/** Yield every element of a resolved tree in document order. */
export function* presentationElements(root: PresentationNode): Generator<PresentationNode> {
  yield root;
  for (const child of root.children) yield* presentationElements(child);
}

function manifestIsUnsafe(value: unknown): boolean {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const cur = pending.pop();
    if (cur === null || typeof cur !== "object") continue;
    if (Array.isArray(cur)) { pending.push(...cur); continue; }
    for (const [k, v] of Object.entries(cur)) { if (PROTOTYPE_KEYS.has(k)) return true; pending.push(v); }
    const box = cur as Partial<Record<"x" | "y" | "width" | "height", unknown>>;
    if ([box.x, box.y, box.width, box.height].some((e) => typeof e === "number" && !(Number.isFinite(e) && Math.abs(e) <= MAX_COORDINATE))) return true;
  }
  return false;
}

function guardMetadata(node: PresentationNode): void {
  if (node.namespaceURI !== SVG_NS || node.localName !== "metadata") return;
  const body = node.text.trim();
  if (body === "" || (node.attrs["id"] !== "sentropic-engram" && !body.startsWith("{"))) return;
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { throw new OfficeImportRefusal("import-metadata-invalid", "metadata is not JSON"); }
  if (manifestIsUnsafe(parsed)) throw new OfficeImportRefusal("import-metadata-invalid", "metadata manifest");
}

/** Validate framing, prolog, namespaces, active sinks, metadata, and ID uniqueness; return the resolved tree. */
export function assertOfficeSvgImportable(source: string): PresentationNode {
  const root = parsePresentationXml(source);
  if (!ALLOWED_NAMESPACES.has(root.namespaceURI)) throw new OfficeImportRefusal("import-xml-namespace-forbidden", root.namespaceURI);
  const ids = new Set<string>();
  for (const node of presentationElements(root)) {
    guardMetadata(node);
    for (const name of ["id", "xml:id", "data-engram-id"]) {
      const value = node.attrs[name];
      if (value !== undefined && value !== "") {
        if (ids.has(value)) throw new OfficeImportRefusal("import-duplicate-id", `${name}="${value}"`);
        ids.add(value);
      }
    }
  }
  return root;
}
