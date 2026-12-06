/**
 * Namespace-aware import security guard for untrusted presentation files (`CE-22`, DESIGN r7 §4.6).
 * Single-pass linear XML 1.0 + Namespaces tokenizer resolving every element and attribute
 * to `(namespaceURI, localName)` against a closed allowlist, with zero backtracking regexes.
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
  "http://www.inkscape.org/namespaces/inkscape", "http://xml.openoffice.org/svg/export",
]);
const BLOCKED_ELEMENTS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video", "applet", "set"]);
const URI_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "src", "action", "poster", "data", "formaction"]);
const SAFE_URI = /^(?:#|data:image\/(?:png|jpe?g|gif|webp|bmp)[;,])/i;
const ENTITIES: Readonly<Record<string, string>> = { quot: '"', apos: "'", lt: "<", gt: ">", amp: "&" };
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);
const MAX_COORDINATE = 1e6;
const W3C_SVG_DOCTYPE =
  /^<!DOCTYPE\s+svg\s+PUBLIC\s+"-\/\/W3C\/\/DTD SVG 1\.[01]\/\/EN"\s+"http:\/\/www\.w3\.org\/Graphics\/SVG\/1\.[01]\/DTD\/svg1[01]\.dtd"\s*>$/i;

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
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff || (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d)) {
    throw new OfficeImportRefusal("import-xml-syntax", `&#${code};`);
  }
  return String.fromCodePoint(code);
}

function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  let out = "";
  let pos = 0;
  while (pos < text.length) {
    const amp = text.indexOf("&", pos);
    if (amp === -1) { out += text.slice(pos); break; }
    out += text.slice(pos, amp);
    const semi = text.indexOf(";", amp + 1);
    if (semi === -1) throw new OfficeImportRefusal("import-xml-syntax", "unterminated entity");
    const ref = text.slice(amp + 1, semi);
    if (ref.startsWith("#x") || ref.startsWith("#X")) {
      const hex = ref.slice(2);
      if (!/^[\da-f]+$/i.test(hex)) throw new OfficeImportRefusal("import-xml-syntax", `&${ref};`);
      out += fromCodePointSafe(Number.parseInt(hex, 16));
    } else if (ref.startsWith("#")) {
      const dec = ref.slice(1);
      if (!/^\d+$/.test(dec)) throw new OfficeImportRefusal("import-xml-syntax", `&${ref};`);
      out += fromCodePointSafe(Number(dec));
    } else {
      const ch = ENTITIES[ref];
      if (ch === undefined) throw new OfficeImportRefusal("import-xml-syntax", `&${ref};`);
      out += ch;
    }
    pos = semi + 1;
  }
  return out;
}

function isXmlWs(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

function isNcNameStart(cp: number): boolean {
  return (
    cp === 0x5f || (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) ||
    (cp >= 0xc0 && cp <= 0xd6) || (cp >= 0xd8 && cp <= 0xf6) || (cp >= 0xf8 && cp <= 0x2ff) ||
    (cp >= 0x370 && cp <= 0x37d) || (cp >= 0x37f && cp <= 0x1fff) || (cp >= 0x200c && cp <= 0x200d) ||
    (cp >= 0x2070 && cp <= 0x218f) || (cp >= 0x2c00 && cp <= 0x2fef) || (cp >= 0x3001 && cp <= 0xd7ff) ||
    (cp >= 0xf900 && cp <= 0xfdcf) || (cp >= 0xfdf0 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0xeffff)
  );
}

function isNcNameChar(cp: number): boolean {
  return (
    isNcNameStart(cp) || cp === 0x2d || cp === 0x2e || (cp >= 0x30 && cp <= 0x39) ||
    cp === 0xb7 || (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x203f && cp <= 0x2040)
  );
}

function readNcNameEnd(source: string, start: number): number {
  const first = source.codePointAt(start);
  if (first === undefined || !isNcNameStart(first)) return -1;
  let pos = start + (first > 0xffff ? 2 : 1);
  while (pos < source.length) {
    const cp = source.codePointAt(pos)!;
    if (!isNcNameChar(cp)) break;
    pos += cp > 0xffff ? 2 : 1;
  }
  return pos;
}

function readQName(source: string, start: number): { readonly qname: string; readonly end: number } {
  const firstEnd = readNcNameEnd(source, start);
  if (firstEnd === -1) throw new OfficeImportRefusal("import-xml-syntax", "invalid XML name");
  if (source[firstEnd] !== ":") return { qname: source.slice(start, firstEnd), end: firstEnd };
  const secondEnd = readNcNameEnd(source, firstEnd + 1);
  if (secondEnd === -1 || source[secondEnd] === ":") throw new OfficeImportRefusal("import-xml-syntax", "invalid QName");
  return { qname: source.slice(start, secondEnd), end: secondEnd };
}

function isHexCode(cp: number): boolean {
  return (cp >= 0x30 && cp <= 0x39) || (cp >= 0x41 && cp <= 0x46) || (cp >= 0x61 && cp <= 0x66);
}

function decodeCss(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; ) {
    const ch = input[i]!;
    if (ch === "/" && input[i + 1] === "*") {
      const end = input.indexOf("*/", i + 2);
      i = end === -1 ? input.length : end + 2;
      continue;
    }
    if (ch === "\\") {
      i += 1;
      if (i >= input.length) break;
      const next = input[i]!;
      if (next === "\n" || next === "\r" || next === "\f") {
        i += next === "\r" && input[i + 1] === "\n" ? 2 : 1;
        continue;
      }
      if (isHexCode(next.charCodeAt(0))) {
        let hex = next;
        for (i += 1; hex.length < 6 && i < input.length && isHexCode(input.charCodeAt(i)); i += 1) hex += input[i]!;
        const ws = input[i];
        if (ws === " " || ws === "\t" || ws === "\n" || ws === "\f") i += 1;
        else if (ws === "\r") i += input[i + 1] === "\n" ? 2 : 1;
        const cp = Number.parseInt(hex, 16);
        out += cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : "\ufffd";
        continue;
      }
      out += next;
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function guardCssUrls(decoded: string): void {
  const matcher = /url\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(decoded)) !== null) {
    let i = match.index + match[0].length;
    while (i < decoded.length && isXmlWs(decoded[i])) i += 1;
    const q = decoded[i];
    let target: string;
    if (q === '"' || q === "'") {
      const close = decoded.indexOf(q, i + 1);
      if (close === -1) throw new OfficeImportRefusal("import-external-reference-forbidden", "unclosed url(");
      target = decoded.slice(i + 1, close).trim();
    } else {
      const close = decoded.indexOf(")", i);
      if (close === -1) throw new OfficeImportRefusal("import-external-reference-forbidden", "unclosed url(");
      target = decoded.slice(i, close).trim();
    }
    if (!target.startsWith("#") || /[\s"'()\\]/.test(target)) {
      throw new OfficeImportRefusal("import-external-reference-forbidden", `url(${target.slice(0, 80)})`);
    }
  }
}

