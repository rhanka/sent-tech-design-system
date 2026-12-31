import type { XmlNode } from "./xml.js";
import { checkLimit } from "../limits.js";
import type { Rect, Vec } from "../model.js";

const model = "http://www.omg.org/spec/BPMN/20100524/MODEL";
const interchange = "http://www.omg.org/spec/BPMN/20100524/DI";
const geometry = "http://www.omg.org/spec/DD/20100524/DC";
const drawing = "http://www.omg.org/spec/DD/20100524/DI";
export const BPMN_FILE_SCALE = 2.2;

/** Array position is source identity even for anonymous nodes, duplicate
 * occurrences and unknown vocabularies. Numeric content entries point to
 * children. Strings preserve mixed content order, including CDATA bodies.
 * Offsets into xml include the original tags, comments and exact spelling. */
export interface BpmnElement {
  readonly name: string;
  readonly namespace: string | undefined;
  readonly attributes: Readonly<Record<string, string>>;
  readonly parent: number | undefined;
  readonly content: readonly (string | number)[];
  readonly start: number;
  readonly end: number;
}

export function isBpmnModelElement(element: BpmnElement): boolean {
  return isBpmnModelNamespace(element.namespace) ||
    element.namespace === undefined && !element.name.includes(":");
}

export function isBpmnModelNamespace(namespace: string | undefined): boolean {
  return namespace === model || namespace === "urn:bpmn";
}
export interface BpmnOccurrence {
  readonly element: number;
  readonly key: string;
  readonly semantic: string | undefined;
  readonly bounds: Rect | undefined;
  readonly waypoints: readonly Vec[];
  readonly label: Rect | undefined;
  readonly orientation?: "horizontal" | "vertical";
  readonly expanded?: boolean;
}
export interface BpmnDiagram {
  readonly diagram: string;
  readonly plane: string;
  readonly name: string;
  readonly subject: string | undefined;
  readonly planeElement?: number;
  readonly subjectElement?: number;
  readonly occurrences: readonly BpmnOccurrence[];
}
export interface BpmnDiagnostic {
  readonly code: "preserved" | "extension" | "projection" | "unresolved" | "missing-bounds" | "short-route" | "duplicate-occurrence";
  readonly element: number;
  readonly name: string;
  readonly id: string;
  readonly attributes?: readonly string[];
}

export const attr = (el: XmlNode, name: string) => el.attributes.get(name);
export const kids = (el: XmlNode, name: string) => el.children.filter(child => child.localName === name && vocabulary(child));

export function drawingReference(value: string | undefined, node: XmlNode, targetNamespace: string | undefined) {
  const key = value?.trim();
  if (!key || !targetNamespace) return key;
  const colon = key.indexOf(":");
  if (colon < 0) return key;
  const declaration = "xmlns:" + key.slice(0, colon);
  for (let at: XmlNode | undefined = node; at; at = at.parent) {
    const namespace = attr(at, declaration);
    if (namespace !== undefined) return namespace === targetNamespace ? key.slice(colon + 1) : key;
  }
  return key;
}

function booleanAttribute(el: XmlNode, name: string): boolean | undefined {
  const value = attr(el, name)?.trim();
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return undefined;
}

export function vocabulary(node: Pick<XmlNode, "name" | "localName" | "namespace">) {
  // Compact unqualified inputs predate the XML reader.
  if (!node.namespace) return !node.name.includes(":");
  if (node.localName.startsWith("BPMN")) return node.namespace === interchange;
  if (node.localName === "Bounds") return node.namespace === geometry;
  if (node.localName === "waypoint") return node.namespace === drawing;
  return node.namespace === model || node.namespace === "urn:bpmn";
}

export function checkBpmnMetric(name: string, value: number, label = false) {
  if (!Number.isFinite(value) || ((name === "width" || name === "height") && (label ? value < 0 : value <= 0)))
    throw new Error("Invalid DI " + name);
  checkLimit("coordinate", Math.abs(value));
}

