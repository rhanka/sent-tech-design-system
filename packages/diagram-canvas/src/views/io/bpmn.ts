// A BPMN 2.0 file read into the shared model: cards, links, and the positions of the file.
// Nothing here knows how a card is painted.
import type { Card, Graph, Link, Rect, Vec } from "../model.js";
import { banded, type FilePositions } from "../layouts/imported.js";
import { readElements, type XmlNode } from "./xml.js";
import { bpmnDiagnostic, inventory, attr, kids, vocabulary, drawingReference, isBpmnModelElement,
  type BpmnDiagram, type BpmnElement, type BpmnDiagnostic } from "./bpmn-coverage.js";
import { K } from "../notations/bpmn.js";
import { checkLimit, validate } from "../limits.js";

const TYPE: Readonly<Record<string, string>> = {
  startEvent: "event-start", endEvent: "event-end", intermediateCatchEvent: "event-catch", intermediateThrowEvent: "event-throw", boundaryEvent: "event-boundary",
  task: "task", userTask: "user-task", serviceTask: "service-task", sendTask: "send-task", receiveTask: "receive-task", manualTask: "manual-task", scriptTask: "script-task", businessRuleTask: "rule-task",
  callActivity: "call", subProcess: "subprocess", transaction: "transaction", adHocSubProcess: "subprocess",
  exclusiveGateway: "choice", parallelGateway: "parallel", inclusiveGateway: "inclusive", eventBasedGateway: "event-gateway", complexGateway: "complex",
  dataObjectReference: "data", dataStoreReference: "store", dataInput: "data-input", dataOutput: "data-output", textAnnotation: "annotation", group: "group", participant: "pool", lane: "lane",
};
const TRIGGER: Readonly<Record<string, string>> = {
  messageEventDefinition: "message", timerEventDefinition: "timer", errorEventDefinition: "error", signalEventDefinition: "signal", terminateEventDefinition: "terminate",
  conditionalEventDefinition: "condition", linkEventDefinition: "link", escalationEventDefinition: "escalation", compensateEventDefinition: "compensation",
};
const PREFIX = { document: "[Reference]", component: "[Component]" } as const;
const localId = /^[\p{L}_][\p{L}\p{M}\p{N}_.-]*$/u;

export interface DataAssociation {
  readonly id: string;
  readonly kind: "dataInputAssociation" | "dataOutputAssociation";
  readonly owner: string;
  readonly sources: readonly string[];
  readonly target: string | undefined;
}

export interface BpmnDrawing {
  readonly graph: Graph;
  readonly positions: FilePositions;
  readonly closed: readonly string[];
}

export interface BpmnFile extends BpmnDrawing {
  readonly profile: "bpmn@2";
  readonly xml: string;
  readonly elements: readonly BpmnElement[];
  readonly dataAssociations: readonly DataAssociation[];
  readonly diagrams: readonly BpmnDiagram[];
  readonly diagramIndex: number;
  readonly diagnostics: readonly BpmnDiagnostic[];
}

export function readBpmn(xml: string, diagramIndex = 0): BpmnFile {
  return projectDiagram(xml, scanBpmn(xml), diagramIndex, true);
}

/** The selected drawing is already loaded. Parse once if more planes are needed. */
export function bpmnDrawingReader(file: BpmnFile): (index: number) => BpmnDrawing {
  let parsed: ReturnType<typeof scanBpmn> | undefined;
  return index => index === file.diagramIndex ? file : projectDiagram(file.xml, parsed ??= scanBpmn(file.xml), index, false);
}

function scanBpmn(xml: string) {
  const nodes = readElements(xml);
  const data = inventory(nodes);
  const root = nodes[0];
  const targetNamespace = root?.attributes.get("targetNamespace");
  const reference = (node: XmlNode, field: string) => drawingReference(attr(node, field), node, targetNamespace);
  // Optional XML ids are never written back. Give anonymous projected
  // objects distinct, local keys without colliding with an authored id.
  const ids = new Set(nodes.map(el => el.id));
  for (const el of data.all) {
    if (el.id || !(Object.hasOwn(TYPE, el.localName) ||
        ["sequenceFlow", "messageFlow", "association", "dataInputAssociation", "dataOutputAssociation"].includes(el.localName))) continue;
    let key = "_anon_" + el.index;
    while (ids.has(key)) key += "_";
    data.report(el, "projection");
    el.id = key;
  }
  const byId = new Map(nodes.filter(node => node.id).map(node => [node.id, node]));
  let diagrams = data.diagrams;
  if (diagrams.length === 1 && diagrams[0]!.planeElement === undefined && !diagrams[0]!.occurrences.length) {
    const roots = (root?.children ?? []).filter(node => isBpmnModelElement(data.elements[node.index]!));
    const pooled = new Set(roots.filter(node => node.localName === "collaboration")
      .flatMap(node => kids(node, "participant").map(participant => reference(participant, "processRef"))));
    const subjects = roots.filter(node => node.localName === "collaboration" ||
      node.localName === "process" && (!node.id || !pooled.has(node.id)));
    if (subjects.length) diagrams = subjects.map(subject => ({
      diagram: "", plane: "", name: attr(subject, "name") || subject.id, subject: subject.id || undefined,
      subjectElement: subject.index, occurrences: [],
    }));
  }
  return { ...data, diagrams, nodes, byId, reference, targetNamespace };
}

