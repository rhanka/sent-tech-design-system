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
const XLINK_NS = "http://www.w3.org/1999/xlink";
const ALLOWED_METADATA_NAMESPACES: ReadonlySet<string> = new Set([
  SVG_NS, "http://www.w3.org/1999/02/22-rdf-syntax-ns#", "http://creativecommons.org/ns#",
  "http://purl.org/dc/elements/1.1/", "http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd",
  "http://www.inkscape.org/namespaces/inkscape", "http://xml.openoffice.org/svg/export",
]);
const ALLOWED_DATA_ATTR_NAMESPACES: ReadonlySet<string> = new Set([
  "http://www.inkscape.org/namespaces/inkscape", "http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd",
  "http://xml.openoffice.org/svg/export", "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  "http://purl.org/dc/elements/1.1/",
]);
const ALLOWED_XML_ATTRS: ReadonlySet<string> = new Set(["id", "space", "lang"]);
const BLOCKED_ELEMENTS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video", "applet", "set"]);
const URI_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "src", "action", "poster", "data", "formaction"]);
const CSS_PRESENTATION_ATTRIBUTES: ReadonlySet<string> = new Set([
  "fill", "stroke", "cursor", "filter", "clip-path", "mask", "marker", "marker-start", "marker-mid", "marker-end",
]);
const SAFE_URI = /^(?:#|data:image\/(?:png|jpe?g|gif|webp|bmp)[;,])/i;
const SAFE_CSS_URL_ID = /^#[A-Za-z_][A-Za-z0-9_.:-]*$/;
const ENTITIES: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, string>, { quot: '"', apos: "'", lt: "<", gt: ">", amp: "&" }),
);
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);
const MAX_COORDINATE = 1e6;
const MAX_MANIFEST_ENTRIES = IMPORT_XML_LIMITS.maxElements;
const MAX_MANIFEST_TOTAL_ENTRIES = IMPORT_XML_LIMITS.maxElements * 4;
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
      const ch = Object.hasOwn(ENTITIES, ref) ? ENTITIES[ref] : undefined;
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

/** Decode CSS escape sequences only (CSS Syntax §4.3.7); leaves unconsumed `\` intact so callers can refuse it. */
function decodeCssEscapesOnly(input: string): string {
  if (!input.includes("\\")) return input;
  let out = "";
  for (let i = 0; i < input.length; ) {
    const ch = input[i]!;
    if (ch !== "\\") {
      out += ch;
      i += 1;
      continue;
    }
    if (i + 1 >= input.length) {
      out += "\\";
      i += 1;
      continue;
    }
    const next = input[i + 1]!;
    if (next === "\n" || next === "\r" || next === "\f") {
      out += "\\";
      i += 1;
      continue;
    }
    if (isHexCode(next.charCodeAt(0))) {
      let hex = next;
      let j = i + 2;
      for (; hex.length < 6 && j < input.length && isHexCode(input.charCodeAt(j)); j += 1) hex += input[j]!;
      const ws = input[j];
      if (ws === " " || ws === "\t" || ws === "\n" || ws === "\f") j += 1;
      else if (ws === "\r") j += input[j + 1] === "\n" ? 2 : 1;
      const cp = Number.parseInt(hex, 16);
      out += cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : "\ufffd";
      i = j;
      continue;
    }
    out += next;
    i += 2;
  }
  return out;
}

function lowerLocalName(node: PresentationNode): string {
  return node.localName.toLowerCase();
}

function guardCssUrls(decoded: string): void {
  const lower = decoded.toLowerCase();
  if (lower.includes("image-set")) {
    throw new OfficeImportRefusal("import-external-reference-forbidden", "image-set");
  }
  let pos = 0;
  while (pos < lower.length) {
    const idx = lower.indexOf("url(", pos);
    if (idx === -1) break;
    const close = lower.indexOf(")", idx + 4);
    if (close === -1) {
      throw new OfficeImportRefusal("import-external-reference-forbidden", "unclosed url(");
    }
    let inner = lower.slice(idx + 4, close);
    if (inner.length >= 2 && ((inner.startsWith("'") && inner.endsWith("'")) || (inner.startsWith('"') && inner.endsWith('"')))) {
      inner = inner.slice(1, -1);
    }
    if (!SAFE_CSS_URL_ID.test(inner)) {
      throw new OfficeImportRefusal("import-external-reference-forbidden", `url(${lower.slice(idx + 4, Math.min(close, idx + 84))})`);
    }
    pos = close + 1;
  }
}

