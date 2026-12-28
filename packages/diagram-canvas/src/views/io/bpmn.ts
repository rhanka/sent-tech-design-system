// A BPMN 2.0 file read into the shared model: cards, links, and the positions of the file.
// Nothing here knows how a card is painted.
import type { Card, Graph, Link, Rect, Vec } from "../model.js";
import { banded, type FilePositions } from "../layouts/imported.js";
import { readElements, type XmlNode } from "./xml.js";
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

export interface BpmnFile { readonly dataAssociations: readonly DataAssociation[]; readonly graph: Graph; readonly positions: FilePositions; /** Sub-processes the file keeps closed. */ readonly closed: readonly string[] }

export function readBpmn(xml: string): BpmnFile {
  const all = readElements(xml);
  const kids = (el: XmlNode, name: string) => el.children.filter(child => child.localName === name);
  const attr = (el: XmlNode, name: string) => el.attributes.get(name);
  const metric = (el: XmlNode, name: string) => {
    const value = attr(el, name)?.trim(), n = Number(value);
    if (!value || !Number.isFinite(n) || ((name === "width" || name === "height") && n <= 0)) throw new Error("Invalid DI " + name);
    checkLimit("coordinate", Math.abs(n));
    return n * K;
  };
  const colour = (el: XmlNode, local: string) => {
    const value = [...el.attributes].find(([key]) => key.endsWith(":" + local))?.[1].trim();
    // Only literal RGB. Expand shorthand so the contrast calculation sees six digits.
    if (value && /^#[\da-f]{3}$/i.test(value)) return value.replace(/[\da-f]/gi, "$&$&");
    return value && /^#[\da-f]{6}$/i.test(value) ? value : undefined;
  };
  const boxes = new Map<string, Rect>(), closed: string[] = [], colours = new Map<string, { fill?: string; stroke?: string; label?: string }>();
  for (const shape of all.filter((el) => el.localName === "BPMNShape")) {
    const b = kids(shape, "Bounds")[0], id = attr(shape, "bpmnElement");
    if (!id) continue;
    if (b) boxes.set(id, { x: metric(b, "x"), y: metric(b, "y"), width: metric(b, "width"), height: metric(b, "height") });
    if (attr(shape, "isExpanded") === "false") closed.push(id);
    const fill = colour(shape, "fill") ?? colour(shape, "background-color");
    const stroke = colour(shape, "stroke") ?? colour(shape, "border-color");
    const label = kids(shape, "BPMNLabel")[0];
    const ink = label && (colour(label, "color") ?? colour(label, "fill"));
    if (fill || stroke || ink) colours.set(id, { ...(fill && { fill }), ...(stroke && { stroke }), ...(ink && { label: ink }) });
  }
  const ways = new Map<string, Vec[]>(), edgeColors = new Map<string, string>();
  for (const edge of all.filter(el => el.localName === "BPMNEdge")) {
    const id = attr(edge, "bpmnElement");
    if (!id) continue;
    const points = kids(edge, "waypoint").map(p => ({ x: metric(p, "x"), y: metric(p, "y") }));
    if (points.length >= 2) ways.set(id, points);
    const stroke = colour(edge, "stroke") ?? colour(edge, "border-color");
    if (stroke) edgeColors.set(id, stroke);
  }
  const pools = all.filter((el) => el.localName === "participant"), lanes = all.filter((el) => el.localName === "lane");
  const inLane = new Map<string, string>(lanes.flatMap((lane) => kids(lane, "flowNodeRef").map((ref) => [ref.textContent!.trim(), lane.id] as const)));
  const poolOf = (key: string) => pools.find((pool) => attr(pool, "processRef") === key)?.id;
  const values = new Map(all.filter((el) => el.localName === "categoryValue").map((el) => [el.id, attr(el, "value")]));
  const cards: Card[] = [], links: Link[] = [];
  const ownerProcess = (el: XmlNode): XmlNode => { let at = el; while (at.parent && at.localName !== "process") at = at.parent; return at; };
  const within = (id: string | undefined, box: Rect) => { const lane = lanes.find((item) => { const b = boxes.get(item.id); return b && box.x >= b.x && box.y >= b.y && box.x + box.width <= b.x + b.width && box.y + box.height <= b.y + b.height; }); return lane?.id ?? id; };

  for (const el of [...pools, ...lanes, ...all.filter((item) => Object.hasOwn(TYPE, item.localName) && !["participant", "lane"].includes(item.localName))]) {
    const base = TYPE[el.localName]!, id = el.id, box = boxes.get(id);
    const step = el.parent!, inside = ["subProcess", "transaction", "adHocSubProcess"].includes(step.localName) ? step.id : undefined;
    checkLimit("cards", cards.length + 1);
    const text = base === "annotation" ? kids(el, "text")[0]?.textContent ?? "" : base === "group" ? values.get(attr(el, "categoryValueRef") ?? "") ?? "" : attr(el, "name") ?? "";
    const type = text.startsWith(PREFIX.document) ? "document" : text.startsWith(PREFIX.component) ? "component" : base === "subprocess" && attr(el, "triggeredByEvent") === "true" ? "event-subprocess" : base;
    const trigger = [...el.children].map((child) => TRIGGER[child.localName]).find(Boolean);
    const pool = poolOf(ownerProcess(el).id);
    const parent = base === "pool" ? undefined : base === "lane" ? (step.parent?.localName === "lane" ? step.parent.id : pool) : inside ?? inLane.get(id) ?? (box ? within(pool, box) : pool);
    const called = attr(el, "calledElement");
    const calledElement = called && localId.test(called) ? called : id;
    if (base === "call" && !localId.test(calledElement)) throw new Error("Invalid BPMN call id");
    const pins: Record<string, unknown> = {
      ...(base === "call" && { calledElement }),
      ...(base === "event-boundary" && { boundary: attr(el, "attachedToRef") }),
      ...(box && base !== "pool" && base !== "lane" ? { fileSize: { width: box.width, height: box.height } } : {}),
      ...(trigger ? { trigger } : {}),
      ...(attr(el, "cancelActivity") === "false" || attr(el, "isInterrupting") === "false" ? { interrupting: false } : {}),
      ...(colours.has(id) ? { colour: colours.get(id) } : {}),
    };
    const container = base === "pool" ? attr(el, "processRef") !== undefined : base === "lane" || base === "group" || ["subprocess", "transaction"].includes(base);
    cards.push({ id, type, title: text.replace(/^\[(Reference|Component)\]\s*/, ""), ...(parent ? { parent } : {}), ...(container && base !== "group" ? { container: true } : {}), pins });
  }
  const known = new Map(cards.map((card) => [card.id, card]));
  const add = (id: string, from: string | undefined, to: string | undefined, type: string, label?: string) => {
    if (!from || !to || !known.has(from) || !known.has(to)) return;
    checkLimit("links", links.length + 1);
    links.push({ id, from, to, colour: edgeColors.get(id), type, ...(label ? { label } : {}) });
  };
  // A data mapping can name several inputs, an underlying object or an
  // activity's internal parameter. Drawing endpoints are a separate choice.
  const dataAssociations: DataAssociation[] = [];
  const objects = new Map<string, string>();
  for (const card of all) {
    const key = attr(card, "dataObjectRef");
    if (card.localName === "dataObjectReference" && key && (!objects.has(key) || boxes.has(card.id)))
      objects.set(key, card.id);
  }
  const defaults = new Set(all.map((el) => attr(el, "default")).filter(Boolean));
  for (const el of all) {
    if (el.localName === "sequenceFlow") add(el.id, attr(el, "sourceRef"), attr(el, "targetRef"), defaults.has(el.id) ? "default" : kids(el, "conditionExpression").length ? "conditional" : "flow", attr(el, "name"));
    if (el.localName === "messageFlow") add(el.id, attr(el, "sourceRef"), attr(el, "targetRef"), "message", attr(el, "name"));
    if (el.localName === "association") add(el.id, attr(el, "sourceRef"), attr(el, "targetRef"), [attr(el,"sourceRef"), attr(el,"targetRef")].some(key => key && known.get(key)?.type === "document") ? "reference" : "association");
    if (el.localName === "dataInputAssociation" || el.localName === "dataOutputAssociation") {
      const owner = el.parent!.id;
      const refs = (name: string) => {
        const value = attr(el, name);
        return value === undefined ? kids(el, name).map(child => child.textContent.trim()) : [value];
      };
      const sources = refs("sourceRef"), target = refs("targetRef")[0];
      dataAssociations.push({ id: el.id, kind: el.localName, owner, sources, target });
      const visible = (id: string | undefined) => id && (objects.get(id) ?? id);
      const input = el.localName === "dataInputAssociation";
      add(el.id, input ? visible(sources[0]) : owner, input ? owner : visible(target), "data");
    }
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
  return { graph, dataAssociations, positions: { boxes, routes: ways, ends: new Map(links.map((link) => [link.id, [link.from, link.to]])) }, closed };
}