function projectDiagram(xml: string, parsed: ReturnType<typeof scanBpmn>, diagramIndex: number, detailed: boolean): BpmnFile {
  const { all, elements, diagrams, nodes, byId, reference, targetNamespace } = parsed;
  const diagram = diagrams[diagramIndex];
  if (!Number.isInteger(diagramIndex) || !diagram) throw new RangeError("Unknown BPMN diagram");
  const diagnostics = detailed ? [...parsed.diagnostics] : [];
  function report(node: XmlNode, code: BpmnDiagnostic["code"], attributes?: string[]) {
    if (detailed) diagnostics.push(bpmnDiagnostic(node, code, attributes));
  }
  const colour = (el: XmlNode, local: string) => {
    const value = [...el.attributes].find(([key]) => key.endsWith(":" + local))?.[1].trim();
    // Only literal RGB. Expand shorthand so the contrast calculation sees six digits.
    if (value && /^#[\da-f]{3}$/i.test(value)) return value.replace(/[\da-f]/gi, "$&$&");
    return value && /^#[\da-f]{6}$/i.test(value) ? value : undefined;
  };
  const boxes = new Map<string, Rect>(), closed: string[] = [], colours = new Map<string, { fill?: string; stroke?: string; label?: string }>();
  const ways = new Map<string, Vec[]>(), edgeColors = new Map<string, string>();
  const labels = new Map<string, Rect>(), byDiId = new Map<string, string>();
  const scale = (r: Rect) => ({ x: r.x * K, y: r.y * K, width: r.width * K, height: r.height * K });
  const selected = new Set<string>();
  for (const occurrence of diagram.occurrences) {
    const shape = nodes[occurrence.element]!, id = occurrence.key;
    if (shape.id) byDiId.set(shape.id, id);
    if (selected.has(id)) continue;
    selected.add(id);
    if (occurrence.label) labels.set(id, scale(occurrence.label));
    if (shape.localName === "BPMNEdge") {
      if (occurrence.waypoints.length >= 2) ways.set(id, occurrence.waypoints.map(p => ({ x: p.x * K, y: p.y * K })));
      const stroke = colour(shape, "stroke") ?? colour(shape, "border-color");
      if (stroke) edgeColors.set(id, stroke);
      continue;
    }
    if (occurrence.bounds) boxes.set(id, scale(occurrence.bounds));
    if (occurrence.expanded === false) closed.push(id);
    const fill = colour(shape, "fill") ?? colour(shape, "background-color");
    const stroke = colour(shape, "stroke") ?? colour(shape, "border-color");
    const label = kids(shape, "BPMNLabel")[0];
    const ink = label && (colour(label, "color") ?? colour(label, "fill"));
    if (fill || stroke || ink) colours.set(id, { ...(fill && { fill }), ...(stroke && { stroke }), ...(ink && { label: ink }) });
  }
  // Never import another plane's placements. Internal IO parameters have
  // no independent glyph unless the file provides one.
  const subject = diagram.subjectElement === undefined ? diagram.subject && byId.get(diagram.subject) : nodes[diagram.subjectElement];
  const members = new Set<XmlNode>();
  if (subject && subject.localName === "collaboration") {
    members.add(subject);
    for (const pool of kids(subject, "participant")) {
      const processId = reference(pool, "processRef");
      const processNode = processId && byId.get(processId);
      if (processNode) members.add(processNode);
    }
  } else if (subject && ["process", "subProcess", "transaction", "adHocSubProcess"].includes(subject.localName)) members.add(subject);
  const elsewhere = new Set(diagrams.flatMap(other => other === diagram ? [] : other.occurrences.map(item => item.semantic)));
  const splitSubject = diagram.planeElement !== undefined && diagrams.some(other => other !== diagram && other.subject === diagram.subject);
  function onPlane(el: XmlNode) {
    if (selected.has(el.id)) return true;
    if (splitSubject || elsewhere.has(el.id)) return false;
    if (selected.size && ["dataInput", "dataOutput", "dataInputAssociation", "dataOutputAssociation"].includes(el.localName)) return false;
    if (!members.size) return diagrams.length === 1;
    for (let at: XmlNode | undefined = el; at; at = at.parent) if (members.has(at)) return true;
    return false;
  }
  const visible = all.filter(onPlane);
  const pools = visible.filter(el => el.localName === "participant"), lanes = visible.filter(el => el.localName === "lane");
  const inLane = new Map(lanes.flatMap(lane => kids(lane, "flowNodeRef").map(ref =>
    [drawingReference(ref.textContent, ref, targetNamespace), lane.id] as const)));
  const poolByProcess = new Map<string, string>();
  for (const pool of pools) {
    const processId = reference(pool, "processRef");
    if (processId && !poolByProcess.has(processId)) poolByProcess.set(processId, pool.id);
  }
  const values = new Map(all.filter((el) => el.localName === "categoryValue").map((el) => [el.id, attr(el, "value")]));
  const cards: Card[] = [], links: Link[] = [];
  const ownerProcess = (el: XmlNode): XmlNode => { let at = el; while (at.parent && at.localName !== "process") at = at.parent; return at; };
  const within = (id: string | undefined, box: Rect) => { const lane = lanes.find((item) => { const b = boxes.get(item.id); return b && box.x >= b.x && box.y >= b.y && box.x + box.width <= b.x + b.width && box.y + box.height <= b.y + b.height; }); return lane?.id ?? id; };

  for (const el of [...pools, ...lanes, ...visible.filter((item) => Object.hasOwn(TYPE, item.localName) && !["participant", "lane"].includes(item.localName))]) {
    const base = TYPE[el.localName]!, id = el.id, box = boxes.get(id);
    const step = el.parent!, inside = ["subProcess", "transaction", "adHocSubProcess"].includes(step.localName) ? step.id : undefined;
    checkLimit("cards", cards.length + 1);
    const text = base === "annotation" ? kids(el, "text")[0]?.textContent ?? "" : base === "group" ? values.get(attr(el, "categoryValueRef") ?? "") ?? "" : attr(el, "name") ?? "";
    const type = base === "annotation" && text.startsWith(PREFIX.document) ? "document" : base === "annotation" && text.startsWith(PREFIX.component) ? "component" : base === "subprocess" && attr(el, "triggeredByEvent") === "true" ? "event-subprocess" : base;
    const trigger = [...el.children].map((child) => Object.hasOwn(TRIGGER, child.localName) && vocabulary(child) && TRIGGER[child.localName]).find(Boolean);
    const pool = poolByProcess.get(ownerProcess(el).id);
    const parent = base === "pool" ? undefined : base === "lane" ? (step.parent?.localName === "lane" ? step.parent.id : pool) : inside ?? inLane.get(id) ?? (box ? within(pool, box) : pool);
    const called = attr(el, "calledElement");
    const calledElement = called && localId.test(called) ? called : id;
    if (base === "call" && !localId.test(calledElement)) throw new Error("Invalid BPMN call id");
    if (type !== base || el.localName === "adHocSubProcess" || (called && called !== calledElement)) report(el, "projection");
    const pins: Record<string, unknown> = {
      ...(base === "call" && { calledElement }),
      ...(base === "event-boundary" && { boundary: reference(el, "attachedToRef") }),
      ...(box && base !== "pool" && base !== "lane" ? { fileSize: { width: box.width, height: box.height } } : {}),
      ...(trigger ? { trigger } : {}),
      ...(attr(el, "cancelActivity") === "false" || attr(el, "isInterrupting") === "false" ? { interrupting: false } : {}),
      ...(colours.has(id) ? { colour: colours.get(id) } : {}),
    };
    const container = base === "pool" ? attr(el, "processRef") !== undefined : base === "lane" || base === "group" || ["subprocess", "transaction"].includes(base);
    cards.push({ id, type, title: base !== "annotation" ? text : text.replace(/^\[(Reference|Component)\]\s*/, ""), ...(parent ? { parent } : {}), ...(container && base !== "group" ? { container: true } : {}), pins });
  }
  const known = new Map(cards.map((card) => [card.id, card]));
  function lockedCard(key: string, title: string, lockReason: NonNullable<Card["lockReason"]>) {
    const box = boxes.get(key);
    const card: Card = { id: key, type: "task", title, lockReason,
      ...(box && { pins: { fileSize: { width: box.width, height: box.height } } }),
    };
    known.set(key, card);
    cards.push(card);
  }
  for (const occurrence of diagram.occurrences) {
    const shape = nodes[occurrence.element]!;
    if (shape.localName !== "BPMNShape" || known.has(occurrence.key) ||
        !(occurrence.semantic || shape.id)) continue;
    const subject = occurrence.semantic ? byId.get(occurrence.semantic) : undefined;
    const box = boxes.get(occurrence.key);
    const repeat = occurrence.semantic && known.get(occurrence.semantic);
    if (repeat) {
      const { fileSize: _, ...pins } = repeat.pins ?? {};
      const card: Card = { ...repeat, id: occurrence.key, pins: {
        ...pins, ...(box && !["pool", "lane"].includes(repeat.type) && { fileSize: { width: box.width, height: box.height } }),
      } };
      known.set(card.id, card);
      cards.push(card);
    } else {
      lockedCard(occurrence.key, (subject && attr(subject, "name")) || subject?.localName || occurrence.key,
        subject ? "unsupported" : occurrence.semantic ? "unresolved" : "drawing-only");
    }
  }
  const add = (el: XmlNode, from: string | undefined, to: string | undefined, type: string, label?: string) => {
    const id = el.id;
    if (!onPlane(el)) return;
    if (!from || !to || !known.has(from) || !known.has(to)) { report(el, "unresolved"); return; }
    checkLimit("links", links.length + 1);
    links.push({ id, from, to, colour: edgeColors.get(id), type, ...(label ? { label } : {}) });
  };
  // A data mapping can name several inputs, an underlying object or an
  // activity's internal parameter. Drawing endpoints are a separate choice.
  const dataAssociations: DataAssociation[] = [];
  const objects = new Map<string, string>();
  for (const card of visible) {
    const key = reference(card, "dataObjectRef");
    if (card.localName === "dataObjectReference" && key && (!objects.has(key) || boxes.has(card.id)))
      objects.set(key, card.id);
  }
  const defaults = new Set(all.map(el => reference(el, "default")).filter(Boolean));
  for (const el of all) {
    if (el.localName === "sequenceFlow") add(el, reference(el, "sourceRef"), reference(el, "targetRef"), defaults.has(el.id) ? "default" : kids(el, "conditionExpression").length ? "conditional" : "flow", attr(el, "name"));
    if (el.localName === "messageFlow") add(el, reference(el, "sourceRef"), reference(el, "targetRef"), "message", attr(el, "name"));
    if (el.localName === "association") {
      const from = reference(el, "sourceRef"), to = reference(el, "targetRef");
      add(el, from, to, [from, to].some(key => key && known.get(key)?.type === "document") ? "reference" : "association");
    }
    if (el.localName === "dataInputAssociation" || el.localName === "dataOutputAssociation") {
      const owner = el.parent!.id;
      const refs = (name: string) => {
        const value = attr(el, name);
        return value === undefined ? kids(el, name).map(child => child.textContent.trim()) : [value];
      };
      const sources = refs("sourceRef"), target = refs("targetRef")[0];
      dataAssociations.push({ id: attr(el, "id") ?? "", kind: el.localName, owner, sources, target });
      const endpoint = (id: string | undefined) => id && (objects.get(id) ?? id);
      const input = el.localName === "dataInputAssociation";
      if (onPlane(el)) report(el, "projection");
      add(el, input ? endpoint(sources[0]) : owner, input ? owner : endpoint(target), "data");
    }
  }
  const drawingLinks: Link[] = [];
  const linked = new Map(links.map(link => [link.id, link])), drawnEdges = new Set<string>();
  for (const occurrence of diagram.occurrences) {
    const edge = nodes[occurrence.element]!;
    if (edge.localName !== "BPMNEdge" || linked.has(occurrence.key) || drawnEdges.has(occurrence.key)) continue;
    const semantic = occurrence.semantic ? byId.get(occurrence.semantic) : undefined;
    const repeat = occurrence.semantic ? linked.get(occurrence.semantic) : undefined;
    const from = byDiId.get(reference(edge, "sourceElement") ?? "") ?? repeat?.from ?? (semantic && reference(semantic, "sourceRef"));
    const to = byDiId.get(reference(edge, "targetElement") ?? "") ?? repeat?.to ?? (semantic && reference(semantic, "targetRef"));
    report(edge, "projection");
    if (!from || !to) report(edge, "unresolved");
    if (!ways.has(occurrence.key)) {
      if (from && to && known.has(from) && known.has(to)) {
        links.push({ id: occurrence.key, from, to, type: repeat?.type ?? "association", lockReason: "incomplete" });
      } else if ((edge.id || occurrence.semantic) && !known.has(occurrence.key)) {
        lockedCard(occurrence.key, occurrence.semantic || edge.id, "incomplete");
      }
      drawnEdges.add(occurrence.key);
      continue;
    }
    // DI can connect to a route (MIWG C.7.0). Such strokes have no
    // semantic endpoints to move when folding or rearranging the graph.
    drawnEdges.add(occurrence.key);
    drawingLinks.push({ id: occurrence.key, from: from ?? "", to: to ?? "", colour: edgeColors.get(occurrence.key),
      type: repeat?.type ?? "association", ...(repeat?.label && { label: repeat.label }),
      ...(repeat ? {} : { lockReason: !occurrence.semantic ? "drawing-only" : from && to ? "unsupported" : "unresolved" }) });
  }
  // [Component] annotations: the component is attached to its activity, the note and its link are gone.
  const hosts = new Map<string, string>();
  for (const link of links) { if (known.get(link.to)?.type === "component") hosts.set(link.to, link.from); if (known.get(link.from)?.type === "component") hosts.set(link.from, link.to); }
  const drawn = cards.map((card): Card => { const host = hosts.get(card.id); return host ? { id: card.id, type: card.type, title: card.title, attach: host, pins: card.pins?.colour ? { colour: card.pins.colour } : {} } : card; });
  // A group is a frame around cards: it contains the cards the file drew inside it.
  const holds = (group: Rect, box: Rect) => box !== group && box.x >= group.x && box.y >= group.y && box.x + box.width <= group.x + group.width && box.y + box.height <= group.y + group.height;
  for (const group of drawn.filter((card) => card.type === "group")) {
    const frame = boxes.get(group.id);
    if (!frame) continue;
    const mine = drawn.filter((card) => card !== group && !card.attach && !["pool", "lane"].includes(card.type) && boxes.has(card.id) && holds(frame, boxes.get(card.id)!));
    if (mine.length === 0) continue;
    drawn[drawn.indexOf(group)] = { ...group, container: true, pins: {} };
    for (const card of mine) drawn[drawn.indexOf(card)] = { ...card, parent: group.id };
  }
  const graph = { cards: drawn.map(banded), links: links.filter((link) => !hosts.has(link.from) && !hosts.has(link.to)) };
  validate(graph, true);
  if (detailed) {
    const projected = new Set([...graph.cards.map(c => c.id), ...graph.links.map(l => l.id), ...drawingLinks.map(l => l.id)]);
    const depicted = new Set<number>();
    for (const o of diagram.occurrences) {
      if (!projected.has(o.key)) continue;
      depicted.add(o.element);
      const di = nodes[o.element]!;
      for (const child of di.children) {
        if (!vocabulary(child)) continue;
        if (child.localName === "Bounds" || (child.localName === "waypoint" && ways.has(o.key))) depicted.add(child.index);
        if (child.localName === "BPMNLabel" && o.label) {
          depicted.add(child.index);
          for (const b of kids(child, "Bounds")) depicted.add(b.index);
        }
      }
    }
    for (const el of all) {
      const placed = depicted.has(el.index);
      const rendered = placed || (el.id && projected.has(el.id) && !el.localName.startsWith("BPMN"));
      if (!rendered) {
        report(el, "preserved");
        continue;
      }
      const fields = [...el.attributes.keys()].filter(name => placed
        ? !["id", "bpmnElement", "x", "y", "width", "height"].includes(name)
        : !["id", "name", "sourceRef", "targetRef"].includes(name));
      if (fields.length) report(el, "preserved", fields);
    }
  }
  return { profile: "bpmn@2", xml, elements, diagrams, diagramIndex, diagnostics, graph, dataAssociations,
    positions: { boxes, labels, drawingLinks, routes: ways, ends: new Map(links.map((link) => [link.id, [link.from, link.to]])) }, closed };
}
