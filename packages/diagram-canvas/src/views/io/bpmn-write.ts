import {
  BPMN3_PROFILE_ID, bpmn2Profile, bpmn3Profile, isExportableLocalId, occurrenceRef, relationRef,
  type AttributeValue, type Entity, type OccurrenceRef, type Relation, type RelationOccurrence,
} from "@sentropic/diagram-core";
import { languageOf } from "../../presentation/diagramSceneLabels.js";
import type { Rect, Vec } from "../model.js";
import { bpmnAttachment, type BpmnProject } from "../project.js";
import { BPMN_FILE_SCALE, checkBpmnMetric, isBpmnModelElement, vocabulary, type BpmnElement, type BpmnOccurrence } from "./bpmn-coverage.js";
import { checkedBpmnSource, createBpmnProject, projectBpmn, type BpmnSourceOptions } from "./bpmn-project.js";
import { bpmnDrawingReader, readBpmn, type BpmnFile } from "./bpmn.js";
import { drawing } from "../host.js";
import { checkLimit } from "../limits.js";

export interface BpmnWriteOptions extends BpmnSourceOptions {
  /**
   * Use "on-change" for a host's Save and "always" for an explicit
   * Save Positions command. With "preserve" (the default), only
   * positions supplied in the edited project are written.
   */
  readonly missingPositions?: "preserve" | "on-change" | "always";
}

export interface BpmnWriteResult {
  readonly xml: string;
  readonly encodingChanged?: { readonly from: string; readonly to: "UTF-8" };
  readonly warnings?: readonly BpmnWriteWarning[];
}

export interface BpmnWriteWarning {
  readonly item: string;
  readonly field: string;
  readonly en: string;
  readonly fr: string;
}