function guardCss(rawCss: string): void {
  const decoded = decodeCssEscapesOnly(rawCss);
  const lower = decoded.toLowerCase();
  if (lower.includes("expression") || lower.includes("behavior") || lower.includes("binding")) {
    throw new OfficeImportRefusal("import-xml-executable-attribute", "CSS expression/behavior/binding");
  }
  if (decoded.includes("\\")) {
    throw new OfficeImportRefusal("import-xml-syntax", "undecoded CSS escape");
  }
  if (decoded.includes("/*")) {
    throw new OfficeImportRefusal("import-external-reference-forbidden", "CSS comment");
  }
  if (lower.includes("@")) {
    throw new OfficeImportRefusal("import-external-reference-forbidden", "@");
  }
  if (lower.includes("javascript:")) {
    throw new OfficeImportRefusal("import-external-reference-forbidden", "javascript:");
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

function guardElement(node: PresentationNode, scope: ReadonlyMap<string, string>, inMetadata: boolean): void {
  const localName = lowerLocalName(node);
  if (BLOCKED_ELEMENTS.has(localName) || localName.startsWith("animate")) {
    throw new OfficeImportRefusal("import-xml-executable-element", node.localName);
  }
  if (inMetadata) {
    if (!ALLOWED_METADATA_NAMESPACES.has(node.namespaceURI)) {
      throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${node.qname} in ${node.namespaceURI}`);
    }
  } else if (node.namespaceURI !== SVG_NS) {
    throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${node.qname} in ${node.namespaceURI}`);
  }
  let seenResolved: Set<string> | undefined;
  for (const name in node.attrs) {
    if (!Object.hasOwn(node.attrs, name)) continue;
    const value = node.attrs[name]!;
    const resolved = resolveName(name, scope, true);
    if (resolved.uri === XMLNS_NS) continue;
    const local = resolved.local.toLowerCase();
    if (/^on[a-z]/i.test(local)) throw new OfficeImportRefusal("import-xml-executable-attribute", name);
    const plain = value.trim();
    if (resolved.uri !== undefined) {
      const key = `${resolved.uri}\u0000${resolved.local}`;
      seenResolved ??= new Set();
      if (seenResolved.has(key)) throw new OfficeImportRefusal("import-xml-syntax", `duplicate attribute ${name}`);
      seenResolved.add(key);
      if (resolved.uri === XLINK_NS) {
        if (local !== "href") throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${name} in ${resolved.uri}`);
        if (!SAFE_CSS_URL_ID.test(plain)) {
          throw new OfficeImportRefusal("import-external-reference-forbidden", `${local}="${plain.slice(0, 80)}"`);
        }
      } else if (resolved.uri === XML_NS) {
        if (local === "base") throw new OfficeImportRefusal("import-external-reference-forbidden", name);
        if (!ALLOWED_XML_ATTRS.has(local)) {
          throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${name} in ${resolved.uri}`);
        }
      } else if (!ALLOWED_DATA_ATTR_NAMESPACES.has(resolved.uri)) {
        throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${name} in ${resolved.uri}`);
      }
    }
    if (local === "ping") {
      throw new OfficeImportRefusal("import-external-reference-forbidden", name);
    }
    if (local !== "style" && URI_ATTRIBUTES.has(local) && resolved.uri !== XLINK_NS && (!SAFE_URI.test(plain) || /data:image\/svg\+xml/i.test(plain))) {
      throw new OfficeImportRefusal("import-external-reference-forbidden", `${local}="${plain.slice(0, 80)}"`);
    }
    if (local === "style" || CSS_PRESENTATION_ATTRIBUTES.has(local)) guardCss(plain);
    else guardCssUrls(decodeCssEscapesOnly(plain));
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

function normalizeAttrWhitespace(rawVal: string): string {
  if (!rawVal.includes("\t") && !rawVal.includes("\n") && !rawVal.includes("\r")) return rawVal;
  let out = "";
  for (let i = 0; i < rawVal.length; i += 1) {
    const ch = rawVal[i]!;
    if (ch === "\r") {
      if (rawVal[i + 1] === "\n") i += 1;
      out += " ";
    } else if (ch === "\n" || ch === "\t") {
      out += " ";
    } else {
      out += ch;
    }
  }
  return out;
}

const EMPTY_ATTRS: Record<string, string> = Object.freeze({});

function parseTagAttributes(
  source: string,
  startPos: number,
  qname: string,
): { readonly attrs: Record<string, string>; readonly nextPos: number; readonly selfClosing: boolean; readonly hasXmlns: boolean } {
  let attrs: Record<string, string> | undefined;
  let attrCount = 0;
  let hasXmlns = false;
  let pos = startPos;
  const len = source.length;
  while (true) {
    const wsStart = pos;
    while (pos < len && isXmlWs(source[pos])) pos += 1;
    if (pos >= len) throw new OfficeImportRefusal("import-xml-syntax", `unclosed tag <${qname}>`);
    if (source[pos] === ">") return { attrs: attrs ?? EMPTY_ATTRS, nextPos: pos + 1, selfClosing: false, hasXmlns };
    if (source[pos] === "/" && source[pos + 1] === ">") return { attrs: attrs ?? EMPTY_ATTRS, nextPos: pos + 2, selfClosing: true, hasXmlns };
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
    const value = decodeEntities(normalizeAttrWhitespace(rawVal));
    if (value.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", attr.qname);
    attrs ??= {};
    if (Object.hasOwn(attrs, attr.qname)) throw new OfficeImportRefusal("import-xml-syntax", `duplicate attribute ${attr.qname}`);
    if (++attrCount > IMPORT_XML_LIMITS.maxAttributes) throw new OfficeImportRefusal("import-xml-too-many-attributes");
    if (attr.qname === "xmlns" || attr.qname.startsWith("xmlns:")) hasXmlns = true;
    Object.defineProperty(attrs, attr.qname, { value, enumerable: true, configurable: true, writable: true });
  }
}

function assertValidXmlChars(source: string): void {
  for (let i = 0; i < source.length; ) {
    const code = source.charCodeAt(i);
    if (code >= 0x20 && code < 0xd800) { i += 1; continue; }
    if (code >= 0xe000 && code <= 0xfffd) { i += 1; continue; }
    if (code === 0x09 || code === 0x0a || code === 0x0d) { i += 1; continue; }
    if (code >= 0xd800 && code <= 0xdbff) {
      const low = source.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) { i += 2; continue; }
      throw new OfficeImportRefusal("import-xml-syntax", "lone surrogate");
    }
    throw new OfficeImportRefusal("import-xml-syntax", `invalid XML char U+${code.toString(16).toUpperCase().padStart(4, "0")}`);
  }
}

/** Parse and security-check an untrusted presentation XML string into a namespace-resolved tree. */
export function parsePresentationXml(source: string): PresentationNode {
  if (source.length > IMPORT_XML_LIMITS.maxBytes) throw new OfficeImportRefusal("import-xml-too-large", `${source.length} bytes`);
  assertValidXmlChars(source);
  let pos = source.startsWith("\uFEFF") ? 1 : 0;
  const bomOffset = pos;
  const len = source.length;
  let elements = 0;
  let rootSeen = false;
  let seenDoctype = false;
  const root: PresentationNode = { qname: "#document", namespaceURI: "#document", localName: "#document", attrs: EMPTY_ATTRS, children: [], text: "" };
  const stack: { node: PresentationNode; scope: ReadonlyMap<string, string>; inMetadata: boolean }[] = [
    { node: root, scope: new Map([["xml", XML_NS]]), inMetadata: false },
  ];
  const styleNodes: PresentationNode[] = [];

  while (pos < len) {
    if (source[pos] !== "<") {
      const next = source.indexOf("<", pos);
      const end = next === -1 ? len : next;
      const raw = source.slice(pos, end);
      pos = end;
      if (stack.length === 1) {
        for (let i = 0; i < raw.length; i += 1) {
          if (!isXmlWs(raw[i])) throw new OfficeImportRefusal("import-xml-syntax", "text outside root");
        }
        continue;
      }
      const top = stack[stack.length - 1]!;
      top.node.text += decodeEntities(raw);
      if (top.node.text.length > IMPORT_XML_LIMITS.maxTextBytes) throw new OfficeImportRefusal("import-xml-too-much-text", top.node.qname);
      continue;
    }
    if (source.startsWith("<!--", pos)) {
      if (source.startsWith("<!-->", pos) || source.startsWith("<!--->", pos)) {
        throw new OfficeImportRefusal("import-xml-syntax", "invalid comment");
      }
      const end = source.indexOf("-->", pos + 4);
      if (end === -1) throw new OfficeImportRefusal("import-xml-syntax", "unclosed comment");
      const body = source.slice(pos + 4, end);
      if (body.includes("--") || body.endsWith("-") || body.includes("<") || body.includes(">")) {
        throw new OfficeImportRefusal("import-xml-syntax", "invalid comment");
      }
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
      const piBody = source.slice(targetEnd, end);
      if (
        target !== "xml" ||
        rootSeen ||
        seenDoctype ||
        pos !== bomOffset ||
        targetEnd === end ||
        piBody.includes("<") ||
        piBody.includes(">")
      ) {
        throw new OfficeImportRefusal("import-xml-syntax", `forbidden processing instruction <?${target}?>`);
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
    const { attrs, nextPos, selfClosing, hasXmlns } = parseTagAttributes(source, nameEnd, qname);
    pos = nextPos;
    const top = stack[stack.length - 1]!;
    let scope = top.scope;
    if (hasXmlns) {
      const writable = new Map(scope);
      for (const k in attrs) {
        if (!Object.hasOwn(attrs, k)) continue;
        const v = attrs[k]!;
        if (k === "xmlns") {
          if (stack.length > 1 || v !== SVG_NS) {
            throw new OfficeImportRefusal("import-xml-namespace-forbidden", `${k}="${v}"`);
          }
          writable.set("", v);
        } else if (k.startsWith("xmlns:")) {
          const prefix = k.slice(6);
          if (prefix === "xmlns" || (prefix === "xml" && v !== XML_NS) || (prefix !== "xml" && v === XML_NS) || v === XMLNS_NS || v === "") {
            throw new OfficeImportRefusal("import-xml-namespace-forbidden", k);
          }
          writable.set(prefix, v);
        }
      }
      scope = writable;
    }
    const resolved = resolveName(qname, scope, false);
    if (resolved.uri === undefined) throw new OfficeImportRefusal("xmlns-prefix-undeclared", qname);
    const node: PresentationNode = { qname, namespaceURI: resolved.uri, localName: resolved.local, attrs, children: [], text: "" };
    guardElement(node, scope, top.inMetadata);
    const parentLocal = lowerLocalName(top.node);
    if (parentLocal === "style" || (top.node.namespaceURI === SVG_NS && (parentLocal === "desc" || parentLocal === "title"))) {
      throw new OfficeImportRefusal("import-xml-syntax", `nested element <${qname}> inside <${top.node.localName}>`);
    }
    if (++elements > IMPORT_XML_LIMITS.maxElements) throw new OfficeImportRefusal("import-xml-too-many-elements", `${elements}`);
    top.node.children.push(node);
    if (lowerLocalName(node) === "style") styleNodes.push(node);
    if (stack.length > IMPORT_XML_LIMITS.maxDepth) throw new OfficeImportRefusal("import-xml-too-deep", `${stack.length}`);
    if (!selfClosing) {
      stack.push({ node, scope, inMetadata: top.inMetadata || (node.namespaceURI === SVG_NS && lowerLocalName(node) === "metadata") });
    }
  }
  if (stack.length !== 1) throw new OfficeImportRefusal("import-xml-syntax", `unclosed element <${stack[stack.length - 1]!.node.qname}>`);
  const document = root.children[0];
  if (document === undefined) throw new OfficeImportRefusal("import-xml-syntax", "no document element");
  for (const node of styleNodes) {
    guardCss(node.text);
  }
  return document;
}

/** Yield every element of a resolved tree in document order. */
export function* presentationElements(root: PresentationNode): Generator<PresentationNode> {
  yield root;
  for (const child of root.children) yield* presentationElements(child);
}

function normalizeIdValue(name: string, value: string): string {
  if (name !== "xml:id") return value;
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === " ") start += 1;
  while (end > start && value[end - 1] === " ") end -= 1;
  return value.slice(start, end).replace(/ +/g, " ");
}

/** Shared predicate matching SVG `<metadata>` elements parsed as Engram manifests. */
export function isEngramMetadata(attrs: Readonly<Record<string, string>>, text: string): boolean {
  return (
    attrs["id"] === "sentropic-engram" ||
    normalizeIdValue("xml:id", attrs["xml:id"] ?? "") === "sentropic-engram" ||
    text.includes('"schema"')
  );
}

/** Validated Engram manifest structure shared between security guard and reader. */
export interface ValidatedEngramManifest {
  readonly documentDigest: string | undefined;
  readonly revision: string | number | undefined;
  readonly elements: readonly {
    readonly id: string;
    readonly kind: string | undefined;
    readonly bbox: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  }[];
}

function isValidCoord(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MAX_COORDINATE;
}

function isValidBbox(v: unknown): v is { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const b = v as Record<string, unknown>;
  return isValidCoord(b["x"]) && isValidCoord(b["y"]) && isValidCoord(b["width"]) && isValidCoord(b["height"]);
}

function manifestIsUnsafe(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return true;
  const pending: unknown[] = [value];
  let visited = 0;
  while (pending.length > 0) {
    const cur = pending.pop();
    if (cur === null || typeof cur !== "object") continue;
    if (Array.isArray(cur)) {
      if (cur.length > MAX_MANIFEST_ENTRIES || visited + cur.length > MAX_MANIFEST_TOTAL_ENTRIES) return true;
      visited += cur.length;
      for (let i = cur.length - 1; i >= 0; i -= 1) pending.push(cur[i]);
      continue;
    }
    const entries = Object.entries(cur);
    if (entries.length > MAX_MANIFEST_ENTRIES || visited + entries.length > MAX_MANIFEST_TOTAL_ENTRIES) return true;
    visited += entries.length;
    for (const [k, v] of entries) {
      if (PROTOTYPE_KEYS.has(k)) return true;
      if (k === "bbox" && !isValidBbox(v)) return true;
      pending.push(v);
    }
    const box = cur as Partial<Record<"x" | "y" | "width" | "height", unknown>>;
    if ([box.x, box.y, box.width, box.height].some((e) => e !== undefined && !isValidCoord(e))) return true;
  }
  return false;
}

/** Parse and validate an untrusted `<metadata>` Engram JSON manifest deterministically. */
export function parseEngramManifest(rawText: string): ValidatedEngramManifest {
  const body = rawText.trim();
  if (body === "") throw new OfficeImportRefusal("import-metadata-invalid", "empty metadata manifest");
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { throw new OfficeImportRefusal("import-metadata-invalid", "metadata is not JSON"); }
  if (manifestIsUnsafe(parsed)) throw new OfficeImportRefusal("import-metadata-invalid", "metadata manifest");
  const obj = parsed as Record<string, unknown>;
  const digest = obj["documentDigest"];
  if (digest !== undefined && typeof digest !== "string") {
    throw new OfficeImportRefusal("import-metadata-invalid", "documentDigest must be a string");
  }
  const revision = obj["revision"];
  if (revision !== undefined && typeof revision !== "string" && (typeof revision !== "number" || !Number.isFinite(revision))) {
    throw new OfficeImportRefusal("import-metadata-invalid", "revision must be a string or finite number");
  }
  const rawElements = obj["elements"];
  if (rawElements !== undefined && !Array.isArray(rawElements)) {
    throw new OfficeImportRefusal("import-metadata-invalid", "elements must be an array");
  }
  const elements: ValidatedEngramManifest["elements"][number][] = [];
  for (const item of rawElements ?? []) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new OfficeImportRefusal("import-metadata-invalid", "manifest element must be an object");
    }
    const el = item as Record<string, unknown>;
    if (typeof el["id"] !== "string") {
      throw new OfficeImportRefusal("import-metadata-invalid", "manifest element missing id");
    }
    if (el["kind"] !== undefined && typeof el["kind"] !== "string") {
      throw new OfficeImportRefusal("import-metadata-invalid", "manifest element kind must be a string");
    }
    if (!isValidBbox(el["bbox"])) {
      throw new OfficeImportRefusal("import-metadata-invalid", "manifest element missing valid bbox");
    }
    elements.push({ id: el["id"], kind: el["kind"] as string | undefined, bbox: el["bbox"] });
  }
  return { documentDigest: digest, revision: revision as string | number | undefined, elements };
}

function guardMetadata(node: PresentationNode): void {
  if (node.namespaceURI !== SVG_NS || lowerLocalName(node) !== "metadata" || !isEngramMetadata(node.attrs, node.text)) return;
  parseEngramManifest(node.text);
}

/** Validate framing, prolog, namespaces, active sinks, metadata, and ID uniqueness; return the resolved tree. */
export function assertOfficeSvgImportable(source: string): PresentationNode {
  const root = parsePresentationXml(source);
  if (root.namespaceURI !== SVG_NS) throw new OfficeImportRefusal("import-xml-namespace-forbidden", root.namespaceURI);
  const ids = new Set<string>();
  const pending: PresentationNode[] = [root];
  while (pending.length > 0) {
    const node = pending.pop()!;
    for (let i = node.children.length - 1; i >= 0; i -= 1) pending.push(node.children[i]!);
    if (lowerLocalName(node) === "metadata") guardMetadata(node);
    const rawId = node.attrs["id"];
    const rawXmlId = node.attrs["xml:id"];
    const rawEngramId = node.attrs["data-engram-id"];
    if (rawId === undefined && rawXmlId === undefined && rawEngramId === undefined) continue;
    const elementIds = new Set<string>();
    for (const [name, raw] of [["id", rawId], ["xml:id", rawXmlId], ["data-engram-id", rawEngramId]] as const) {
      if (raw === undefined) continue;
      const value = normalizeIdValue(name, raw);
      if (value !== "") elementIds.add(value);
    }
    for (const value of elementIds) {
      if (ids.has(value)) throw new OfficeImportRefusal("import-duplicate-id", value);
      ids.add(value);
    }
  }
  return root;
}
