// Small, non-validating reader for BPMN XML. Keep children and qualified attribute names.
// Reject DTDs and unknown entities. There is no external resource or entity resolution.
export interface XmlNode {
  name: string;
  localName: string;
  id: string;
  textContent: string;
  parent?: XmlNode;
  children: XmlNode[];
  attributes: ReadonlyMap<string, string>;
}
const predefined = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);
function decode(text: string): string {
  return text.replace(/&(#x[\da-fA-F]+|#\d+|\w+);|&/g, (_, ref: string | undefined) => {
    if (ref?.startsWith("#x")) return String.fromCodePoint(parseInt(ref.slice(2), 16));
    if (ref?.startsWith("#")) return String.fromCodePoint(Number(ref.slice(1)));
    const value = ref && predefined.get(ref);
    if (!value) throw new Error("Invalid XML entity");
    return value;
  });
}

export function readElements(xml: string): XmlNode[] {
  const all: XmlNode[] = [], stack: XmlNode[] = [];
  const element = /<([\w:.-]+)/y;
  const attribute = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  const finish = /\s*(\/?)>/y;
  const end = /<\/([\w:.-]+)\s*>/y;
  let i = 0;
  function until(stop: string, offset: number) {
    const start = i + offset, pos = xml.indexOf(stop, start);
    if (pos < 0) throw new Error("Unterminated XML section");
    i = pos + stop.length;
    return xml.slice(start, pos);
  }
  while (i < xml.length) {
    const parent = stack.at(-1);
    if (xml.startsWith("<!--", i)) { until("-->", 4); continue; }
    if (xml.startsWith("<?", i)) { until("?>", 2); continue; }
    if (xml.startsWith("<![CDATA[", i) && parent) { parent.textContent += until("]]>", 9); continue; }
    if (xml[i] !== "<") {
      const next = xml.indexOf("<", i);
      const raw = xml.slice(i, next < 0 ? xml.length : next);
      if (parent) parent.textContent += decode(raw);
      else if (raw.trim()) throw new Error("Unexpected XML text");
      i += raw.length;
      continue;
    }
    if (xml.startsWith("</", i)) {
      end.lastIndex = i;
      const closed = end.exec(xml);
      if (!parent || !closed || parent.name !== closed[1]) throw new Error("Unmatched XML end tag");
      i = end.lastIndex;
      stack.pop();
      continue;
    }
    element.lastIndex = i;
    const name = element.exec(xml)?.[1];
    if (!name || (!parent && all.length > 0)) throw new Error("Invalid XML element");
    i = element.lastIndex;
    const attributes = new Map<string, string>();
    for (;;) {
      attribute.lastIndex = i;
      const match = attribute.exec(xml);
      if (!match) break;
      const key = match[1]!;
      if (attributes.has(key)) throw new Error("Duplicate XML attribute");
      attributes.set(key, decode(match[2] ?? match[3]!));
      i = attribute.lastIndex;
    }
    finish.lastIndex = i;
    const close = finish.exec(xml);
    if (!close) throw new Error("Invalid XML attributes");
    i = finish.lastIndex;
    const node: XmlNode = {
      name, localName: name.split(":").at(-1)!, attributes, id: attributes.get("id") ?? "",
      textContent: "", children: [], ...(parent && { parent }),
    };
    parent?.children.push(node);
    all.push(node);
    if (!close[1]) stack.push(node);
  }
  if (stack.length || all[0]?.localName !== "definitions") throw new Error("Invalid BPMN document");
  return all;
}
