// Small, non-validating reader for BPMN XML. Keep children and qualified attribute names.
// Reject DTDs and unknown entities. There is no external resource or entity resolution.
import { checkLimit } from "../limits.js";
export interface XmlNode {
  index: number;
  start: number;
  end: number;
  namespace: string | undefined;
  content: (string | number)[];
  name: string;
  localName: string;
  id: string;
  textContent: string;
  parent?: XmlNode;
  children: XmlNode[];
  attributes: ReadonlyMap<string, string>;
}
const predefined = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);
// XML 1.0 Char, for literal text (including CDATA) and character references.
function checkCharacter(n: number) {
  if (n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0xd7ff) ||
      (n >= 0xe000 && n <= 0xfffd) || (n >= 0x10000 && n <= 0x10ffff)) return;
  throw new Error("Invalid XML character");
}
function decode(text: string): string {
  return text.replace(/&(#x[\da-fA-F]+|#\d+|\w+);|&/g, (_, ref: string | undefined) => {
    if (ref?.startsWith("#")) {
      const n = ref.startsWith("#x") ? parseInt(ref.slice(2), 16) : Number(ref.slice(1));
      checkCharacter(n);
      return String.fromCodePoint(n);
    }
    const value = ref && predefined.get(ref);
    if (!value) throw new Error("Invalid XML entity");
    return value;
  });
}

export function readElements(xml: string): XmlNode[] {
  checkLimit("bytes", xml.length);
  let bytes = 0, waypoints = 0;
  for (const char of xml) {
    const n = char.codePointAt(0)!;
    checkCharacter(n);
    bytes += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
    checkLimit("bytes", bytes);
  }
  const all: XmlNode[] = [], stack: XmlNode[] = [];
  const element = /<([\w:.-]+)/y;
  const attribute = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  const finish = /\s*(\/?)>/y;
  const end = /<\/([\w:.-]+)\s*>/y;
  let i = xml.charCodeAt(0) === 0xfeff ? 1 : 0;
  function until(stop: string, offset: number) {
    const start = i + offset, pos = xml.indexOf(stop, start);
    if (pos < 0) throw new Error("Unterminated XML section");
    i = pos + stop.length;
    return xml.slice(start, pos);
  }
  function append(parent: XmlNode, text: string) {
    parent.textContent += text;
    parent.content.push(text);
  }
  while (i < xml.length) {
    const parent = stack.at(-1);
    if (xml.startsWith("<!DOCTYPE", i)) throw new Error("XML DOCTYPE declarations are rejected because DTDs and entity definitions are not processed");
    if (xml.startsWith("<!--", i)) { until("-->", 4); continue; }
    if (xml.startsWith("<?", i)) { until("?>", 2); continue; }
    if (xml.startsWith("<![CDATA[", i) && parent) { append(parent, until("]]>", 9)); continue; }
    if (xml[i] !== "<") {
      const next = xml.indexOf("<", i);
      const raw = xml.slice(i, next < 0 ? xml.length : next);
      if (parent) append(parent, decode(raw));
      else if (raw.trim()) throw new Error("Unexpected XML text");
      i += raw.length;
      continue;
    }
    if (xml.startsWith("</", i)) {
      end.lastIndex = i;
      const closed = end.exec(xml);
      if (!parent || !closed || parent.name !== closed[1]) throw new Error("Unmatched XML end tag");
      i = end.lastIndex;
      parent.end = i;
      stack.pop();
      continue;
    }
    const start = i;
    element.lastIndex = i;
    const name = element.exec(xml)?.[1];
    if (!name || (!parent && all.length > 0)) throw new Error("Invalid XML element");
    checkLimit("elements", all.length + 1);
    checkLimit("xmlDepth", stack.length + 1);
    const localName = name.split(":").at(-1)!;
    if (localName === "waypoint") checkLimit("waypoints", ++waypoints);
    i = element.lastIndex;
    const attributes = new Map<string, string>();
    for (;;) {
      attribute.lastIndex = i;
      const match = attribute.exec(xml);
      if (!match) break;
      const key = match[1]!;
      if (attributes.has(key)) throw new Error("Duplicate XML attribute");
      checkLimit("attributesPerElement", attributes.size + 1);
      attributes.set(key, decode(match[2] ?? match[3]!));
      i = attribute.lastIndex;
    }
    finish.lastIndex = i;
    const close = finish.exec(xml);
    if (!close) throw new Error("Invalid XML attributes");
    i = finish.lastIndex;
    const node: XmlNode = {
      index: all.length, start, end: i, namespace: undefined, content: [],
      name, localName, attributes, id: attributes.get("id") ?? "",
      textContent: "", children: [], ...(parent && { parent }),
    };
    const key = name.includes(":") ? "xmlns:" + name.split(":")[0] : "xmlns";
    for (let scope: XmlNode | undefined = node; scope; scope = scope.parent) {
      if (scope.attributes.has(key)) { node.namespace = scope.attributes.get(key); break; }
    }
    parent?.content.push(node.index);
    parent?.children.push(node);
    all.push(node);
    if (!close[1]) stack.push(node);
  }
  if (stack.length || all[0]?.localName !== "definitions") throw new Error("Invalid BPMN document");
  return all;
}
