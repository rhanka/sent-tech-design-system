import { languageOf } from "../../presentation/diagramSceneLabels.js";
import { bpmnAttachment, type BpmnProject } from "../project.js";
import { isBpmnModelElement, type BpmnElement } from "./bpmn-coverage.js";
import { checkedBpmnSource, createBpmnProject, type BpmnSourceOptions } from "./bpmn-project.js";
import { readBpmn, type BpmnFile } from "./bpmn.js";

export interface BpmnWriteResult {
  readonly xml: string;
  readonly encodingChanged?: { readonly from: string; readonly to: "UTF-8" };
}

interface Replacement {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly item: string;
}

const escaped: Readonly<Record<string, string>> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  "\n": "&#10;", "\r": "&#13;", "\t": "&#9;",
};
const escapeText = (text: string) => text.replace(/[&<>"'\n\r\t]/gu, char => escaped[char]!);
const localName = (element: BpmnElement) => element.name.slice(element.name.lastIndexOf(":") + 1);

function openingTag(xml: string, element: BpmnElement) {
  const attribute = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/uy;
  const values = new Map<string, { start: number; end: number }>();
  let end = element.start + element.name.length + 1;
  for (;;) {
    attribute.lastIndex = end;
    const match = attribute.exec(xml);
    if (!match) break;
    const value = match[2] ?? match[3]!;
    end = attribute.lastIndex;
    values.set(match[1]!, { start: end - value.length - 1, end: end - 1 });
  }
  const closing = /\s*(\/?)>/uy;
  closing.lastIndex = end;
  const finish = closing.exec(xml)!;
  return { values, end, after: closing.lastIndex, selfClosing: finish[1] === "/" };
}

function replaceAttribute(xml: string, element: BpmnElement, name: string, value: string, item: string): Replacement {
  const tag = openingTag(xml, element);
  const text = escapeText(value);
  const span = tag.values.get(name);
  return span ? { ...span, text, item } : { start: tag.end, end: tag.end, text: ' ' + name + '="' + text + '"', item };
}

function findChild(file: BpmnFile, element: BpmnElement, name: string) {
  for (const index of element.content) {
    if (typeof index !== "number") continue;
    const child = file.elements[index]!;
    if (isBpmnModelElement(child) && localName(child) === name) return child;
  }
  return undefined;
}

function replaceBody(file: BpmnFile, element: BpmnElement, value: string, item: string): Replacement[] {
  const xml = file.xml;
  const tag = openingTag(xml, element);
  if (tag.selfClosing) {
    return [{
      start: tag.after - 2, end: tag.after, text: ">" + escapeText(value) + "</" + element.name + ">", item,
    }];
  }
  // Leave opaque children, comments and processing instructions in place.
  // When present, retain the CDATA delimiters too.
  const children = new Map<number, number>();
  for (const part of element.content) {
    if (typeof part === "number") {
      const child = file.elements[part]!;
      children.set(child.start, child.end);
    }
  }
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|[^<]+/uy;
  token.lastIndex = tag.after;
  const edits: Replacement[] = [];
  for (;;) {
    const childEnd = children.get(token.lastIndex);
    if (childEnd !== undefined) {
      token.lastIndex = childEnd;
      continue;
    }
    const match = token.exec(xml);
    if (!match) break;
    if (match[1] !== undefined) {
      const text = edits.length ? "" : value.replaceAll("]]>", "]]]]><![CDATA[>").replaceAll("\r", "]]>&#13;<![CDATA[");
      edits.push({ start: match.index + 9, end: token.lastIndex - 3, text, item });
    } else if (!match[0].startsWith("<")) {
      edits.push({ start: match.index, end: token.lastIndex, text: edits.length ? "" : escapeText(value), item });
    }
  }
  return edits.length ? edits : [{ start: tag.after, end: tag.after, text: escapeText(value), item }];
}

function mismatch(wanted: unknown, actual: unknown, path: string): string | undefined {
  if (wanted === actual) return;
  if (wanted === null || actual === null || typeof wanted !== "object" || typeof actual !== "object") return path;
  if (Array.isArray(wanted) !== Array.isArray(actual)) return path;
  if (Array.isArray(wanted) && Array.isArray(actual) && wanted.length !== actual.length) return path;
  const left = wanted as Record<string, unknown>, right = actual as Record<string, unknown>;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const difference = mismatch(left[key], right[key], path ? path + "." + key : key);
    if (difference) return difference;
  }
  return undefined;
}

function content(project: BpmnProject) {
  const attachment = bpmnAttachment(project);
  const { documentId, revision: _, extensions, ...document } = project.document;
  const views = Object.fromEntries(Object.entries(project.views).map(([key, view]) => {
    const { revision: _revision, semanticDocumentId, ...rest } = view;
    return [key, { ...rest, semanticDocumentId: semanticDocumentId === documentId ? undefined : semanticDocumentId }];
  }));
  return { document: { ...document, extensions: extensions.filter(extension => extension !== attachment) }, views };
}

/** I.Export, I.RoundTrip, I.Prefix, F.bpmn.FlowElement.name, F.bpmn.TextAnnotation.text. */
export function writeBpmn(project: BpmnProject, options: BpmnSourceOptions = {}): BpmnWriteResult {
  const source = checkedBpmnSource(project, options);
  const fr = languageOf(options.locale) === "fr";
  const refuse = (item: string, cause?: unknown): never => {
    throw new Error(fr
      ? "Impossible d’enregistrer le fichier BPMN. Différence à " + item + "."
      : "Cannot save the BPMN file. Difference at " + item + ".", { cause });
  };
  const read = (xml: string, item: string) => {
    try { return readBpmn(xml); }
    catch (error) { return refuse(item, error); }
  };
  const elements = new Map<string, BpmnElement>();
  const file = read(source, "XML");
  const baseline = createBpmnProject(file, elements);
  if (project.document.documentId !== baseline.document.documentId) refuse("document.documentId");
  const drawingDifference = mismatch(project.bpmnViews, baseline.bpmnViews, "bpmnViews");
  if (drawingDifference) refuse(drawingDifference);

  const edits: Replacement[] = [];
  const declaration = /^\uFEFF?<\?xml\s+[^?]*?\bencoding\s*=\s*(?:"([^"]+)"|'([^']+)')/u.exec(source);
  const from = declaration?.[1] ?? declaration?.[2];
  const encodingChanged = from && !/^utf-8$/iu.test(from) ? { from, to: "UTF-8" as const } : undefined;
  if (encodingChanged && declaration) {
    const end = declaration[0].length - 1;
    edits.push({ start: end - encodingChanged.from.length, end, text: encodingChanged.to, item: "encoding" });
  }
  for (const collection of ["entities", "relations"] as const) {
    for (const [id, original] of Object.entries(baseline.document[collection])) {
      const wanted = project.document[collection][id], element = elements.get(id);
      if (!wanted || !element || wanted.type !== original.type) continue;
      const field = original.type === "TextAnnotation" ? "text" : "name";
      const value = wanted.attributes[field];
      if (value?.kind !== "text" || !mismatch(value, original.attributes[field], field)) continue;
      const item = id + "." + field;
      const body = field === "text" && !Object.hasOwn(element.attributes, field) && findChild(file, element, "text");
      if (body) edits.push(...replaceBody(file, body, value.value, item));
      else if (field === "name" || Object.hasOwn(element.attributes, field))
        edits.push(replaceAttribute(source, element, field, value.value, item));
    }
  }

  let offset = 0;
  const pieces: string[] = [];
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    if (edit.start < offset) refuse(edit.item);
    pieces.push(source.slice(offset, edit.start), edit.text);
    offset = edit.end;
  }
  pieces.push(source.slice(offset));
  const xml = pieces.join("");
  const actual = xml === source ? baseline : createBpmnProject(read(xml, edits.at(-1)?.item ?? "XML"));
  const difference = mismatch(content(project), content(actual), "");
  if (difference) refuse(difference);
  return { xml, ...(encodingChanged && { encodingChanged }) };
}