function metric(el: XmlNode, name: string, label = false) {
  const value = attr(el, name)?.trim(), n = value ? Number(value) : NaN;
  checkBpmnMetric(name, n, label);
  return n;
}

function bounds(el: XmlNode | undefined, label = false): Rect | undefined {
  const b = el && kids(el, "Bounds")[0];
  if (!b) return undefined;
  return { x: metric(b, "x"), y: metric(b, "y"), width: metric(b, "width", label), height: metric(b, "height", label) };
}

export function bpmnDiagnostic(node: XmlNode, code: BpmnDiagnostic["code"], attributes?: string[]): BpmnDiagnostic {
  return { code, element: node.index, name: node.name, id: node.id, ...(attributes && { attributes }) };
}

export function inventory(nodes: XmlNode[]) {
  const targetNamespace = nodes[0]?.attributes.get("targetNamespace");
  const diagnostics: BpmnDiagnostic[] = [];
  const report = (node: XmlNode, code: BpmnDiagnostic["code"], attributes?: string[]) => {
    diagnostics.push(bpmnDiagnostic(node, code, attributes));
  };
  const elements: BpmnElement[] = nodes.map(node => ({
    name: node.name, namespace: node.namespace, parent: node.parent?.index,
    attributes: Object.fromEntries(node.attributes), content: node.content, start: node.start, end: node.end,
  }));
  const opaque = new Set<XmlNode>();
  const all = nodes.filter(node => {
    if (vocabulary(node) && !(node.parent && (opaque.has(node.parent) || node.parent.localName === "extensionElements"))) return true;
    opaque.add(node);
    report(node, "extension");
    return false;
  });
  const planes = all.filter(node => node.localName === "BPMNPlane");
  const diagrams: BpmnDiagram[] = [];
  function diagram(plane: XmlNode | undefined, children: XmlNode[]) {
    const occurrences: BpmnOccurrence[] = [];
    const seen = new Set<string>();
    for (const item of children) {
      const shape = item.localName === "BPMNShape";
      if (opaque.has(item) || (!shape && item.localName !== "BPMNEdge")) continue;
      const semantic = drawingReference(attr(item, "bpmnElement"), item, targetNamespace);
      const primary = semantic || item.id || "di:" + item.index;
      const repeated = seen.has(primary);
      const key = repeated ? "di:" + item.index : primary;
      const placeable = semantic || item.id || attr(item, "sourceElement") || attr(item, "targetElement");
      const box = placeable && shape ? bounds(item) : undefined;
      const waypoints = !placeable || shape ? [] : kids(item, "waypoint").map(p => ({ x: metric(p, "x"), y: metric(p, "y") }));
      if (shape && !box) report(item, "missing-bounds");
      if (!shape && waypoints.length < 2) report(item, "short-route");
      if (repeated) report(item, "duplicate-occurrence");
      seen.add(primary);
      const horizontal = shape ? booleanAttribute(item, "isHorizontal") : undefined;
      const expanded = shape ? booleanAttribute(item, "isExpanded") : undefined;
      occurrences.push({
        key, semantic, element: item.index, bounds: box, waypoints, label: bounds(kids(item, "BPMNLabel")[0], true),
        ...(horizontal !== undefined && { orientation: horizontal ? "horizontal" : "vertical" }),
        ...(expanded !== undefined && { expanded }),
      });
    }
    const owner = plane?.parent;
    diagrams.push({ diagram: owner?.id ?? "", plane: plane?.id ?? "", name: owner && attr(owner, "name") || owner?.id || plane?.id || "",
      subject: plane && drawingReference(attr(plane, "bpmnElement"), plane, targetNamespace),
      ...(plane && { planeElement: plane.index }), occurrences });
  }
  if (planes.length) for (const plane of planes) diagram(plane, plane.children);
  else diagram(undefined, all);
  return { all, elements, diagrams, diagnostics, report };
}