function guardCss(rawCss: string): void {
  const decoded = decodeCss(rawCss);
  if (/@import(?![a-z0-9_-])/i.test(decoded)) throw new OfficeImportRefusal("import-external-reference-forbidden", "@import");
  if (/(?:^|[^a-z0-9_-])(?:expression\s*\(|behavior\s*:)/i.test(decoded)) {
    throw new OfficeImportRefusal("import-xml-executable-attribute", "CSS expression/behavior");
  }
  guardCssUrls(decoded);
}

function resolveName(raw: string, scope: ReadonlyMap<string, string>, isAttr: boolean): { readonly uri: string | undefined; readonly local: string } {
  if (isAttr && (raw === "xmlns" || raw.startsWith("xmlns:"))) return { uri: XMLNS_NS, local: raw === "xmlns" ? "xmlns" : raw.slice(6) };
  const colon = raw.indexOf(":");
  if (colon === -1) return { uri: isAttr ? undefined : scope.get(""), local: raw };
  const prefix = raw.slice(0, colon);
  if (prefix === "xmlns") throw new OfficeImportRefusal("import-xml-namespace-forbidden", raw);
  const uri = scope.get(prefix);
  if (uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", prefix);
  return { uri, local: raw.slice(colon + 1) };
}

function guardElement(node: PresentationNode, scope: ReadonlyMap<string, string>): void {
  if (BLOCKED_ELEMENTS.has(node.localName.toLowerCase()) || /^animate/i.test(node.localName)) {
    throw new OfficeImportRefusal("import-xml-executable-element", node.localName);
  }
  if (!ALLOWED_NAMESPACES.has(node.namespaceURI) || node.namespaceURI === XMLNS_NS) {
    throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${node.qname} in ${node.namespaceURI}`);
  }
  const seenResolved = new Set<string>();
  for (const [name, value] of Object.entries(node.attrs)) {
    const resolved = resolveName(name, scope, true);
    if (resolved.uri === XMLNS_NS) continue;
    const local = resolved.local.toLowerCase();
    if (/^on[a-z]/i.test(local)) throw new OfficeImportRefusal("import-xml-executable-attribute", name);
    if (resolved.uri !== undefined) {
      if (!ALLOWED_NAMESPACES.has(resolved.uri)) throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${name} in ${resolved.uri}`);
      const key = `${resolved.uri}\u0000${resolved.local}`;
      if (seenResolved.has(key)) throw new OfficeImportRefusal("import-xml-syntax", `duplicate attribute ${name}`);
      seenResolved.add(key);
    }
    const plain = value.trim();
    if ((resolved.uri === XML_NS && local === "base") || local === "ping") {
      throw new OfficeImportRefusal("import-external-reference-forbidden", name);
    }
    if (local !== "style" && URI_ATTRIBUTES.has(local) && (!SAFE_URI.test(plain) || /data:image\/svg\+xml/i.test(plain))) {
      throw new OfficeImportRefusal("import-external-reference-forbidden", `${local}="${plain.slice(0, 80)}"`);
    }
    if (local === "style") guardCss(plain);
    else guardCssUrls(decodeCss(plain));
  }
}