interface Replacement {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly item: string;
  readonly changesElements?: true;
  readonly movedElements?: readonly { readonly offset: number; readonly original: number }[];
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

type Refuse = (item: string, cause?: unknown, reason?: readonly [en: string, fr: string]) => never;

const requiredReference = [
  "The surviving item requires a valid reference.",
  "L’élément conservé exige une référence valide.",
] as const;
const unsupportedType = [
  "This BPMN type does not support the requested structural edit.",
  "Ce type BPMN ne prend pas en charge la modification de structure demandée.",
] as const;
const missingPlacement = [
  "The new item needs a placement in an existing diagram.",
  "Le nouvel élément doit être placé dans un diagramme existant.",
] as const;
const missingTargetNamespace = [
  "The BPMN definitions need a target namespace.",
  "Les définitions BPMN exigent un espace de noms cible.",
] as const;

function appendChild(xml: string, parent: BpmnElement, child: string, item: string): Replacement {
  const tag = openingTag(xml, parent);
  if (tag.selfClosing) return { start: tag.after - 2, end: tag.after,
    text: ">" + child + "</" + parent.name + ">", item, changesElements: true };
  const start = xml.lastIndexOf("</", parent.end - 1);
  return { start, end: start, text: child, item, changesElements: true };
}

const withLocalName = (element: BpmnElement, name: string) =>
  element.name.slice(0, element.name.lastIndexOf(":") + 1) + name;

function positionEdits(
  file: BpmnFile, baseline: BpmnProject, project: BpmnProject, refuse: Refuse, placementIdentity: (index: number) => OccurrenceRef,
): Replacement[] {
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

  function label(node: BpmnElement, before: Rect | undefined, after: Rect | undefined, path: string, waypoints?: string) {
    const labelNode = childrenNamed(file, node, "BPMNLabel")[0];
    if (waypoints && (labelNode || !after))
      edits.push(insertDrawingChildren(file, node, path, () => waypoints, labelNode));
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
    edits.push(appendChild(file.xml, labelNode ?? node, labelNode ? bounds :
      (waypoints ?? "") + "<" + labelName + ">" + bounds + "</" + labelName + ">", path));
  }

  function flag(node: BpmnElement, name: string, before: boolean | undefined, after: boolean | undefined, item: string) {
    if (before === after || after === undefined) return;
    const numeric = /^[01]$/u.test(node.attributes[name]?.trim() ?? "");
    edits.push(replaceAttribute(file.xml, node, name, String(numeric ? Number(after) : after), item, true));
  }

  function route(node: BpmnElement, before: readonly Vec[], after: readonly Vec[], path: string) {
    const waypoints = childrenNamed(file, node, "waypoint");
    const last = waypoints.at(-1);
    if (after.length < 2) return;
    if (!last) {
      const binding = [...scopeAt(file, node)].find(([, uri]) => uri === pathNamespace)?.[0];
      const name = binding && binding !== "xmlns" ? binding.slice(6) + ":waypoint" : "waypoint";
      const namespace = !binding && node.namespace ? ' xmlns="' + pathNamespace + '"' : "";
      return after.map(({ x, y }, index) => {
        check("x", x, path + "." + index + ".x");
        check("y", y, path + "." + index + ".y");
        return "<" + name + namespace + ' x="' + x + '" y="' + y + '"/>';
      }).join("");
    }
    const same = (a: Vec, b: Vec) => a.x === b.x && a.y === b.y;
    const shared = Math.min(waypoints.length, after.length);
    let prefix = 0, suffix = 0;
    while (prefix < shared && same(before[prefix]!, after[prefix]!)) prefix++;
    while (prefix + suffix < shared && same(before[waypoints.length - 1 - suffix]!, after[after.length - 1 - suffix]!)) suffix++;
    const previous = waypoints.slice(prefix, waypoints.length - suffix);
    const next = after.slice(prefix, after.length - suffix);
    for (const [i, point] of next.slice(0, previous.length).entries()) {
      coordinates(previous[i]!, before[prefix + i]!, point, ["x", "y"], path + "." + (prefix + i));
    }
    for (const discarded of previous.slice(next.length)) {
      const tag = openingTag(file.xml, discarded);
      if ([...tag.values.keys()].some(name => name !== "x" && name !== "y" && name !== "xmlns" && !name.startsWith("xmlns:")) ||
          !tag.selfClosing && !/^\s*<\//u.test(file.xml.slice(tag.after, discarded.end))) refuse(path);
      edits.push({ start: discarded.start, end: discarded.end, text: "", item: path, changesElements: true });
    }
    if (previous.length >= next.length) return;
    const tail = suffix ? waypoints[waypoints.length - suffix] : undefined;
    const sample = previous.at(-1) ?? tail ?? last;
    const namespaces = Object.entries(sample.attributes)
      .filter(([name]) => name === "xmlns" || name.startsWith("xmlns:"))
      .map(([name, value]) => ' ' + name + '="' + escapeText(value) + '"').join("");
    const added = next.slice(previous.length).map(({ x, y }, index) => {
      const item = path + "." + (prefix + previous.length + index);
      check("x", x, item + ".x");
      check("y", y, item + ".y");
      return "<" + sample.name + namespaces + ' x="' + x + '" y="' + y + '"/>';
    });
    const offset = tail?.start ?? last.end;
    edits.push({ start: offset, end: offset, text: added.join(""), item: path, changesElements: true });
  }

  const views = Object.values(baseline.views);
  for (const [index, diagram] of file.diagrams.entries()) {
    const originalView = views[index]!;
    const wanted = project.views[originalView.viewId];
    if (!wanted) continue;
    for (const placement of diagram.occurrences) {
      const id = placementIdentity(placement.element);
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
        const waypoints = edge.waypoints?.length && mismatch(edge.waypoints, originalEdge.waypoints, path)
          ? route(node, originalEdge.waypoints ?? [], edge.waypoints, path + ".waypoints") : undefined;
        label(node, originalEdge.labelBounds, edge.labelBounds, path + ".labelBounds", waypoints);
      }
    }
  }
  return edits;
}

const connectorTypes = new Set(["SequenceFlow", "MessageFlow", "Association", "DataInputAssociation", "DataOutputAssociation", "ConversationLink"]);
const connectors = new Map(bpmn3Profile.relationTypes.filter(type => connectorTypes.has(type.id)).map(type => [type.id, type]));
const derived = new Set(["Content", "ArtifactContent", "LaneMember", "DefaultFlow", "BorderAttachment"]);
const catalogue = new Map(bpmn2Profile.entityTypes.map(type => [type.id, type]));
const namespaceAttribute = (name: string) => name === "xmlns" || name.startsWith("xmlns:");
const stem = (name: string) => name.slice(name.lastIndexOf(":") + 1);
const lower = (name: string) => name[0]!.toLowerCase() + name.slice(1);
const title = (name: string) => name[0]!.toUpperCase() + name.slice(1);
const localId = (id: string) => id.slice(id.indexOf(":") + 1);
const endpoints = (item: Relation | undefined, role: string) =>
  item?.endpoints.filter(end => end.role === role).map(end => end.target) ?? [];
const endpoint = (item: Relation | undefined, role: string) => endpoints(item, role)[0];
const attrs = (values: Readonly<Record<string, string>>) => Object.entries(values)
  .map(([key, value]) => ' ' + key + '="' + escapeText(value) + '"').join("");
const diNamespace = "http://www.omg.org/spec/BPMN/20100524/DI";
const dcNamespace = "http://www.omg.org/spec/DD/20100524/DC";
const pathNamespace = "http://www.omg.org/spec/DD/20100524/DI";

function scopeAt(file: BpmnFile, node: BpmnElement | undefined) {
  const namespaces = new Map<string, string>();
  for (let at = node; at; at = at.parent === undefined ? undefined : file.elements[at.parent]) {
    for (const [name, value] of Object.entries(at.attributes))
      if (namespaceAttribute(name) && !namespaces.has(name)) namespaces.set(name, value);
  }
  return namespaces;
}

function bpmTypeIs(type: string, base: string): boolean {
  return type === base || !!catalogue.get(type)?.supertypes?.some(parent => bpmTypeIs(parent, base));
}

const referenceFields = new Map<string, ReadonlySet<string>>();
function referenceFieldsOf(type: string): ReadonlySet<string> {
  const cached = referenceFields.get(type);
  if (cached) return cached;
  const declaration = catalogue.get(type);
  const fields = new Set(declaration?.supertypes?.flatMap(parent => [...referenceFieldsOf(parent)]));
  for (const field of declaration?.attributes ?? []) {
    const slot = field.kind === "collection" ? field.item : field;
    if (slot.kind === "reference" && slot.allowExternal) fields.add(field.name);
  }
  referenceFields.set(type, fields);
  return fields;
}

function canAddNode(type: string) {
  const supported = [
    "Task", "Event", "Gateway", "SubProcess", "TextAnnotation", "Group", "DataObject", "DataObjectReference", "DataStoreReference",
  ];
  return catalogue.has(type) && !catalogue.get(type)!.abstract && supported.some(base => bpmTypeIs(type, base));
}

// Semantic.xsd from the pinned BPMN package. Each list includes the
// sequence inherited from its base types before its own members.
const baseElementSlots = ["documentation", "extensionElements"];
const flowNodeSlots = [...baseElementSlots, "auditing", "monitoring", "categoryValueRef", "incoming", "outgoing"];
const activitySlots = [...flowNodeSlots, "ioSpecification", "property", "dataInputAssociation", "dataOutputAssociation",
  "resourceRole", "loopCharacteristics"];
const containerSlots = ["laneSet", "flowElement", "artifact"];
const subprocessSlots = [...activitySlots, ...containerSlots, "completionCondition"];
const processSlots = [...baseElementSlots, "supportedInterfaceRef", "ioSpecification", "ioBinding",
  "auditing", "monitoring", "property", ...containerSlots, "resourceRole", "correlationSubscription", "supports"];
const collaborationSlots = [...baseElementSlots, "participant", "messageFlow", "artifact", "conversationNode",
  "conversationAssociation", "participantAssociation", "messageFlowAssociation", "correlationKey", "choreographyRef", "conversationLink"];
const laneSlots = [...baseElementSlots, "partitionElement", "flowNodeRef", "childLaneSet"];
const dataAssociationSlots = [...baseElementSlots, "sourceRef", "targetRef", "transformation", "assignment"];
const substitutionSlots = ["flowElement", "artifact", "resourceRole", "loopCharacteristics", "conversationNode"];

function childOrder(parent: string, child: string) {
  const type = title(parent);
  const slots = parent === "process" ? processSlots : parent === "collaboration" ? collaborationSlots :
    parent === "lane" ? laneSlots : bpmTypeIs(type, "DataAssociation") ? dataAssociationSlots :
    bpmTypeIs(type, "SubProcess") ? subprocessSlots : bpmTypeIs(type, "Activity") ? activitySlots :
    bpmTypeIs(type, "FlowNode") ? flowNodeSlots : baseElementSlots;
  const exact = slots.indexOf(child);
  if (exact >= 0) return exact;
  const substitution = substitutionSlots.find(slot => slots.includes(slot) && bpmTypeIs(title(child), title(slot)));
  return substitution ? slots.indexOf(substitution) : slots.length;
}

type XmlParent = BpmnElement | string;
interface RenderedXml {
  readonly text: string;
  readonly movedElements: NonNullable<Replacement["movedElements"]>;
}
interface Insertion {
  readonly name: string;
  readonly item: string;
  readonly render: (indent: string, step: string) => string | RenderedXml;
  readonly movedElement?: number;
}

function structureEdits(
  file: BpmnFile, baseline: BpmnProject, project: BpmnProject,
  sourceElements: ReadonlyMap<string, BpmnElement>, refuse: Refuse,
) {
  const xml = file.xml;
  const definitions = file.elements[0]!;
  // Compact, unqualified imports are accepted by the reader. Namespaced
  // BPMN needs its target namespace to distinguish local and external refs.
  if (definitions.namespace && !definitions.attributes.targetNamespace)
    refuse("definitions.targetNamespace", undefined, missingTargetNamespace);
  const edits: Replacement[] = [];
  const warnings: BpmnWriteWarning[] = [];
  const placementIds = new Map<string, OccurrenceRef>();
  const indexes = new Map(file.elements.map((node, index) => [node, index]));
  const parentOf = (node: BpmnElement) => node.parent === undefined ? undefined : file.elements[node.parent];
  const children = (node: BpmnElement) => node.content.flatMap(part => typeof part === "number" ? [file.elements[part]!] : []);
  const byId = new Map<string, BpmnElement>();
  for (const node of sourceElements.values()) {
    if (node.attributes.id && !byId.has(node.attributes.id)) byId.set(node.attributes.id, node);
  }
  const taken = new Set(file.elements.flatMap(node => Object.entries(node.attributes)
    .filter(([name]) => stem(name).toLowerCase() === "id").map(([, value]) => value)));
  const opaque = new Set(file.diagnostics.filter(note => note.code === "extension").map(note => file.elements[note.element]!));
  const oldItems = { ...baseline.document.entities, ...baseline.document.relations };
  const items: Record<string, Entity | Relation> = { ...project.document.entities, ...project.document.relations };
  const parents = new Map<string, XmlParent>();
  const newValues = new Map<string, Record<string, string>>();
  const modelIds = new Map([...sourceElements].map(([id, node]) => [node, id]));
  const ordinary = (item: Entity | Relation) => !("endpoints" in item) || !derived.has(item.type);
  const removed = new Set<BpmnElement>();
  const removeRoots = new Map<BpmnElement, string>();
  const removedIds = new Set<string>();
  const changedLinks = new Set<string>();
  const wantedRelations = { ...project.document.relations };
  const explicitOwners = new Map<string, string>();
  for (const relation of Object.values(wantedRelations)) {
    if (relation.type !== "Content" && relation.type !== "ArtifactContent") continue;
    const owner = endpoint(relation, "parent"), child = endpoint(relation, "child");
    if (!owner || !child || explicitOwners.has(child)) refuse(relation.id + ".container");
    explicitOwners.set(child, owner);
  }
  // A deleted container can leave some of its authored children in a
  // surviving process or subprocess. Their source nodes move with them.
  const reparented = new Map<BpmnElement, { id: string; owner: string }>();
  for (const [id, owner] of explicitOwners) {
    const node = sourceElements.get(id);
    const original = node && parentOf(node);
    if (!node || !original || owner === modelIds.get(original) || !items[id] || !items[owner]) continue;
    for (let ancestor: BpmnElement | undefined = original; ancestor; ancestor = parentOf(ancestor)) {
      const ref = modelIds.get(ancestor);
      if (ref && !items[ref]) {
        reparented.set(node, { id, owner });
        break;
      }
    }
  }
  const reverse = new Map<string, string[]>();
  const insertions = new Map<XmlParent, Insertion[]>();
  const deleted = new Set<BpmnElement>();
  const modifiedReferences = new Set<string>();
  const newline = xml.match(/\r\n|\n|\r/u)?.[0] ?? "\n";
  const lineStart = (offset: number) => Math.max(xml.lastIndexOf("\n", offset - 1), xml.lastIndexOf("\r", offset - 1)) + 1;
  const indentation = (offset: number) => {
    const lead = xml.slice(lineStart(offset), offset);
    return /^[\t ]*$/u.test(lead) ? lead : undefined;
  };
  const stepFor = (node: BpmnElement): string => {
    const own = indentation(node.start) ?? "";
    for (const child of children(node)) {
      const lead = indentation(child.start);
      if (lead !== undefined && lead.startsWith(own) && lead.length > own.length) return lead.slice(own.length);
    }
    const parent = parentOf(node);
    if (parent) {
      const outer = indentation(parent.start);
      if (outer !== undefined && own.startsWith(outer) && own.length > outer.length) return own.slice(outer.length);
      return stepFor(parent);
    }
    return "  ";
  };

  function remove(node: BpmnElement, item: string, wholeLine = true) {
    if (deleted.has(node)) return;
    deleted.add(node);
    const after = wholeLine && indentation(node.start) !== undefined ? /^[\t ]*(?:\r\n|\n|\r)/u.exec(xml.slice(node.end)) : undefined;
    edits.push({ start: after ? lineStart(node.start) : node.start, end: node.end + (after ? after[0].length : 0),
      text: "", item, changesElements: true });
  }

  function removeAttribute(node: BpmnElement, field: string, item: string) {
    const span = openingTag(xml, node).values.get(field);
    const key = indexes.get(node) + "." + field;
    if (span && !modifiedReferences.has(key)) {
      modifiedReferences.add(key);
      edits.push({ start: span.attributeStart, end: span.end + 1, text: "", item });
    }
  }

  const scope = (node: BpmnElement | undefined) => scopeAt(file, node);

  const targetNamespace = file.elements[0]?.attributes.targetNamespace;
  function localReference(value: string, node: BpmnElement) {
    const key = value.trim(), split = key.indexOf(":");
    return split === -1 ? key : targetNamespace && scope(node).get("xmlns:" + key.slice(0, split)) === targetNamespace
      ? key.slice(split + 1) : undefined;
  }

  function add(parent: XmlParent, name: string, item: string, render: Insertion["render"], movedElement?: number) {
    const list = insertions.get(parent) ?? [];
    list.push({ name, item, render, ...(movedElement !== undefined && { movedElement }) });
    insertions.set(parent, list);
  }

  function renderChildren(list: readonly Insertion[], indent: string, step: string, prefix: string, suffix = ""): RenderedXml {
    let text = prefix;
    const movedElements: { offset: number; original: number }[] = [];
    for (const [index, child] of list.entries()) {
      if (index && indent) text += newline + indent;
      const rendered = child.render(indent, step);
      if (child.movedElement !== undefined) movedElements.push({ offset: text.length, original: child.movedElement });
      if (typeof rendered === "string") {
        text += rendered;
      } else {
        for (const move of rendered.movedElements) movedElements.push({ ...move, offset: text.length + move.offset });
        text += rendered.text;
      }
    }
    return { text: text + suffix, movedElements };
  }

  function containingXml(parent: XmlParent, depth = 0): BpmnElement {
    if (typeof parent !== "string") return parent;
    const enclosing = parents.get(parent);
    return enclosing && depth < 50 ? containingXml(enclosing, depth + 1) : refuse(parent + ".container");
  }

  function writeTag(
    parent: XmlParent, name: string, namespace: string | undefined, values: Readonly<Record<string, string>>, body = "",
  ) {
    const context = containingXml(parent);
    const inScope = scope(context);
    let declaration: Record<string, string> = {};
    let prefix = "";
    if (namespace) {
      const preferred = context.name.includes(":") ? "xmlns:" + context.name.split(":")[0] : "xmlns";
      let binding = inScope.get(preferred) === namespace ? preferred : [...inScope].find(([, uri]) => uri === namespace)?.[0];
      if (!binding) {
        for (const node of file.elements) {
          binding = Object.keys(node.attributes).find(key => namespaceAttribute(key) && node.attributes[key] === namespace);
          if (binding) break;
        }
        binding ??= "xmlns";
        declaration = { [binding]: namespace };
      }
      if (binding !== "xmlns") prefix = binding.slice(6) + ":";
    } else if (inScope.get("xmlns")) {
      declaration = { xmlns: "" };
    }
    return "<" + prefix + name + attrs({ ...declaration, ...values }) + (body ? ">" + body + "</" + prefix + name + ">" : "/>");
  }

  function modelTag(parent: XmlParent, name: string, values: Readonly<Record<string, string>>, body = "") {
    return writeTag(parent, name, containingXml(parent).namespace, values, body);
  }

  function registerRemoval(node: BpmnElement, item: string) {
    if (removed.has(node)) return;
    removeRoots.set(node, item);
    const stack = [node];
    while (stack.length) {
      const child = stack.pop()!;
      if (child !== node && reparented.has(child)) continue;
      removed.add(child);
      const id = modelIds.get(child);
      if (id) delete items[id];
      for (const [name, value] of Object.entries(child.attributes))
        if (stem(name) === "id") removedIds.add(value);
      stack.push(...children(child));
    }
  }

  function planRemovals() {
    for (const [id, original] of Object.entries(oldItems)) {
      if (items[id] || !ordinary(original)) continue;
      const node = sourceElements.get(id);
      if (!node) refuse(id + ".source");
      // Children of a supported item are included in its deletion, even when
      // they have no independent editing command.
      let outer = parentOf(node);
      while (outer && !reparented.has(outer) && !(modelIds.has(outer) && !items[modelIds.get(outer)!])) outer = parentOf(outer);
      if (outer && !reparented.has(outer)) continue;
      if ("endpoints" in original ? !connectors.has(original.type) : !canAddNode(original.type))
        refuse(id + ".type", undefined, unsupportedType);
      registerRemoval(node, localId(id));
    }

    for (const relation of Object.values(wantedRelations)) {
      for (const end of relation.endpoints) {
        const uses = reverse.get(end.target) ?? [];
        uses.push(relation.id);
        reverse.set(end.target, uses);
      }
    }

    const lost = Object.keys(oldItems).filter(id => !items[id] && ordinary(oldItems[id]!));
    for (const id of lost) {
      for (const use of reverse.get(id) ?? []) {
        const relation = wantedRelations[use]!;
        if (!items[use] || !connectors.has(relation.type)) continue;
        const original = baseline.document.relations[use];
        const node = sourceElements.get(use);
        if (!node || !original || mismatch(original, relation, use)) refuse(use + ".endpoints");
        registerRemoval(node, localId(use));
        lost.push(use);
      }
    }
    return lost;
  }
  const lost = planRemovals();

  function warn(node: BpmnElement, item: string) {
    const seen = new Set<string>();
    const stack = [node];
    const fields: Record<string, readonly [string, string]> = {
      documentation: ["Its documentation will be deleted too.", "Sa documentation sera supprimée aussi."],
      extensionElements: ["Extension elements will be deleted too.", "Des éléments d’extension seront supprimés aussi."],
      extensionAttributes: ["Extension attributes will be deleted too.", "Des attributs d’extension seront supprimés aussi."],
      conditionExpression: ["The condition expression will be deleted too.", "L’expression de condition sera supprimée aussi."],
      transformation: ["The data transformation will be deleted too.", "La transformation des données sera supprimée aussi."],
      assignment: ["A data assignment will be deleted too.", "Une affectation de données sera supprimée aussi."],
    };
    const structural = new Set(["incoming", "outgoing", "flowNodeRef", "sourceRef", "targetRef", "text",
      "BPMNShape", "BPMNEdge", "BPMNLabel", "Bounds", "waypoint"]);
    function report(field: string, detail: readonly [string, string]) {
      if (seen.has(field)) return;
      seen.add(field);
      const [en, fr] = detail;
      warnings.push({ item, field, en, fr });
    }
    while (stack.length) {
      const child = stack.pop()!;
      if (child !== node && reparented.has(child)) continue;
      const field = opaque.has(child) ? "extensionElements" : localName(child);
      const detail = Object.hasOwn(fields, field) ? fields[field] : undefined;
      if (Object.keys(child.attributes).some(name => name.includes(":") &&
          !namespaceAttribute(name) && !["xml", "xsi"].includes(name.split(":")[0]!)))
        report("extensionAttributes", fields.extensionAttributes!);
      if (detail) {
        report(field, detail);
        continue;
      }
      if (child !== node && !structural.has(field) && !canAddNode(title(field)) && !connectors.has(title(field))) {
        report(field, ["Hidden BPMN content will be deleted too.", "Du contenu BPMN masqué sera supprimé aussi."]);
        continue;
      }
      stack.push(...children(child));
    }
  }

  function xmlFor(id: string): XmlParent {
    if (!items[id]) refuse(id + ".target");
    return sourceElements.get(id) ?? id;
  }

  function ownerFor(id: string): XmlParent | undefined {
    const explicit = explicitOwners.get(id);
    if (explicit) return xmlFor(explicit);
    const node = sourceElements.get(id);
    return node && parentOf(node);
  }

  function targetId(id: string) {
    const node = sourceElements.get(id);
    const authored = node ? node.attributes.id : localId(id);
    if (!items[id] || !authored || !isExportableLocalId(authored)) refuse(id + ".id");
    return authored;
  }

  function newId(id: string) {
    const value = targetId(id);
    if (taken.has(value)) refuse(id + ".id", undefined,
      ["This ID is already used in the source file.", "Cet identifiant est déjà utilisé dans le fichier source."]);
    taken.add(value);
    return value;
  }

  function kindOf(parent: XmlParent) {
    return typeof parent === "string" ? items[parent]!.type : title(localName(parent));
  }

  function newAttributes(item: Entity | Relation) {
    const values: Record<string, string> = { id: newId(item.id) };
    for (const [key, value] of Object.entries(item.attributes)) {
      if (key === "text" && item.type === "TextAnnotation" && value.kind === "text") continue;
      if (key === "name" && value.kind === "text" && !["Group", "Association", "TextAnnotation",
        "DataInputAssociation", "DataOutputAssociation"].includes(item.type)) values.name = value.value;
      else if (key === "associationDirection" && item.type === "Association" && value.kind === "enum") values[key] = value.value;
      else if (["dataObjectRef", "dataStoreRef", "categoryValueRef", "messageRef", "itemSubjectRef"].includes(key) &&
        referenceFieldsOf(item.type).has(key) && value.kind === "reference") values[key] = targetId(value.value);
      else if (["triggeredByEvent", "isCollection", "cancelActivity", "isInterrupting", "isImmediate"].includes(key) &&
        value.kind === "boolean") values[key] = String(value.value);
      else refuse(item.id + "." + key);
    }
    if (item.type === "DataObjectReference" && !values.dataObjectRef) refuse(item.id + ".dataObjectRef");
    if (item.type === "DataStoreReference" && !values.dataStoreRef) refuse(item.id + ".dataStoreRef");
    return values;
  }

  function newNode(parent: XmlParent, item: Entity | Relation, values: Record<string, string>) {
    if (item.profile !== BPMN3_PROFILE_ID || items[item.id] !== item) refuse(item.id + ".profile");
    parents.set(item.id, parent);
    newValues.set(item.id, values);
    const name = lower(item.type);
    add(parent, name, item.id, (indent, step) => {
      const children = insertions.get(item.id) ?? [];
      children.sort((a, b) => childOrder(name, a.name) - childOrder(name, b.name));
      if (!children.length) return modelTag(parent, name, values);
      const lead = indent ? indent + step : "";
      const body = renderChildren(children, lead, step, lead ? newline + lead : "", lead ? newline + indent : "");
      const text = modelTag(parent, name, values, body.text);
      const start = text.indexOf(body.text);
      return { text, movedElements: body.movedElements.map(move => ({ ...move, offset: start + move.offset })) };
    });
  }

  function planNewNodes() {
    for (const item of Object.values(items)) {
      if ("endpoints" in item || oldItems[item.id]) continue;
      if (!canAddNode(item.type)) refuse(item.id + ".type", undefined, unsupportedType);
      const parent = ownerFor(item.id);
      if (!parent) refuse(item.id + ".container");
      const artifact = bpmTypeIs(item.type, "Artifact");
      if (!(["Process", "SubProcess", "AdHocSubProcess", "Transaction"].includes(kindOf(parent)) ||
          artifact && kindOf(parent) === "Collaboration")) refuse(item.id + ".container");
      const values = newAttributes(item);
      const label = item.attributes.text;
      if (item.type === "TextAnnotation" && label?.kind === "text")
        add(item.id, "text", item.id, () => modelTag(item.id, "text", {}, escapeText(label.value)));
      if (item.type === "BoundaryEvent") {
        const attachment = Object.values(wantedRelations).find(relation => relation.type === "BorderAttachment" &&
          endpoint(relation, "event") === item.id);
        const host = endpoint(attachment, "activity");
        if (!host || ownerFor(host) !== parent) refuse(item.id + ".attachedToRef");
        values.attachedToRef = targetId(host);
      }
      newNode(parent, item, values);
    }
  }

  function removeMatching(node: BpmnElement, field: string, target: string, item: string) {
    const value = node.attributes[field];
    if (value !== undefined && localReference(value, node) === target) removeAttribute(node, field, item);
    for (const child of childrenNamed(file, node, field)) {
      const text = child.content.filter(part => typeof part === "string").join("");
      if (localReference(text, child) === target) remove(child, item);
    }
  }

  function addReference(parent: XmlParent, field: string, target: string, item: string) {
    add(parent, field, item, () => modelTag(parent, field, {}, escapeText(target)));
  }

  function replaceRefList(node: BpmnElement, field: string, old: readonly string[], next: readonly string[], item: string, asChild: boolean) {
    if (!mismatch(old, next, field)) return;
    const value = node.attributes[field];
    if (!asChild || value !== undefined && next.length <= 1) {
      if (next.length > 1) refuse(item + "." + field);
      if (next[0]) {
        modifiedReferences.add(indexes.get(node) + "." + field);
        edits.push(replaceAttribute(xml, node, field, next[0], item, true));
      }
      else removeAttribute(node, field, item);
      return;
    }
    if (value !== undefined) {
      removeAttribute(node, field, item);
      for (const target of next) addReference(node, field, target, item);
      return;
    }
    const refs = childrenNamed(file, node, field);
    if (refs.length !== old.length) refuse(item + "." + field);
    for (const [index, ref] of refs.entries()) {
      if (ref.content.some(part => typeof part === "number")) refuse(item + "." + field);
      if (next[index] === undefined) remove(ref, item);
      else if (next[index] !== old[index]) {
        modifiedReferences.add(indexes.get(ref) + ".$text");
        edits.push(...replaceBody(file, ref, next[index]!, item));
      }
    }
    for (const target of next.slice(refs.length)) addReference(node, field, target, item);
  }

  function move(node: BpmnElement, parent: XmlParent, item: string, from: number, enclosingRemoval = false) {
    const children = insertions.get(node);
    if (children) {
      writeInsertions(node, children);
      insertions.delete(node);
    }
    const inner = enclosingRemoval ? [] : edits.splice(from);
    if (enclosingRemoval) {
      for (let index = edits.length - 1; index >= 0; index--) {
        const change = edits[index]!;
        if (change.start >= node.start && change.end <= node.end) inner.push(...edits.splice(index, 1));
      }
      inner.sort((a, b) => a.start - b.start || a.end - b.end);
    }
    const context = scope(containingXml(parent)), original = scope(parentOf(node));
    const declarations: Record<string, string> = {};
    for (const [key, value] of original)
      if (context.get(key) !== value && !Object.hasOwn(node.attributes, key)) declarations[key] = value;
    if (!original.has("xmlns") && context.get("xmlns") && !Object.hasOwn(node.attributes, "xmlns")) declarations.xmlns = "";
    if (Object.keys(declarations).length) {
      const { end } = openingTag(xml, node);
      inner.push({ start: end, end, text: attrs(declarations), item });
    }
    const name = localName(node);
    const rendered = spliceSource(xml, inner, refuse, node.start, node.end);
    add(parent, name, item, () => rendered, indexes.get(node)!);
    if (!enclosingRemoval) remove(node, item);
  }

  function under(node: XmlParent | undefined, ancestor: XmlParent) {
    for (let at = node, depth = 0; at !== undefined && depth < file.elements.length; depth++) {
      if (at === ancestor) return true;
      if (typeof at === "string") at = parents.get(at);
      else at = parents.get(modelIds.get(at) ?? "") ?? parentOf(at);
    }
    return false;
  }

  function inCollaboration(id: string, collaboration: BpmnElement) {
    const node = xmlFor(id);
    if (under(node, collaboration)) return true;
    return childrenNamed(file, collaboration, "participant").some(participant => {
      const ref = participant.attributes.processRef;
      const process = ref && byId.get(localReference(ref, participant) ?? "");
      return process && under(node, process);
    });
  }

  function collaborationFor(relation: Relation, previous: BpmnElement | undefined) {
    const ends = relation.endpoints.map(end => end.target);
    const fits = (node: BpmnElement) => ends.every(id => inCollaboration(id, node));
    if (previous && kindOf(previous) === "Collaboration" && fits(previous)) return previous;
    const options = file.elements.filter(node => isBpmnModelElement(node) && !opaque.has(node) &&
      localName(node) === "collaboration" && fits(node));
    if (options.length !== 1) refuse(relation.id + ".container");
    return options[0]!;
  }

  function containerFor(item: Relation, node: BpmnElement | undefined, before: Relation | undefined): XmlParent {
    const old = node && parentOf(node);
    const source = endpoint(item, "source"), target = endpoint(item, "target");
    if (item.type === "DataInputAssociation" || item.type === "DataOutputAssociation") {
      const owner = endpoint(item, "owner");
      if (!owner) refuse(item.id + ".owner");
      const parent = xmlFor(owner);
      const input = item.type === "DataInputAssociation";
      const inside = input ? (target ? [target] : []) : endpoints(item, "source");
      if (inside.some(id => !under(xmlFor(id), parent))) refuse(item.id + "." + (input ? "targetRef" : "sourceRef"));
      return parent;
    }
    if (!source || !target) refuse(item.id + ".endpoints");
    const from = ownerFor(source), to = ownerFor(target);
    if (item.type === "SequenceFlow") {
      if (!from || from !== to || !["Process", "SubProcess", "AdHocSubProcess", "Transaction"].includes(kindOf(from)))
        refuse(item.id + ".container");
      return from;
    }
    if (item.type === "Association") {
      const current = ownerFor(item.id);
      const previousSource = endpoint(before, "source"), previousTarget = endpoint(before, "target");
      const originalParent = (id: string) => {
        const element = sourceElements.get(id);
        return element && parentOf(element);
      };
      if (from && from === to && current === old && previousSource && previousTarget &&
          originalParent(previousSource) === old && originalParent(previousTarget) === old) return from;
      const parent = current ?? (from === to ? from : undefined);
      if (!parent || !["Process", "SubProcess", "AdHocSubProcess", "Transaction", "Collaboration"].includes(kindOf(parent)))
        refuse(item.id + ".container");
      return parent;
    }
    return collaborationFor(item, old);
  }

  function syncContent(item: Relation, container: XmlParent) {
    if (item.type !== "SequenceFlow" && item.type !== "Association") return;
    const id = typeof container === "string" ? container : modelIds.get(container);
    if (!id) refuse(item.id + ".container");
    for (const relation of Object.values(wantedRelations)) {
      if ((relation.type === "Content" || relation.type === "ArtifactContent") && endpoint(relation, "child") === item.id) {
        if (endpoint(relation, "parent") === id) return;
        if (!baseline.document.relations[relation.id] || mismatch(baseline.document.relations[relation.id], relation, relation.id))
          refuse(relation.id + ".container");
        delete wantedRelations[relation.id];
      }
    }
    const ref = relationRef("writer-content-" + localId(item.id));
    if (wantedRelations[ref]) refuse(item.id + ".container");
    wantedRelations[ref] = {
      id: ref, profile: item.profile, type: kindOf(container) === "Collaboration" ? "ArtifactContent" : "Content",
      endpoints: [{ role: "parent", target: id as Entity["id"] }, { role: "child", target: item.id }], attributes: {},
    };
  }

  const sequenceChanges = new Set<string>();
  function planConnectors() {
    for (const item of Object.values(items)) {
      if (!("endpoints" in item) || !connectors.has(item.type)) continue;
      const before = baseline.document.relations[item.id], node = sourceElements.get(item.id);
      const reconnected = before && mismatch(before.endpoints, item.endpoints, item.id);
      const requestedOwner = explicitOwners.get(item.id);
      const moved = requestedOwner && requestedOwner !== (node?.parent === undefined ? undefined : modelIds.get(file.elements[node.parent]!));
      if (before && !reconnected && !moved) continue;
      if (before && (before.type !== item.type || !node)) refuse(item.id + ".type");
      const declaration = connectors.get(item.type)!;
      for (const end of item.endpoints) {
        const slot = declaration.roles.find(role => role.role === end.role);
        const target = items[end.target];
        if (!slot || !target || ("endpoints" in target
          ? !slot.relationTypes?.includes(target.type)
          : slot.entityTypes?.length && !slot.entityTypes.some(type => bpmTypeIs(target.type, type))))
          refuse(item.id + "." + end.role);
      }
      for (const role of declaration.roles) {
        const count = endpoints(item, role.role).length;
        if (count < role.cardinality.min || count > role.cardinality.max) refuse(item.id + "." + role.role);
      }
      changedLinks.add(item.id);
      const parent = containerFor(item, node, before);
      if (item.type === "SequenceFlow" && node && endpoint(before, "source") !== endpoint(item, "source") &&
          childrenNamed(file, node, "conditionExpression").length) {
        const source = items[endpoint(item, "source")!]!;
        if (!bpmTypeIs(source.type, "Activity") && !["ExclusiveGateway", "InclusiveGateway", "ComplexGateway"].includes(source.type))
          refuse(item.id + ".conditionExpression", undefined,
            ["The new source cannot use the existing flow condition.", "La nouvelle source ne peut pas utiliser la condition existante."]);
      }
      parents.set(item.id, parent);
      syncContent(item, parent);
      const data = item.type === "DataInputAssociation" || item.type === "DataOutputAssociation";
      const sources = endpoints(item, "source").map(targetId), targets = endpoints(item, "target").map(targetId);
      if (node) {
        const from = edits.length;
        const oldIds = (role: string) => endpoints(before, role).map(id => sourceElements.get(id)?.attributes.id ?? localId(id));
        replaceRefList(node, "sourceRef", oldIds("source"), sources, item.id, data);
        replaceRefList(node, "targetRef", oldIds("target"), targets, item.id, data);
        if (parent !== parentOf(node) && !reparented.has(node)) move(node, parent, item.id, from);
      } else {
        const values = newAttributes(item);
        if (data) {
          for (const source of sources) addReference(item.id, "sourceRef", source, item.id);
          addReference(item.id, "targetRef", targets[0]!, item.id);
        } else {
          values.sourceRef = sources[0]!;
          values.targetRef = targets[0]!;
        }
        newNode(parent, item, values);
      }
      if (item.type === "SequenceFlow") sequenceChanges.add(item.id);
    }
  }

  function syncSequenceReferences() {
    for (const id of lost) {
      if (oldItems[id]?.type === "SequenceFlow") sequenceChanges.add(id);
      if (baseline.document.relations[id]) delete wantedRelations[id];
    }
    for (const id of sequenceChanges) {
      const before = baseline.document.relations[id], after = items[id] as Relation | undefined;
      const sourceElement = sourceElements.get(id);
      const key = sourceElement ? sourceElement.attributes.id : localId(id);
      if (!key) continue;
      for (const [role, field] of [["source", "outgoing"], ["target", "incoming"]] as const) {
        const original = endpoint(before, role), wanted = endpoint(after, role);
        if (original === wanted) continue;
        const node = original && sourceElements.get(original);
        if (node && !removed.has(node)) removeMatching(node, field, key, id);
        if (wanted) addReference(xmlFor(wanted), field, targetId(id), id);
      }
    }
  }

  function syncDerivedReferences(type: "DefaultFlow" | "LaneMember") {
    const ownerRole = type === "DefaultFlow" ? "owner" : "lane";
    const targetRole = type === "DefaultFlow" ? "flow" : "member";
    const field = type === "DefaultFlow" ? "default" : "flowNodeRef";
    const key = (relation: Relation) => JSON.stringify([endpoint(relation, ownerRole), endpoint(relation, targetRole)]);
    const before = new Map(Object.values(baseline.document.relations).filter(r => r.type === type).map(r => [key(r), r]));
    const after = new Map<string, Relation>();
    for (const relation of Object.values(wantedRelations)) {
      if (relation.type !== type) continue;
      const owner = endpoint(relation, ownerRole), target = endpoint(relation, targetRole);
      if (!owner || !target) refuse(relation.id + "." + field);
      const sourceChanged = type === "DefaultFlow" && sequenceChanges.has(target) &&
        endpoint(items[target] as Relation | undefined, "source") !== owner;
      if ((!items[owner] && oldItems[owner]) || (!items[target] && oldItems[target]) || (sourceChanged && before.has(key(relation)))) {
        delete wantedRelations[relation.id];
        continue;
      }
      if (after.has(key(relation)) && !before.has(key(relation))) refuse(relation.id + "." + field);
      after.set(key(relation), relation);
    }
    const replacedDefaults = new Set(type === "DefaultFlow" ? [...after.values()].map(relation => endpoint(relation, ownerRole)) : []);
    for (const [pair, relation] of before) {
      if (after.has(pair)) continue;
      const owner = endpoint(relation, ownerRole)!, target = endpoint(relation, targetRole)!;
      const node = sourceElements.get(owner);
      if (node && !removed.has(node) && !replacedDefaults.has(owner)) {
        removeMatching(node, field, sourceElements.get(target)?.attributes.id ?? localId(target), relation.id);
      }
    }
    const usedOwners = new Set<string>();
    for (const [pair, relation] of after) {
      const owner = endpoint(relation, ownerRole)!, target = endpoint(relation, targetRole)!;
      if (type === "DefaultFlow" && usedOwners.has(owner) && !before.has(pair)) refuse(owner + ".default");
      usedOwners.add(owner);
      if (before.has(pair)) continue;
      const parent = xmlFor(owner), ref = targetId(target);
      if (type === "LaneMember") {
        if (kindOf(parent) !== "Lane") refuse(owner + ".flowNodeRef");
        let container: XmlParent | undefined = containingXml(parent);
        while (container && !["Process", "SubProcess", "Transaction", "AdHocSubProcess"].includes(kindOf(container)))
          container = parentOf(containingXml(container));
        if (container !== ownerFor(target)) refuse(owner + ".flowNodeRef");
        const old = [...before.values()].filter(other => endpoint(other, ownerRole) === owner && !after.has(key(other)));
        const count = [...after.values()].filter(other => endpoint(other, ownerRole) === owner && !before.has(key(other))).length;
        // Replace the original lexical reference for a single member change.
        const original = typeof parent !== "string" && old.length === 1 && count === 1
          ? childrenNamed(file, parent, field).find(child =>
            localReference(child.content.filter(part => typeof part === "string").join(""), child) ===
              sourceElements.get(endpoint(old[0]!, targetRole)!)?.attributes.id)
          : undefined;
        if (original && deleted.has(original)) {
          deleted.delete(original);
          const at = edits.findIndex(edit => edit.changesElements && edit.start <= original.start && edit.end >= original.end);
          if (at >= 0) edits.splice(at, 1);
          edits.push(...replaceBody(file, original, ref, relation.id));
          modifiedReferences.add(indexes.get(original) + ".$text");
        } else addReference(parent, field, ref, relation.id);
      } else {
        const flow = items[target] as Relation | undefined;
        if (flow?.type !== "SequenceFlow" || endpoint(flow, "source") !== owner ||
          sourceElements.get(target) && childrenNamed(file, sourceElements.get(target), "conditionExpression").length)
          refuse(owner + ".default");
        if (typeof parent === "string") {
          const values = newValues.get(parent);
          if (!values) refuse(owner + ".default");
          values.default = ref;
        } else {
          modifiedReferences.add(indexes.get(parent) + ".default");
          edits.push(replaceAttribute(xml, parent, "default", ref, relation.id));
        }
      }
    }
  }
  function syncBoundaryAttachments() {
    const attachments = new Map<string, Relation>();
    for (const relation of Object.values(wantedRelations)) {
      if (relation.type !== "BorderAttachment") continue;
      const event = endpoint(relation, "event");
      if (!event || attachments.has(event)) refuse(relation.id + ".attachedToRef");
      attachments.set(event, relation);
    }
    for (const relation of Object.values(baseline.document.relations)) {
      if (relation.type !== "BorderAttachment") continue;
      const event = endpoint(relation, "event")!;
      if (!items[event]) continue;
      const before = endpoint(relation, "activity"), after = endpoint(attachments.get(event), "activity");
      if (before === after) continue;
      const node = sourceElements.get(event);
      if (!after || !node || !items[after] || !bpmTypeIs(items[after]!.type, "Activity") || ownerFor(event) !== ownerFor(after))
        refuse(localId(event) + ".attachedToRef", undefined, requiredReference);
      modifiedReferences.add(indexes.get(node) + ".attachedToRef");
      edits.push(replaceAttribute(xml, node, "attachedToRef", targetId(after), event + ".attachedToRef", true));
    }
  }

  function pruneDeletedContent() {
    for (const [id, relation] of Object.entries(wantedRelations)) {
      if (!derived.has(relation.type)) continue;
      const missing = relation.endpoints.find(end => !items[end.target]);
      if (!missing) continue;
      if (!oldItems[missing.target]) refuse(id + "." + missing.role);
      if (relation.type === "BorderAttachment" && items[endpoint(relation, "event")!])
        refuse(localId(endpoint(relation, "event")!) + ".attachedToRef", undefined, requiredReference);
      if (relation.type === "Content" || relation.type === "ArtifactContent") {
        if (items[endpoint(relation, "child")!]) refuse(id + ".container");
        delete wantedRelations[id];
      } else if (relation.type === "BorderAttachment") delete wantedRelations[id];
    }

    for (const [node, name] of removeRoots) {
      if (parentOf(node) && removed.has(parentOf(node)!)) continue;
      warn(node, name);
      remove(node, name);
    }
  }

  function planDiagrams() {
    const newViews = { ...project.views };
    const originalViews = Object.values(baseline.views);
    const planes = file.elements.filter(node => localName(node) === "BPMNPlane" &&
      vocabulary({ ...node, localName: "BPMNPlane" }) && !opaque.has(node));
    function fitsPlane(plane: BpmnElement, target: string) {
      const subject = plane.attributes.bpmnElement;
      if (!subject) return true;
      const owner = byId.get(localReference(subject, plane) ?? "");
      return owner !== undefined && (under(xmlFor(target), owner) || kindOf(owner) === "Collaboration" && inCollaboration(target, owner));
    }

    // Reconnecting into a different process also moves its authored DI when the
    // destination plane is unambiguous. Preserve the edge ID, label and style.
    const edgeMoves = new Map<OccurrenceRef, { from: number; to: number; node: BpmnElement; original: RelationOccurrence }>();
    const movedDiIds = new Map<string, number>();
    for (const [index, diagram] of file.diagrams.entries()) {
      const plane = planes[index], original = originalViews[index]!;
      if (!plane) continue;
      for (const placement of diagram.occurrences) {
        const id = occurrenceRef("di-" + placement.element);
        const edge = original.relationOccurrences[id];
        if (!edge || !changedLinks.has(edge.relation) || fitsPlane(plane, edge.relation)) continue;
        const from = newViews[original.viewId];
        if (!from) refuse(original.viewId);
        const requested = from.relationOccurrences[id];
        const candidates = planes.flatMap((other, at) => at !== index && fitsPlane(other, edge.relation) ? [at] : []);
        const explicit = candidates.filter(at => newViews[originalViews[at]!.viewId]?.relationOccurrences[id]?.relation === edge.relation);
        if (!requested && explicit.length === 0) continue;
        const destinations = explicit.length ? explicit : candidates;
        if (destinations.length !== 1) refuse(id + ".BPMNPlane");
        const destination = destinations[0]!;
        const target = newViews[originalViews[destination]!.viewId];
        if (!target) refuse(originalViews[destination]!.viewId);
        const selected = target.relationOccurrences[id] ?? requested;
        if (!selected || selected.relation !== edge.relation) refuse(id + ".relation");
        const remaining = { ...from.relationOccurrences };
        delete remaining[id];
        newViews[from.viewId] = { ...from, relationOccurrences: remaining };
        newViews[target.viewId] = { ...target, relationOccurrences: { ...target.relationOccurrences, [id]: selected } };
        const node = file.elements[placement.element]!;
        edgeMoves.set(id, { from: index, to: destination, node, original: edge });
        if (node.attributes.id) movedDiIds.set(node.attributes.id, destination);
      }
    }

    const placed = new Set<string>();
    for (const [index, diagram] of file.diagrams.entries()) {
      const oldView = originalViews[index]!;
      const view = newViews[oldView.viewId];
      if (!view) refuse(oldView.viewId);
      const realPlane = planes[index];
      const entities = { ...view.entityOccurrences }, relations = { ...view.relationOccurrences };
      const original = { ...oldView.entityOccurrences, ...oldView.relationOccurrences };
      const wanted = { ...entities, ...relations };
      const diElements = new Map<OccurrenceRef, BpmnElement>();
      const addedDiIds = new Map<OccurrenceRef, string>();
      const placementsByItem = new Map<string, OccurrenceRef>();
      for (const occurrence of diagram.occurrences) {
        const node = file.elements[occurrence.element]!;
        const id = occurrenceRef("di-" + occurrence.element);
        if (edgeMoves.get(id)?.from === index) continue;
        const current = wanted[id], previous = original[id];
        const semantic = occurrence.semantic && localReference(occurrence.semantic, node);
        if (semantic && removedIds.has(semantic) || previous && !current) {
          registerRemoval(node, node.attributes.id ?? semantic ?? id);
          warn(node, node.attributes.id ?? semantic ?? id);
          remove(node, id);
          delete entities[id];
          delete relations[id];
        } else {
          diElements.set(id, node);
          const target = current && ("entity" in current ? current.entity : current.relation);
          if (target && !placementsByItem.has(target)) placementsByItem.set(target, id);
        }
      }
      for (const [id, move] of edgeMoves) {
        if (move.to !== index) continue;
        original[id] = move.original;
        diElements.set(id, move.node);
        if (!placementsByItem.has(move.original.relation)) placementsByItem.set(move.original.relation, id);
      }

      function checkPlane(target: string, id: string) {
        if (!realPlane || !fitsPlane(realPlane, target)) refuse(id + ".BPMNPlane");
        return realPlane;
      }

      function xmlBounds(parent: BpmnElement, box: Rect, item: string, label = false) {
        for (const [name, value] of Object.entries(box)) {
          try { checkBpmnMetric(name, value, label); }
          catch (error) { refuse(item + ".Bounds." + name, error); }
        }
        return writeTag(parent, "Bounds", parent.namespace ? dcNamespace : undefined,
          { x: String(box.x), y: String(box.y), width: String(box.width), height: String(box.height) });
      }

      for (const [id, placement] of Object.entries({ ...entities, ...relations })) {
        if (original[id]) continue;
        const shape = "entity" in placement;
        const target = shape ? placement.entity : placement.relation;
        const item = items[target];
        if (!item || !(shape ? canAddNode(item.type) : connectors.has(item.type))) refuse(id + ".type", undefined, unsupportedType);
        const container = checkPlane(target, id);
        const ref = targetId(target);
        placed.add(target);
        let diId = ref + "_di";
        for (let sequence = 2; taken.has(diId); sequence++) diId = ref + "_di_" + sequence;
        taken.add(diId);
        placementIds.set(diId, placement.id);
        addedDiIds.set(placement.id, diId);
        if (!placementsByItem.has(target)) placementsByItem.set(target, placement.id);
        const name = shape ? "BPMNShape" : "BPMNEdge";
        add(container, name, id, (indent, step) => {
          const values: Record<string, string> = { id: diId, bpmnElement: ref };
          const geometry: string[] = [];
          if (shape) {
            geometry.push(xmlBounds(container, placement.geometry, id));
            if (placement.expanded !== undefined) values.isExpanded = String(placement.expanded);
            if (placement.orientation !== undefined) values.isHorizontal = String(placement.orientation === "horizontal");
          } else {
            if (!placement.waypoints || placement.waypoints.length < 2) refuse(id + ".waypoints");
            for (const { x, y } of placement.waypoints) {
              try { checkBpmnMetric("x", x); checkBpmnMetric("y", y); }
              catch (error) { refuse(id + ".waypoints", error); }
              geometry.push(writeTag(container, "waypoint", container.namespace ? pathNamespace : undefined, { x: String(x), y: String(y) }));
            }
          }
          if (placement.labelBounds)
            geometry.push(writeTag(container, "BPMNLabel", container.namespace, {}, xmlBounds(container, placement.labelBounds, id, true)));
          const body = indent ? newline + indent + step + geometry.join(newline + indent + step) + newline + indent : geometry.join("");
          return writeTag(container, name, container.namespace, values, body);
        });
      }

      for (const [id, occurrence] of Object.entries(relations)) {
        const relation = wantedRelations[occurrence.relation];
        if (!relation) continue;
        const edgeMove = edgeMoves.get(occurrence.id);
        const old = edgeMove?.original ?? oldView.relationOccurrences[id];
        const node = diElements.get(occurrence.id);
        const changed = changedLinks.has(relation.id);
        if (node && changed) {
          const plane = checkPlane(relation.id, id);
          const from = edits.length;
          for (const [role, field] of [["source", "sourceElement"], ["target", "targetElement"]] as const) {
            if (!node.attributes[field]) continue;
            const previous = endpoint(baseline.document.relations[relation.id], role);
            const next = endpoint(relation, role);
            if (previous === next && !edgeMove) continue;
            const placement = next && placementsByItem.get(next), di = placement && diElements.get(placement);
            const target = di && di.attributes.id || (placement ? addedDiIds.get(placement) : undefined);
            if (!target) removeAttribute(node, field, id);
            else edits.push(replaceAttribute(xml, node, field, target, id, true));
            modifiedReferences.add(indexes.get(node) + "." + field);
          }
          if (edgeMove) move(node, plane, id, from);
        }
        if (!old || !(changed || old.endpoints.some(end => !entities[end.occurrence] && !relations[end.occurrence]))) continue;
        const ends = relation.endpoints.flatMap(end => {
          const occurrence = placementsByItem.get(end.target);
          return occurrence ? [{ role: end.role, occurrence }] : [];
        });
        if (mismatch(orderedEnds(occurrence.endpoints), orderedEnds(old.endpoints), id) &&
            mismatch(orderedEnds(occurrence.endpoints), orderedEnds(ends), id)) refuse(id + ".endpoints");
        relations[id] = { ...occurrence, endpoints: ends };
      }
      for (const node of diElements.values()) {
        if (removed.has(node)) continue;
        for (const field of ["sourceElement", "targetElement"]) {
          const value = node.attributes[field];
          const destination = value && movedDiIds.get(localReference(value, node) ?? "");
          if (typeof destination === "number" && destination !== index && !modifiedReferences.has(indexes.get(node) + "." + field))
            refuse((node.attributes.id ?? node.name) + "." + field);
        }
      }
      newViews[view.viewId] = { ...view, entityOccurrences: entities, relationOccurrences: relations };
    }
    for (const item of Object.values(items)) {
      if (!oldItems[item.id] && ordinary(item) && !placed.has(item.id)) refuse(item.id + ".placement", undefined, missingPlacement);
    }
    return newViews;
  }

  function removeDanglingReferences() {
    const optionalAttributes = new Set(["default", "sourceElement", "targetElement", "categoryValueRef", "itemSubjectRef",
      "messageRef", "partitionElementRef", "processRef", "definitionalCollaborationRef"]);
    const optionalChildren = new Set(["incoming", "outgoing", "flowNodeRef", "boundaryEventRefs", "supports"]);
    const targetsRemoved = (value: string, node: BpmnElement) =>
      value.trim().split(/\s+/u).some(part => removedIds.has(localReference(part, node) ?? ""));
    function clearModeledReference(node: BpmnElement, field: string) {
      const id = modelIds.get(node), item = id && items[id];
      const value = item && item.attributes[field];
      if (!item || !value) return;
      const lost = (value: AttributeValue) => value.kind === "reference" && oldItems[value.value] && !items[value.value];
      if (value.kind !== "collection" && !lost(value)) return;
      const attributes = { ...item.attributes };
      if (value.kind === "collection") {
        const kept = value.items.filter(entry => !lost(entry));
        if (kept.length) attributes[field] = { ...value, items: kept };
        else delete attributes[field];
      } else delete attributes[field];
      const next = { ...item, attributes };
      items[item.id] = next;
      if ("endpoints" in next) wantedRelations[next.id] = next;
    }
    if (removedIds.size) {
      for (const [index, node] of file.elements.entries()) {
        if (removed.has(node) || deleted.has(node)) continue;
        const id = node.attributes.id ?? node.name;
        const isOpaque = opaque.has(node);
        const model = !isOpaque && isBpmnModelElement(node);
        const parent = parentOf(node);
        const type = modelIds.get(node);
        const record = type && oldItems[type];
        const fields = model ? referenceFieldsOf(record ? record.type : title(localName(node))) : undefined;
        for (const [name, value] of Object.entries(node.attributes)) {
          if (stem(name) === "id" || namespaceAttribute(name) || modifiedReferences.has(index + "." + name)) continue;
          if ((!isOpaque && !fields?.has(name) && !["bpmnElement", "sourceElement", "targetElement"].includes(name)) ||
            !targetsRemoved(value, node)) continue;
          if (isOpaque || !optionalAttributes.has(name) || value.trim().split(/\s+/u).length !== 1)
            refuse(id + "." + name, undefined, requiredReference);
          removeAttribute(node, name, id);
          clearModeledReference(node, name);
        }
        if (modifiedReferences.has(index + ".$text") || !parent || node.content.some(part => typeof part === "number")) continue;
        const field = localName(node);
        if (!isOpaque && !(model && referenceFieldsOf(title(localName(parent))).has(field))) continue;
        const value = node.content.join("").trim();
        if (!targetsRemoved(value, node)) continue;
        const item = (parent.attributes.id ?? parent.name) + "." + field;
        if (!model || !optionalChildren.has(field)) refuse(item, undefined, requiredReference);
        remove(node, item);
        clearModeledReference(parent, field);
      }
    }
  }

  function writeInsertions(node: BpmnElement, additions: Insertion[]) {
    const tag = openingTag(xml, node);
    const existing = children(node);
    const parentName = localName(node);
    const groups = new Map<BpmnElement | undefined, Insertion[]>();
    for (const addition of additions.sort((a, b) => childOrder(parentName, a.name) - childOrder(parentName, b.name))) {
      const rank = childOrder(parentName, addition.name);
      const next = existing.find(child => isBpmnModelElement(child) && !opaque.has(child) && childOrder(parentName, localName(child)) > rank);
      const list = groups.get(next) ?? [];
      list.push(addition);
      groups.set(next, list);
    }
    for (const [next, list] of groups) {
      const item = list[0]!.item;
      const step = stepFor(node);
      if (tag.selfClosing) {
        const lead = indentation(node.start);
        const indent = lead === undefined || node.start === 0 ? "" : lead + step;
        const body = renderChildren(list, indent, step, indent ? ">" + newline + indent : ">",
          (indent ? newline + lead : "") + "</" + node.name + ">");
        edits.push({ start: tag.after - 2, end: tag.after, ...body, item, changesElements: true });
      } else {
        const offset = next?.start ?? xml.lastIndexOf("</", node.end - 1);
        const leading = indentation(offset);
        const indent = leading === undefined ? "" : next ? leading : leading + step;
        const body = renderChildren(list, indent, step, indent, leading === undefined ? "" : newline);
        const start = leading === undefined ? offset : lineStart(offset);
        edits.push({ start, end: start, ...body, item, changesElements: true });
      }
    }
  }

  for (const { id, owner } of reparented.values()) {
    const parent = xmlFor(owner);
    if (!["Process", "SubProcess", "AdHocSubProcess", "Transaction"].includes(kindOf(parent)) &&
        !(kindOf(parent) === "Collaboration" && bpmTypeIs(items[id]!.type, "Artifact")))
      refuse(id + ".container");
    parents.set(id, parent);
  }
  planNewNodes();
  planConnectors();
  syncSequenceReferences();
  syncDerivedReferences("DefaultFlow");
  syncDerivedReferences("LaneMember");
  syncBoundaryAttachments();
  pruneDeletedContent();
  const newViews = planDiagrams();
  removeDanglingReferences();
  for (const [node, { id, owner }] of reparented) move(node, xmlFor(owner), id, 0, true);
  for (const [node, additions] of insertions) {
    if (typeof node !== "string") writeInsertions(node, additions);
  }

  function identities(after: BpmnFile) {
    const byOffset = elementIdentities(file, after, edits);
    const moved = new Map<number, number>();
    const originals = new Map<number, number>();
    let delta = 0;
    for (const edit of edits) {
      for (const move of edit.movedElements ?? []) originals.set(edit.start + delta + move.offset, move.original);
      delta += edit.text.length - (edit.end - edit.start);
    }
    function mapChildren(previous: number, next: number) {
      moved.set(next, previous);
      const old = children(file.elements[previous]!);
      const groups = new Map<string, BpmnElement[]>();
      for (const child of old) {
        const peers = groups.get(child.name) ?? [];
        peers.push(child);
        groups.set(child.name, peers);
      }
      for (const child of after.elements[next]!.content) {
        if (typeof child !== "number") continue;
        const previous = groups.get(after.elements[child]!.name)?.shift();
        if (previous) mapChildren(indexes.get(previous)!, child);
      }
    }
    for (const [index, node] of after.elements.entries()) {
      const previous = originals.get(node.start);
      if (previous !== undefined) mapChildren(previous, index);
    }
    return (index: number) => moved.get(index) ?? byOffset(index);
  }

  const wanted = {
    ...project, document: { ...project.document,
      entities: Object.fromEntries(Object.keys(project.document.entities).flatMap(id => items[id] ? [[id, items[id] as Entity]] : [])),
      relations: wantedRelations,
    }, views: newViews,
  };
  return { edits, wanted, warnings, placementIds, identities };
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

function content(project: BpmnProject, structural = false) {
  const attachment = bpmnAttachment(project);
  const { documentId, revision: _, extensions, ...document } = project.document;
  const views = Object.fromEntries(Object.entries(project.views).map(([key, view]) => {
    const { revision: _revision, semanticDocumentId, ...rest } = view;
    const relationOccurrences = structural ? Object.fromEntries(Object.entries(rest.relationOccurrences).map(([id, item]) =>
      [id, { ...item, endpoints: orderedEnds(item.endpoints) }])) : rest.relationOccurrences;
    return [key, { ...rest, relationOccurrences, semanticDocumentId: semanticDocumentId === documentId ? undefined : semanticDocumentId }];
  }));
  const owned: Record<string, Omit<Relation, "id">[]> = {};
  const relations = structural ? Object.fromEntries(Object.entries(document.relations).flatMap(([ref, relation]) => {
    const { id, ...value } = { ...relation, endpoints: orderedEnds(relation.endpoints) };
    if (!derived.has(relation.type)) return [[ref, { ...value, id }]];
    const key = JSON.stringify([relation.type, value.endpoints]);
    (owned[key] ??= []).push(value);
    return [];
  })) : document.relations;
  return { document: { ...document, relations, extensions: extensions.filter(extension => extension !== attachment) }, views, owned };
}

function orderedEnds<T extends { readonly role: string }>(values: readonly T[]): T[] {
  return [...values].sort((a, b) => a.role < b.role ? -1 : a.role === b.role ? 0 : 1);
}

function spliceSource(source: string, edits: readonly Replacement[], refuse: Refuse, start = 0, end = source.length) {
  let offset = start;
  const pieces: string[] = [];
  for (const edit of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (edit.start < offset || edit.end > end) refuse(edit.item);
    pieces.push(source.slice(offset, edit.start), edit.text);
    offset = edit.end;
  }
  pieces.push(source.slice(offset, end));
  return pieces.join("");
}

function hasStructuralChanges(before: BpmnProject, after: BpmnProject) {
  const keys = (a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>) =>
    Object.keys(a).length !== Object.keys(b).length || Object.keys(a).some(id => !Object.hasOwn(b, id));
  return keys(before.document.entities, after.document.entities) ||
    keys(before.document.relations, after.document.relations) ||
    Object.values(before.document.relations).some(relation =>
      mismatch(relation.endpoints, after.document.relations[relation.id]?.endpoints, relation.id)) ||
    Object.values(before.views).some(original => {
      const view = after.views[original.viewId];
      return view && (keys(original.entityOccurrences, view.entityOccurrences) || keys(original.relationOccurrences, view.relationOccurrences));
    });
}

const modelNamespace = "http://www.omg.org/spec/BPMN/20100524/MODEL";

/**
 * I.Export, I.Prefix, I.RoundTrip, F.bpmn.Definitions.id, F.bpmn.Definitions.targetNamespace,
 * F.bpmn.Definitions.exporter, F.bpmn.Definitions.rootElement, F.bpmn.Definitions.BPMNDiagram,
 * F.bpmn.BaseElement.id, F.di.Diagram.id, F.di.DiagramElement.id,
 * F.bpmndi.BPMNDiagram.BPMNPlane, F.bpmndi.BPMNPlane.bpmnElement.
 */
export function newBpmnProject(): BpmnProject {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="${modelNamespace}"
  xmlns:bpmndi="${diNamespace}"
  xmlns:dc="${dcNamespace}"
  xmlns:di="${pathNamespace}"
  id="Definitions_1" targetNamespace="urn:sentropic:design-system:bpmn" exporter="Sentropic Design System">
  <bpmn:process id="Process_1"/>
  <bpmndi:BPMNDiagram id="Diagram_1">
    <bpmndi:BPMNPlane id="Plane_1" bpmnElement="Process_1"/>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
`;
  return createBpmnProject(readBpmn(xml));
}

function insertDrawingChildren(file: BpmnFile, parent: BpmnElement, item: string,
  render: (indent: string, newline: string) => string, before?: BpmnElement): Replacement {
  const { xml } = file;
  const newline = xml.match(/\r\n|\n|\r/u)?.[0] ?? "\n";
  const lineStart = (offset: number) => Math.max(xml.lastIndexOf("\n", offset - 1), xml.lastIndexOf("\r", offset - 1)) + 1;
  const indentOf = (offset: number) => {
    const lead = xml.slice(lineStart(offset), offset);
    return /^[\t ]*$/u.test(lead) ? lead : undefined;
  };
  const tag = openingTag(xml, parent), outer = indentOf(parent.start);
  const offset = before?.start ?? (tag.selfClosing ? tag.after - 2 : xml.lastIndexOf("</", parent.end - 1));
  const leading = tag.selfClosing ? outer : indentOf(offset);
  const indent = leading === undefined ? "" : before ? leading : (outer ?? leading) + "  ";
  const children = render(indent, newline);
  if (tag.selfClosing) return {
    start: offset, end: tag.after, item, changesElements: true,
    text: ">" + (indent ? newline + indent + children + newline + outer : children) + "</" + parent.name + ">",
  };
  return leading === undefined
    ? { start: offset, end: offset, text: children, item, changesElements: true }
    : { start: lineStart(offset), end: lineStart(offset),
      text: indent + children + newline, item, changesElements: true };
}

/**
 * Materialize just the missing DI. Layout comes from the opening view,
 * including its automatic routing, before the camera applies a scale.
 * I.RoundTrip, I.Prefix, V.ExactBoxes, V.ExactRoutes, V.PlaneCollision,
 * F.bpmn.BaseElement.id, F.di.Diagram.id, F.di.DiagramElement.id,
 * F.bpmn.Definitions.BPMNDiagram, F.bpmndi.BPMNDiagram.BPMNPlane, F.bpmndi.BPMNPlane.bpmnElement,
 * F.bpmndi.BPMNShape.bpmnElement, F.bpmndi.BPMNShape.isExpanded, F.bpmndi.BPMNShape.isHorizontal,
 * F.dc.Bounds.x, F.dc.Bounds.y, F.dc.Bounds.width, F.dc.Bounds.height,
 * F.bpmndi.BPMNEdge.bpmnElement, F.di.Edge.waypoint, F.dc.Point.x, F.dc.Point.y.
 */
function addMissingDrawings(file: BpmnFile, options: BpmnWriteOptions, refuse: Refuse,
  mode: { readonly planesOnly?: true; readonly opening?: BpmnFile } = {}) {
  type Geometry = Pick<BpmnOccurrence, "bounds" | "waypoints"> & {
    readonly orientation?: BpmnOccurrence["orientation"];
    readonly expanded?: BpmnOccurrence["expanded"];
  };
  const edits: Replacement[] = [];
  const root = file.elements[0]!;
  const byKey = new Map<string, BpmnElement>();
  const used = new Set<string>();
  const assigned = new Map<BpmnElement, string>();
  for (const element of file.elements) {
    if (element.attributes.id && !byKey.has(element.attributes.id)) byKey.set(element.attributes.id, element);
    for (const [name, value] of Object.entries(element.attributes)) {
      if (stem(name).toLowerCase() === "id") used.add(value);
    }
  }
  for (const [index, element] of file.elements.entries()) {
    if (element.attributes.id || !isBpmnModelElement(element)) continue;
    let key = "_anon_" + index;
    while (byKey.has(key)) key += "_";
    byKey.set(key, element);
  }
  const unique = (base: string) => {
    let id = base;
    for (let n = 2; used.has(id); n++) id = base + "_" + n;
    used.add(id);
    return id;
  };
  const identify = (element: BpmnElement, key: string) => {
    const known = element.attributes.id || assigned.get(element);
    if (known) return known;
    const id = unique(key);
    assigned.set(element, id);
    edits.push(replaceAttribute(file.xml, element, "id", id, id));
    return id;
  };
  function renderTag(context: ReadonlyMap<string, string>, name: string, namespace: string, values: Record<string, string>, body = "") {
    const binding = [...context].find(([key, uri]) => key !== "xmlns" && uri === namespace)?.[0];
    const base = namespace === diNamespace ? "bpmndi" : namespace === dcNamespace ? "dc" : "di";
    let prefix = binding?.slice(6) ?? base;
    if (!binding) for (let n = 2; context.has("xmlns:" + prefix); n++) prefix = base + "_" + n;
    const qualified = prefix + ":" + name;
    return "<" + qualified + attrs(binding ? values : { ["xmlns:" + prefix]: namespace, ...values }) +
      (body ? ">" + body + "</" + qualified + ">" : "/>");
  }
  const diagBodies: ((indent: string, newline: string) => string)[] = [];
  const replacements = new Map<number, Map<number, Geometry>>();
  const additions = new Map<number, { semantic: string; geometry: Geometry }[]>();
  const viewAt = bpmnDrawingReader(file);
  const openingAt = mode.opening && mode.opening !== file ? bpmnDrawingReader(mode.opening) : viewAt;
  let addedElements = 0;
  for (const [index, diagram] of file.diagrams.entries()) {
    const plane = diagram.planeElement === undefined ? undefined : file.elements[diagram.planeElement];
    const subjectIndex = diagram.subjectElement;
    if ((!plane && subjectIndex === undefined) || (plane && mode.planesOnly)) continue;
    if (!plane && root.namespace && !root.attributes.targetNamespace)
      refuse("definitions.targetNamespace", undefined, missingTargetNamespace);
    const bindings = scopeAt(file, plane ?? root);
    const render = (context: ReadonlyMap<string, string>, geometry: Geometry) => {
      const positions = (coordinates: Record<string, number>) => Object.fromEntries(Object.entries(coordinates).map(([name, value]) => {
        try { checkBpmnMetric(name, value); }
        catch (error) { refuse("layout." + name, error); }
        return [name, String(value)];
      }));
      return geometry.bounds ? [renderTag(context, "Bounds", dcNamespace, positions({ ...geometry.bounds }))] :
        geometry.waypoints.map(point => renderTag(context, "waypoint", pathNamespace, positions({ ...point })));
    };
    const entries: ((indent: string, newline: string) => string)[] = [];
    const changes = new Map<number, Geometry>();
    const newPlaces: { semantic: string; geometry: Geometry }[] = [];
    if (!mode.planesOnly) {
      const view = viewAt(index);
      const occurrence = new Map(diagram.occurrences.map(item => [item.key, item]));
      const cards = view.graph.cards.filter(card => !view.positions.boxes.has(card.id) && (occurrence.has(card.id) || byKey.has(card.id)));
      const links = [...view.graph.links, ...view.positions.drawingLinks]
        .filter(link => !view.positions.routes.has(link.id) && (occurrence.has(link.id) || byKey.has(link.id)));
      if (cards.length || links.length) {
        const viewOptions = { title: "", prefix: "bpmn-save-", ...(options.locale && { locale: options.locale }) };
        const opening = openingAt(index);
        const layout = (opening.graph.cards.length === view.graph.cards.length && opening.graph.links.length === view.graph.links.length &&
          opening.graph.cards.every((card, i) => card.id === view.graph.cards[i]?.id) &&
          opening.graph.links.every((link, i) => link.id === view.graph.links[i]?.id)) ? opening : view;
        const opened = drawing(layout, viewOptions).facts;
        const boxes = new Map(opened.boxes.map(box => [box.id, box]));
        const routes = new Map(opened.links.map(link => [link.id, link]));
        // The opening view folds authored closed sub-processes. Only use the
        // expanded view for missing children and links hidden by those folds.
        if (view.closed.length && (cards.some(card => !boxes.has(card.id)) ||
            links.some(link => routes.get(link.id)?.from !== link.from || routes.get(link.id)?.to !== link.to))) {
          const unfolded = drawing(layout, { ...viewOptions, collapsed: [] }).facts;
          for (const box of unfolded.boxes) if (!boxes.has(box.id)) boxes.set(box.id, box);
          const ends = new Map(links.map(link => [link.id, link]));
          for (const link of unfolded.links) {
            const original = ends.get(link.id), kept = routes.get(link.id);
            if (original && (kept?.from !== original.from || kept?.to !== original.to)) routes.set(link.id, link);
          }
        }
        const closed = new Set(view.closed);
        const toFile = (point: Vec) => ({ x: point.x / BPMN_FILE_SCALE, y: point.y / BPMN_FILE_SCALE });
        function place(key: string, geometry: Geometry) {
          const prior = occurrence.get(key);
          if (prior) {
            const node = file.elements[prior.element]!;
            const label = childrenNamed(file, node, "BPMNLabel")[0];
            const context = scopeAt(file, node);
            const existing = childrenNamed(file, node, "waypoint")[0];
            const first = geometry.waypoints[0];
            if (existing && first) {
              for (const axis of ["x", "y"] as const) {
                checkBpmnMetric(axis, first[axis]);
                edits.push(replaceAttribute(file.xml, existing, axis, String(first[axis]), key, true));
              }
            }
            const children = render(context, existing ? { ...geometry, waypoints: geometry.waypoints.slice(1) } : geometry);
            changes.set(prior.element, { ...geometry, orientation: prior.orientation, expanded: prior.expanded });
            edits.push(insertDrawingChildren(file, node, key, (indent, newline) => children.join(indent ? newline + indent : ""), label));
            addedElements += children.length;
            return;
          }
          const semantic = identify(byKey.get(key)!, key);
          const values = { id: unique(semantic + "_di"), bpmnElement: semantic,
            ...(geometry.expanded !== undefined && { isExpanded: String(geometry.expanded) }),
            ...(geometry.orientation && { isHorizontal: String(geometry.orientation === "horizontal") }) };
          const name = geometry.bounds ? "BPMNShape" : "BPMNEdge";
          entries.push((indent, newline) => {
            const inner = indent ? newline + indent + "  " : "";
            const body = inner + render(bindings, geometry).join(inner) + (indent ? newline + indent : "");
            return renderTag(bindings, name, diNamespace, values, body);
          });
          newPlaces.push({ semantic, geometry });
          addedElements += geometry.bounds ? 2 : 1 + geometry.waypoints.length;
        }
        for (const card of cards) {
          const box = boxes.get(card.id)?.rect;
          if (!box) continue;
          const orientation = ["pool", "lane"].includes(card.type) ? "horizontal" : undefined;
          const expanded = ["subprocess", "event-subprocess", "transaction"].includes(card.type) ? !closed.has(card.id) : undefined;
          place(card.id, { bounds: { ...toFile(box), width: box.width / BPMN_FILE_SCALE, height: box.height / BPMN_FILE_SCALE },
            waypoints: [], orientation, expanded });
        }
        for (const link of links) {
          const route = routes.get(link.id);
          if (route?.from === link.from && route.to === link.to && route.points.length >= 2)
            place(link.id, { bounds: undefined, waypoints: route.points.map(toFile) });
        }
      }
    }
    replacements.set(index, changes);
    additions.set(index, newPlaces);
    const body = (indent: string, newline: string) => entries.map(entry => entry(indent, newline)).join(indent ? newline + indent : "");
    if (plane) {
      if (entries.length) edits.push(insertDrawingChildren(file, plane, "BPMNPlane", body));
    } else {
      const subject = file.elements[subjectIndex!]!;
      const values = { id: unique("Plane_" + (index + 1)), bpmnElement: identify(subject, "_anon_" + subjectIndex) };
      const id = unique("Diagram_" + (index + 1));
      diagBodies.push((indent, newline) => {
        const planeIndent = indent + "  ", childIndent = planeIndent + "  ";
        const children = entries.length ? newline + childIndent + body(childIndent, newline) + newline + planeIndent : "";
        const plane = renderTag(bindings, "BPMNPlane", diNamespace, values, children);
        return renderTag(bindings, "BPMNDiagram", diNamespace, { id }, newline + planeIndent + plane + newline + indent);
      });
      addedElements += 2;
    }
  }
  if (diagBodies.length) {
    const relationship = childrenNamed(file, root, "relationship")[0];
    edits.push(insertDrawingChildren(file, root, "definitions.BPMNDiagram", (indent, newline) =>
      diagBodies.map(body => body(indent, newline)).join(newline + indent), relationship));
  }
  if (!edits.length) return file;
  let reopened: BpmnFile;
  try {
    checkLimit("elements", file.elements.length + addedElements);
    reopened = readBpmn(spliceSource(file.xml, edits, refuse));
  } catch (error) {
    return refuse("BPMNDiagram", error);
  }
  const geometry = ({ bounds, waypoints, orientation, expanded }: Geometry): Geometry => ({ bounds, waypoints, orientation, expanded });
  for (const [index, before] of file.diagrams.entries()) {
    const after = reopened.diagrams[index], added = additions.get(index) ?? [];
    const changes = replacements.get(index);
    const expected = [
      ...before.occurrences.map(item => ({ semantic: item.semantic, label: item.label, ...geometry(changes?.get(item.element) ?? item) })),
      ...added.map(item => ({ semantic: item.semantic, label: undefined, ...geometry(item.geometry) })),
    ];
    const actual = after?.occurrences.map(item => ({ semantic: item.semantic, label: item.label, ...geometry(item) }));
    const difference = mismatch(expected, actual, "BPMNDiagram." + index + ".occurrences");
    if (difference) refuse(difference);
  }
  return reopened;
}

/**
 * I.Export, I.RoundTrip, I.Prefix, F.bpmn.*.name, F.bpmn.TextAnnotation.text.
 * V.ExactBoxes, V.ExactRoutes, V.Label, F.dc.Bounds.x, F.dc.Bounds.y,
 * F.dc.Bounds.width, F.dc.Bounds.height, F.di.Edge.waypoint, F.dc.Point.x, F.dc.Point.y,
 * F.bpmndi.BPMNShape.isHorizontal, F.bpmndi.BPMNShape.isExpanded.
 * F.bpmn.FlowNode.incoming, F.bpmn.FlowNode.outgoing, F.bpmn.Lane.flowNodeRef,
 * F.bpmn.Activity.default, F.bpmn.ExclusiveGateway.default, F.bpmn.InclusiveGateway.default,
 * F.bpmn.ComplexGateway.default, F.bpmn.BoundaryEvent.attachedToRef,
 * F.bpmn.SequenceFlow.sourceRef, F.bpmn.SequenceFlow.targetRef, F.bpmn.SequenceFlow.conditionExpression,
 * F.bpmn.MessageFlow.sourceRef, F.bpmn.MessageFlow.targetRef,
 * F.bpmn.Association.sourceRef, F.bpmn.Association.targetRef, F.bpmn.Association.associationDirection,
 * F.bpmn.DataAssociation.sourceRef, F.bpmn.DataAssociation.targetRef,
 * F.bpmn.ConversationLink.sourceRef, F.bpmn.ConversationLink.targetRef,
 * F.bpmn.BaseElement.id, F.bpmn.BaseElement.documentation, F.bpmn.BaseElement.extensionElements,
 * F.bpmn.Process.flowElement, F.bpmn.Process.artifact, F.bpmn.SubProcess.flowElement, F.bpmn.SubProcess.artifact,
 * F.bpmn.Collaboration.artifact, F.bpmn.Collaboration.messageFlow, F.bpmn.Collaboration.conversationLink,
 * F.bpmn.Activity.dataInputAssociation, F.bpmn.Activity.dataOutputAssociation,
 * F.bpmn.DataAssociation.assignment, F.bpmn.DataAssociation.transformation, F.bpmn.MessageFlow.messageRef,
 * F.bpmn.DataObject.isCollection, F.bpmn.DataObject.itemSubjectRef, F.bpmn.DataObjectReference.dataObjectRef,
 * F.bpmn.DataStoreReference.dataStoreRef, F.bpmn.Group.categoryValueRef, F.bpmn.Lane.partitionElementRef,
 * F.bpmn.BoundaryEvent.cancelActivity, F.bpmn.StartEvent.isInterrupting,
 * F.bpmn.SubProcess.triggeredByEvent, F.bpmn.SequenceFlow.isImmediate, V.PlaneCollision,
 * F.bpmndi.BPMNShape.bpmnElement, F.bpmndi.BPMNEdge.bpmnElement,
 * F.bpmndi.BPMNEdge.sourceElement, F.bpmndi.BPMNEdge.targetElement.
 */
export function writeBpmn(project: BpmnProject, options: BpmnWriteOptions = {}): BpmnWriteResult {
  let source = checkedBpmnSource(project, options);
  const attachment = bpmnAttachment(project)!;
  const fr = languageOf(options.locale) === "fr";
  const refuse: Refuse = (item, cause, reason) => {
    const message = fr
      ? "Impossible d’enregistrer le fichier BPMN. Différence à " + item + "."
      : "Cannot save the BPMN file. Difference at " + item + ".";
    throw new Error(message + (reason ? " " + reason[fr ? 1 : 0] : ""), { cause });
  };
  const read = (xml: string, item: string) => {
    try { return readBpmn(xml); }
    catch (error) { return refuse(item, error); }
  };
  const elements = new Map<string, BpmnElement>();
  let file = read(source, "XML");
  const opening = file;
  let baseline = projectBpmn(file, attachment, elements);
  if (project.document.documentId !== baseline.document.documentId) refuse("document.documentId");
  const drawingDifference = mismatch(project.bpmnViews, baseline.bpmnViews, "bpmnViews");
  if (drawingDifference) refuse(drawingDifference);

  const structural = hasStructuralChanges(baseline, project);
  const arrange = options.missingPositions === "on-change" || options.missingPositions === "always";
  if (arrange && structural && file.diagrams.some(diagram => diagram.subjectElement !== undefined) &&
      Object.values(baseline.views).some(view => {
        const wanted = project.views[view.viewId];
        return wanted && (Object.keys(wanted.entityOccurrences).length || Object.keys(wanted.relationOccurrences).length);
      })) {
    file = addMissingDrawings(file, options, refuse, { planesOnly: true });
    source = file.xml;
    elements.clear();
    baseline = projectBpmn(file, attachment, elements);
  }
  let warnings: readonly BpmnWriteWarning[] = [];
  let identity = (index: number) => index;
  let placementIdentity = (index: number) => occurrenceRef("di-" + identity(index));
  let changed = false;
  if (structural) {
    const plan = structureEdits(file, baseline, project, elements, refuse);
    warnings = plan.warnings;
    project = plan.wanted;
    if (plan.edits.length) {
      changed = true;
      source = spliceSource(source, plan.edits, refuse);
      file = read(source, "XML");
      plan.edits.sort((a, b) => a.start - b.start || a.end - b.end);
      identity = plan.identities(file);
      const staged = file;
      placementIdentity = index => plan.placementIds.get(staged.elements[index]!.attributes.id ?? "") ?? occurrenceRef("di-" + identity(index));
      elements.clear();
      baseline = projectBpmn(file, attachment, elements, identity, placementIdentity);
    }
  }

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
  const positions = positionEdits(file, baseline, project, refuse, placementIdentity);
  edits.push(...positions);
  let xml = spliceSource(source, edits, refuse);
  let actual = baseline;
  if (xml !== source) {
    const reread = read(xml, edits.at(-1)?.item ?? "XML");
    edits.sort((a, b) => a.start - b.start || a.end - b.end);
    const remap = edits.some(edit => edit.changesElements) ? elementIdentities(file, reread, edits) : (index: number) => index;
    actual = projectBpmn(reread, attachment, undefined, index => identity(remap(index)), index => placementIdentity(remap(index)));
    file = reread;
  }
  const difference = mismatch(content({ ...project, document: expectedDocument }, structural), content(actual, structural), "");
  if (difference) refuse(difference);
  changed ||= edits.some(edit => edit.item !== "encoding");
  if (options.missingPositions === "always" || options.missingPositions === "on-change" && changed) {
    const layout = structural || positions.length ? file : opening;
    xml = addMissingDrawings(file, options, refuse, { opening: layout }).xml;
  }
  return { xml, ...(encodingChanged && { encodingChanged }), ...(warnings.length && { warnings }) };
}
