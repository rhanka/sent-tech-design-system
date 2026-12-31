import { occurrenceRef } from "@sentropic/diagram-core";
import { languageOf } from "../../presentation/diagramSceneLabels.js";
import type { Rect, Vec } from "../model.js";
import { bpmnAttachment, type BpmnProject } from "../project.js";
import { checkBpmnMetric, vocabulary, type BpmnElement } from "./bpmn-coverage.js";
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
  readonly changesElements?: true;
}

const escaped: Readonly<Record<string, string>> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  "\n": "&#10;", "\r": "&#13;", "\t": "&#9;",
};
const escapeText = (text: string) => text.replace(/[&<>"'\n\r\t]/gu, char => escaped[char]!);
const localName = (element: BpmnElement) => element.name.slice(element.name.lastIndexOf(":") + 1);

function openingTag(xml: string, element: BpmnElement) {
  const attribute = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/uy;
  const values = new Map<string, { start: number; end: number; attributeStart: number }>();
  let end = element.start + element.name.length + 1;
  for (;;) {
    attribute.lastIndex = end;
    const match = attribute.exec(xml);
    if (!match) break;
    const value = match[2] ?? match[3]!;
    end = attribute.lastIndex;
    values.set(match[1]!, { start: end - value.length - 1, end: end - 1, attributeStart: match.index });
  }
  const closing = /\s*(\/?)>/uy;
  closing.lastIndex = end;
  const finish = closing.exec(xml)!;
  return { values, end, after: closing.lastIndex, selfClosing: finish[1] === "/" };
}

function replaceAttribute(
  xml: string, element: BpmnElement, name: string, value: string, item: string, keepPadding = false,
): Replacement {
  const tag = openingTag(xml, element);
  const text = escapeText(value);
  const span = tag.values.get(name);
  if (!span) return { start: tag.end, end: tag.end, text: ' ' + name + '="' + text + '"', item };
  if (!keepPadding) return { start: span.start, end: span.end, text, item };
  const original = xml.slice(span.start, span.end);
  const start = span.start + original.length - original.trimStart().length;
  const end = span.start + original.trimEnd().length;
  return { start, end: Math.max(start, end), text, item };
}

function childrenNamed(file: BpmnFile, element: BpmnElement | undefined, name: string) {
  const children: BpmnElement[] = [];
  if (!element) return children;
  for (const index of element.content) {
    if (typeof index !== "number") continue;
    const child = file.elements[index]!;
    if (localName(child) === name && vocabulary({ name: child.name, namespace: child.namespace, localName: name }))
      children.push(child);
  }
  return children;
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

type Refuse = (item: string, cause?: unknown) => never;

function appendChild(xml: string, parent: BpmnElement, child: string, item: string): Replacement {
  const tag = openingTag(xml, parent);
  if (tag.selfClosing) return { start: tag.after - 2, end: tag.after,
    text: ">" + child + "</" + parent.name + ">", item, changesElements: true };
  const start = xml.lastIndexOf("</", parent.end - 1);
  return { start, end: start, text: child, item, changesElements: true };
}

const withLocalName = (element: BpmnElement, name: string) =>
  element.name.slice(0, element.name.lastIndexOf(":") + 1) + name;

function positionEdits(file: BpmnFile, baseline: BpmnProject, project: BpmnProject, refuse: Refuse): Replacement[] {
  const edits: Replacement[] = [];

  function check(name: string, value: unknown, item: string, label = false) {
    try { checkBpmnMetric(name, typeof value === "number" ? value : NaN, label); }
    catch (error) { refuse(item, error); }
  }

  function coordinates<T extends Vec>(
    node: BpmnElement, before: T, after: T, fields: readonly (keyof T & string)[], path: string, label = false,
  ) {
    for (const field of fields) {
      if (before[field] === after[field]) continue;
      const item = path + "." + field;
      const value = after[field];
      check(field, value, item, label);
      edits.push(replaceAttribute(file.xml, node, field, String(value), item, true));
    }
  }

  function box(node: BpmnElement | undefined, before: Rect | undefined, after: Rect | undefined, path: string) {
    const bounds = childrenNamed(file, node, "Bounds")[0];
    if (bounds && before && after)
      coordinates(bounds, before, after, ["x", "y", "width", "height"], path, localName(node!) === "BPMNLabel");
  }

  function label(node: BpmnElement, before: Rect | undefined, after: Rect | undefined, path: string) {
    const labelNode = childrenNamed(file, node, "BPMNLabel")[0];
    if (before || !after) {
      box(labelNode, before, after, path);
      return;
    }
    for (const field of ["x", "y", "width", "height"] as const) check(field, after[field], path + "." + field, true);
    const geometry = "http://www.omg.org/spec/DD/20100524/DC";
    const bindings = new Map<string, string>();
    for (let at: BpmnElement | undefined = labelNode ?? node; at; at = at.parent === undefined ? undefined : file.elements[at.parent]) {
      for (const [name, uri] of Object.entries(at.attributes))
        if ((name === "xmlns" || name.startsWith("xmlns:")) && !bindings.has(name)) bindings.set(name, uri);
    }
    const binding = [...bindings].find(([, uri]) => uri === geometry)?.[0];
    const boundsName = binding && binding !== "xmlns" ? binding.slice(6) + ":Bounds" : "Bounds";
    const declaration = !binding && node.namespace ? ' xmlns="' + geometry + '"' : "";
    const bounds = "<" + boundsName + declaration + ' x="' + after.x + '" y="' + after.y +
      '" width="' + after.width + '" height="' + after.height + '"/>';
    const labelName = withLocalName(node, "BPMNLabel");
    edits.push(appendChild(file.xml, labelNode ?? node, labelNode ? bounds : "<" + labelName + ">" + bounds + "</" + labelName + ">", path));
  }

  function flag(node: BpmnElement, name: string, before: boolean | undefined, after: boolean | undefined, item: string) {
    if (before === after || after === undefined) return;
    const numeric = /^[01]$/u.test(node.attributes[name]?.trim() ?? "");
    edits.push(replaceAttribute(file.xml, node, name, String(numeric ? Number(after) : after), item, true));
  }

  function route(node: BpmnElement, before: readonly Vec[], after: readonly Vec[], path: string) {
    const waypoints = childrenNamed(file, node, "waypoint");
    const last = waypoints.at(-1);
    if (!last || after.length < 2) return;
    for (const [index, point] of after.slice(0, waypoints.length).entries()) {
      coordinates(waypoints[index]!, before[index]!, point, ["x", "y"], path + "." + index);
    }
    for (const discarded of waypoints.slice(after.length)) {
      const tag = openingTag(file.xml, discarded);
      if ([...tag.values.keys()].some(name => name !== "x" && name !== "y" && name !== "xmlns" && !name.startsWith("xmlns:")) ||
          !tag.selfClosing && !/^\s*<\//u.test(file.xml.slice(tag.after, discarded.end))) refuse(path);
      edits.push({ start: discarded.start, end: discarded.end, text: "", item: path, changesElements: true });
    }
    if (waypoints.length >= after.length) return;
    const namespaces = Object.entries(last.attributes)
      .filter(([name]) => name === "xmlns" || name.startsWith("xmlns:"))
      .map(([name, value]) => ' ' + name + '="' + escapeText(value) + '"').join("");
    const added = after.slice(waypoints.length).map(({ x, y }, index) => {
      const item = path + "." + (waypoints.length + index);
      check("x", x, item + ".x");
      check("y", y, item + ".y");
      return "<" + last.name + namespaces + ' x="' + x + '" y="' + y + '"/>';
    });
    edits.push({ start: last.end, end: last.end, text: added.join(""), item: path, changesElements: true });
  }

  const views = Object.values(baseline.views);
  for (const [index, diagram] of file.diagrams.entries()) {
    const originalView = views[index]!;
    const wanted = project.views[originalView.viewId];
    if (!wanted) continue;
    for (const placement of diagram.occurrences) {
      const id = occurrenceRef("di-" + placement.element);
      const node = file.elements[placement.element]!;
      const original = originalView.entityOccurrences[id], entity = wanted.entityOccurrences[id];
      const originalEdge = originalView.relationOccurrences[id], edge = wanted.relationOccurrences[id];
      if (original && entity) {
        const path = "views." + originalView.viewId + ".entityOccurrences." + id;
        box(node, original.geometry, entity.geometry, path + ".geometry");
        label(node, original.labelBounds, entity.labelBounds, path + ".labelBounds");
        const horizontal = (orientation: typeof entity.orientation) => orientation === undefined ? undefined : orientation === "horizontal";
        flag(node, "isHorizontal", horizontal(original.orientation), horizontal(entity.orientation), path + ".orientation");
        flag(node, "isExpanded", original.expanded, entity.expanded, path + ".expanded");
      } else if (originalEdge && edge) {
        const path = "views." + originalView.viewId + ".relationOccurrences." + id;
        if (originalEdge.waypoints && edge.waypoints && mismatch(edge.waypoints, originalEdge.waypoints, path))
          route(node, originalEdge.waypoints, edge.waypoints, path + ".waypoints");
        label(node, originalEdge.labelBounds, edge.labelBounds, path + ".labelBounds");
      }
    }
  }
  return edits;
}

/** A structural bend edit shifts later XML indices. Match surviving tags
 * by the offsets of their opening < so the comparison keeps their identities. */
function elementIdentities(before: BpmnFile, after: BpmnFile, edits: readonly Replacement[]) {
  const byOffset = new Map<number, number>();
  let editIndex = 0, delta = 0;
  for (const [index, element] of before.elements.entries()) {
    let edit = edits[editIndex];
    while (edit && edit.end <= element.start) {
      delta += edit.text.length - (edit.end - edit.start);
      edit = edits[++editIndex];
    }
    if (!edit || edit.start > element.start) byOffset.set(element.start + delta, index);
  }
  return (index: number) => byOffset.get(after.elements[index]!.start) ?? before.elements.length + index;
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

/**
 * I.Export, I.RoundTrip, I.Prefix, F.bpmn.*.name, F.bpmn.TextAnnotation.text.
 * V.ExactBoxes, V.ExactRoutes, V.Label, F.dc.Bounds.x, F.dc.Bounds.y,
 * F.dc.Bounds.width, F.dc.Bounds.height, F.di.Edge.waypoint, F.dc.Point.x, F.dc.Point.y,
 * F.bpmndi.BPMNShape.isHorizontal, F.bpmndi.BPMNShape.isExpanded.
 */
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
  const expectedDocument = { ...project.document };
  for (const collection of ["entities", "relations"] as const) {
    const expectedItems = { ...project.document[collection] };
    for (const [id, original] of Object.entries(baseline.document[collection])) {
      const wanted = project.document[collection][id], element = elements.get(id);
      if (!wanted || !element || wanted.type !== original.type) continue;
      const field = original.type === "TextAnnotation" ? "text" : "name";
      const value = wanted.attributes[field];
      if (!mismatch(value, original.attributes[field], field)) continue;
      const item = id + "." + field;
      const body = field === "text" && !Object.hasOwn(element.attributes, field) && childrenNamed(file, element, "text")[0];
      if (value === undefined || value.kind === "text" && value.value === "") {
        const span = openingTag(source, element).values.get(field);
        if (span) edits.push({ start: span.attributeStart, end: span.end + 1, text: "", item });
        if (body) {
          if (body.content.some(part => typeof part === "number") || /<!--|<\?/u.test(source.slice(body.start, body.end))) refuse(item);
          edits.push({ start: body.start, end: body.end, text: "", item, changesElements: true });
        }
        const attributes = { ...wanted.attributes };
        delete attributes[field];
        expectedItems[id] = { ...wanted, attributes };
      } else if (value.kind !== "text") refuse(item);
      else if (body) edits.push(...replaceBody(file, body, value.value, item));
      else if (field === "name" || Object.hasOwn(element.attributes, field))
        edits.push(replaceAttribute(source, element, field, value.value, item));
      else {
        const name = withLocalName(element, "text");
        edits.push(appendChild(source, element, "<" + name + ">" + escapeText(value.value) + "</" + name + ">", item));
      }
    }
    Object.assign(expectedDocument, { [collection]: expectedItems });
  }
  edits.push(...positionEdits(file, baseline, project, refuse));

  let offset = 0;
  const pieces: string[] = [];
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    if (edit.start < offset) refuse(edit.item);
    pieces.push(source.slice(offset, edit.start), edit.text);
    offset = edit.end;
  }
  pieces.push(source.slice(offset));
  const xml = pieces.join("");
  let actual = baseline;
  if (xml !== source) {
    const reread = read(xml, edits.at(-1)?.item ?? "XML");
    const identity = edits.some(edit => edit.changesElements) ? elementIdentities(file, reread, edits) : undefined;
    actual = createBpmnProject(reread, undefined, identity);
  }
  const difference = mismatch(content({ ...project, document: expectedDocument }), content(actual), "");
  if (difference) refuse(difference);
  return { xml, ...(encodingChanged && { encodingChanged }) };
}