function scanDoctype(source: string, start: number): number {
  let quote: string | null = null;
  let inBracket = false;
  let foundBracket = false;
  let end = -1;
  for (let i = start + 9; i < source.length; i += 1) {
    const ch = source[i]!;
    if (quote !== null) { if (ch === quote) quote = null; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "[") { inBracket = true; foundBracket = true; }
    else if (ch === "]" && inBracket) inBracket = false;
    else if (ch === ">" && !inBracket) { end = i + 1; break; }
  }
  if (end === -1) throw new OfficeImportRefusal("import-xml-syntax", "unclosed DOCTYPE");
  const raw = source.slice(start, end);
  if (foundBracket || !W3C_SVG_DOCTYPE.test(raw)) {
    if (/\bENTITY\b/i.test(raw)) throw new OfficeImportRefusal("import-xml-entity-forbidden", "ENTITY");
    const ext = /\b(SYSTEM|PUBLIC)\b/i.exec(raw)?.[1];
    throw new OfficeImportRefusal("import-xml-entity-forbidden", ext ? `DOCTYPE ${ext}` : "DOCTYPE");
  }
  return end;
}

function parseTagAttributes(
  source: string,
  startPos: number,
  qname: string,
): { readonly attrs: Record<string, string>; readonly nextPos: number; readonly selfClosing: boolean } {
  const attrs: Record<string, string> = {};
  let attrCount = 0;
  let pos = startPos;
  const len = source.length;
  while (true) {
    const wsStart = pos;
    while (pos < len && isXmlWs(source[pos])) pos += 1;
    if (pos >= len) throw new OfficeImportRefusal("import-xml-syntax", `unclosed tag <${qname}>`);
    if (source[pos] === ">") return { attrs, nextPos: pos + 1, selfClosing: false };
    if (source[pos] === "/" && source[pos + 1] === ">") return { attrs, nextPos: pos + 2, selfClosing: true };
    if (pos === wsStart) throw new OfficeImportRefusal("import-xml-syntax", `malformed tag <${qname}>`);
    const attr = readQName(source, pos);
    pos = attr.end;
    while (pos < len && isXmlWs(source[pos])) pos += 1;
    if (source[pos] !== "=") throw new OfficeImportRefusal("import-xml-syntax", `missing '=' for ${attr.qname}`);
    pos += 1;
    while (pos < len && isXmlWs(source[pos])) pos += 1;
    const quote = source[pos];
    if (quote !== '"' && quote !== "'") throw new OfficeImportRefusal("import-xml-syntax", `unquoted attribute ${attr.qname}`);
    const valEnd = source.indexOf(quote, pos + 1);
    if (valEnd === -1) throw new OfficeImportRefusal("import-xml-syntax", `unterminated attribute ${attr.qname}`);
    const rawVal = source.slice(pos + 1, valEnd);
    pos = valEnd + 1;
    if (rawVal.includes("<")) throw new OfficeImportRefusal("import-xml-syntax", `unescaped '<' in ${attr.qname}`);
    const value = decodeEntities(rawVal);
    if (value.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", attr.qname);
    if (Object.hasOwn(attrs, attr.qname)) throw new OfficeImportRefusal("import-xml-syntax", `duplicate attribute ${attr.qname}`);
    if (++attrCount > IMPORT_XML_LIMITS.maxAttributes) throw new OfficeImportRefusal("import-xml-too-many-attributes");
    Object.defineProperty(attrs, attr.qname, { value, enumerable: true, configurable: true, writable: true });
  }
}

/** Parse and security-check an untrusted presentation XML string into a namespace-resolved tree. */
export function parsePresentationXml(source: string): PresentationNode {
  if (source.length > IMPORT_XML_LIMITS.maxBytes) throw new OfficeImportRefusal("import-xml-too-large", `${source.length} bytes`);
  if (source.includes("\u0000")) throw new OfficeImportRefusal("import-xml-syntax", "NUL byte");
  let pos = source.startsWith("\uFEFF") ? 1 : 0;
  const bomOffset = pos;
  const len = source.length;
  let elements = 0;
  let rootSeen = false;
  let seenDoctype = false;
  const root: PresentationNode = { qname: "#document", namespaceURI: "#document", localName: "#document", attrs: {}, children: [], text: "" };
  const stack: { node: PresentationNode; scope: ReadonlyMap<string, string> }[] = [{ node: root, scope: new Map([["xml", XML_NS]]) }];

  while (pos < len) {
    if (source[pos] !== "<") {
      const next = source.indexOf("<", pos);
      const end = next === -1 ? len : next;
      const raw = source.slice(pos, end);
      pos = end;
      if (stack.length === 1) {
        if (raw.trim() !== "") throw new OfficeImportRefusal("import-xml-syntax", "text outside root");
        continue;
      }
      const top = stack[stack.length - 1]!;
      top.node.text += decodeEntities(raw);
      if (top.node.text.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", top.node.qname);
      continue;
    }
    if (source.startsWith("<!--", pos)) {
      const end = source.indexOf("-->", pos + 4);
      if (end === -1) throw new OfficeImportRefusal("import-xml-syntax", "unclosed comment");
      pos = end + 3;
      continue;
    }
    if (source.startsWith("<![CDATA[", pos)) {
      if (stack.length === 1) throw new OfficeImportRefusal("import-xml-syntax", "CDATA outside root");
      const end = source.indexOf("]]>", pos + 9);
      if (end === -1) throw new OfficeImportRefusal("import-xml-syntax", "unclosed CDATA");
      const top = stack[stack.length - 1]!;
      top.node.text += source.slice(pos + 9, end);
      if (top.node.text.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", top.node.qname);
      pos = end + 3;
      continue;
    }
    if (source.startsWith("<?", pos)) {
      const end = source.indexOf("?>", pos + 2);
      if (end === -1) throw new OfficeImportRefusal("import-xml-syntax", "unclosed processing instruction");
      const targetEnd = readNcNameEnd(source, pos + 2);
      if (targetEnd === -1 || targetEnd > end || (targetEnd < end && !isXmlWs(source[targetEnd]))) {
        throw new OfficeImportRefusal("import-xml-syntax", "invalid processing instruction");
      }
      const target = source.slice(pos + 2, targetEnd);
      if (target.toLowerCase() === "xml-stylesheet") throw new OfficeImportRefusal("import-external-reference-forbidden", "xml-stylesheet");
      if (target.toLowerCase() === "xml" && (target !== "xml" || rootSeen || pos !== bomOffset)) {
        throw new OfficeImportRefusal("import-xml-syntax", "misplaced XML declaration");
      }
      pos = end + 2;
      continue;
    }
    if (source.startsWith("<!", pos)) {
      if (source.slice(pos, pos + 9).toUpperCase() === "<!DOCTYPE" && isXmlWs(source[pos + 9])) {
        if (rootSeen || seenDoctype) throw new OfficeImportRefusal("import-xml-syntax", "unexpected DOCTYPE");
        seenDoctype = true;
        pos = scanDoctype(source, pos);
        continue;
      }
      if (/^<!(?:ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i.test(source.slice(pos, pos + 12))) {
        throw new OfficeImportRefusal("import-xml-entity-forbidden", "ENTITY");
      }
      throw new OfficeImportRefusal("import-xml-syntax", "unexpected declaration");
    }
    if (source.startsWith("</", pos)) {
      const { qname, end } = readQName(source, pos + 2);
      pos = end;
      while (pos < len && isXmlWs(source[pos])) pos += 1;
      if (source[pos] !== ">") throw new OfficeImportRefusal("import-xml-syntax", `malformed closing tag </${qname}>`);
      pos += 1;
      if (stack.length <= 1 || stack[stack.length - 1]!.node.qname !== qname) {
        throw new OfficeImportRefusal("import-xml-syntax", `mismatched closing tag </${qname}>`);
      }
      stack.pop();
      continue;
    }
    const { qname, end: nameEnd } = readQName(source, pos + 1);
    if (stack.length === 1) {
      if (rootSeen) throw new OfficeImportRefusal("import-xml-syntax", "multiple root elements");
      rootSeen = true;
    }
    const { attrs, nextPos, selfClosing } = parseTagAttributes(source, nameEnd, qname);
    pos = nextPos;
    const top = stack[stack.length - 1]!;
    const scope = new Map(top.scope);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "xmlns") {
        if (v === XML_NS || v === XMLNS_NS) throw new OfficeImportRefusal("import-xml-namespace-forbidden", k);
        scope.set("", v);
      } else if (k.startsWith("xmlns:")) {
        const prefix = k.slice(6);
        if (prefix === "xmlns" || (prefix === "xml" && v !== XML_NS) || (prefix !== "xml" && v === XML_NS) || v === XMLNS_NS || v === "") {
          throw new OfficeImportRefusal("import-xml-namespace-forbidden", k);
        }
        scope.set(prefix, v);
      }
    }
    const resolved = resolveName(qname, scope, false);
    if (resolved.uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", qname);
    const node: PresentationNode = { qname, namespaceURI: resolved.uri, localName: resolved.local, attrs, children: [], text: "" };
    guardElement(node, scope);
    if (++elements > IMPORT_XML_LIMITS.maxElements) throw new OfficeImportRefusal("import-xml-too-many-elements", `${elements}`);
    top.node.children.push(node);
    if (!selfClosing) {
      if (stack.length > IMPORT_XML_LIMITS.maxDepth) throw new OfficeImportRefusal("import-xml-too-deep", `${stack.length}`);
      stack.push({ node, scope });
    }
  }
  if (stack.length !== 1) throw new OfficeImportRefusal("import-xml-syntax", `unclosed element <${stack[stack.length - 1]!.node.qname}>`);
  const document = root.children[0];
  if (document === undefined) throw new OfficeImportRefusal("import-xml-syntax", "no document element");
  for (const node of presentationElements(document)) {
    if (node.namespaceURI === SVG_NS && node.localName.toLowerCase() === "style") guardCss(node.text);
  }
  return document;
}

/** Yield every element of a resolved tree in document order. */
export function* presentationElements(root: PresentationNode): Generator<PresentationNode> {
  yield root;
  for (const child of root.children) yield* presentationElements(child);
}

/** Shared predicate matching SVG `<metadata>` elements parsed as Engram manifests. */
export function isEngramMetadata(attrs: Readonly<Record<string, string>>, text: string): boolean {
  return attrs["id"] === "sentropic-engram" || text.includes('"schema"');
}

function isValidCoord(v: unknown): boolean {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MAX_COORDINATE;
}

function manifestIsUnsafe(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return true;
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const cur = pending.pop();
    if (cur === null || typeof cur !== "object") continue;
    if (Array.isArray(cur)) { pending.push(...cur); continue; }
    for (const [k, v] of Object.entries(cur)) {
      if (PROTOTYPE_KEYS.has(k)) return true;
      if (k === "bbox") {
        if (v === null || typeof v !== "object" || Array.isArray(v)) return true;
        const b = v as Record<string, unknown>;
        if (!isValidCoord(b["x"]) || !isValidCoord(b["y"]) || !isValidCoord(b["width"]) || !isValidCoord(b["height"])) return true;
      }
      pending.push(v);
    }
    const box = cur as Partial<Record<"x" | "y" | "width" | "height", unknown>>;
    if ([box.x, box.y, box.width, box.height].some((e) => e !== undefined && !isValidCoord(e))) return true;
  }
  return false;
}

function guardMetadata(node: PresentationNode): void {
  if (node.namespaceURI !== SVG_NS || node.localName !== "metadata" || !isEngramMetadata(node.attrs, node.text)) return;
  const body = node.text.trim();
  if (body === "") return;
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
