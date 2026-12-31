import { viewLabels } from "./labels.js";
import { archimateMarkerLabel } from "./archimate-types.js";
import { viewNotations } from "./notations.js";
import { languageOf } from "../presentation/diagramSceneLabels.js";
import { STEP } from "./stepTypes.js";
import { validate } from "./limits.js";
import { projectGraph, type DocumentSource } from "./project.js";
import { planScene, type ViewPlan } from "./scene.js";
import type { Graph, Layout, LayoutInput, LayoutPlan, NotationAdapter, Shape } from "./model.js";
import { textWidth } from "./text.js";
import { fitEditableText } from "./editable-text.js";
import type { ViewOptions, LayoutId, NotationId } from "./index.js";
import type { BpmnDrawing, BpmnFile } from "./io/bpmn.js";
import { retained as placeRetained } from "./layouts/retained.js";
import { applyManualPositions, flatLayout, spaceLanes } from "./layouts/view-choice.js";

export type ViewSource = Graph | DocumentSource | BpmnDrawing | BpmnFile;

function defaults(profiles: readonly string[]): { notation: NotationId; layout: LayoutId } {
  const profile = profiles[0] ?? "";
  const notation = profile === "archimate@2" ? "archimate"
    : ["process@1", "dataflow@1", "state@1", "sequence@1"].includes(profile) ? "simple" : "atlas";
  const layout = profile === "erd@1" ? "erd" : profile === "sequence@1" ? "sequence" : profile === "process@1" ? "workflow" : profile === "state@1" ? "lifecycle" : profile === "dataflow@1" ? "dataflow" : "architecture";
  return { notation, layout };
}

export const narrow = (width?: number) => width !== undefined && width > 0 && width < 600;

/** Enlarge a retained view's single-line leaf titles to one size at fit.
 * The longest title and the least room above a baseline set the limit. */
function fitRetainedTitles(plan: ViewPlan, width: number): ViewPlan {
  const zoom = Math.min(width / plan.width, plan.maxDisplayScale);
  if (zoom >= .6) return plan;
  const leaves = new Map(plan.facts.boxes.filter(box => !box.container && !box.folded).map(box => [box.id, box.rect]));
  const titles = new Map<Shape, { title: Shape; size: number; y: number; limit: number }>();
  for (const card of plan.root.children ?? []) {
    const box = leaves.get(String(card.attrs["data-card"]));
    if (!box) continue;
    const face = card.children?.find(child => child.tag === "svg") ?? card;
    const lines = face.children?.filter(child => child.attrs["data-slot"]) ?? [];
    const heading = lines.filter(line => line.attrs["data-slot"] === "title");
    const title = heading[0];
    if (!title?.content || heading.length !== 1 || title.attrs["text-anchor"] !== "middle" ||
        lines.some(line => line !== title && line.attrs["data-slot"] !== "kicker")) return plan;
    const x = Number(title.attrs.x), y = Number(title.attrs.y), size = Number(title.attrs["font-size"]);
    const room = 2 * Math.min(x, box.width - x) - 24;
    const header = Math.max(0, ...lines.filter(line => line !== title).map(line => Number(line.attrs.y) + 5));
    // Allow for an 80% ascent and a 25% descent as the baseline moves
    // down by 30% of the increase in size.
    const limit = Math.min(room * size / textWidth(title.content, "title", size), 2 * (y - header) - .6 * size,
      (box.height - y - 6 + .3 * size) / .55, 2 * size);
    titles.set(face, { title, size, y, limit });
  }
  if (!titles.size) return plan;
  const size = Math.floor(Math.min(14 / zoom, ...[...titles.values()].map(title => title.limit)));
  if (size < Math.max(...[...titles.values()].map(title => title.size))) return plan;
  const paint = (shape: Shape): Shape => {
    const fit = titles.get(shape);
    if (fit) return { ...shape, children: shape.children?.map(child => child === fit.title
      ? { ...child, attrs: { ...child.attrs, "font-size": size, y: fit.y + Math.round((size - fit.size) * .3) } }
      : child) ?? [] };
    if (shape.attrs["data-card"] || shape.tag === "svg")
      return { ...shape, children: shape.children?.map(paint) ?? [] };
    return shape;
  };
  const root = paint(plan.root);
  return { ...plan, root: { ...root, attrs: { ...root.attrs, width: plan.width * zoom, height: plan.height * zoom } } };
}

// A workflow layout alone cannot turn table columns or state nodes into tasks.
// Imported files have already been projected by the BPMN reader.
function processCard(card: Graph["cards"][number]): boolean {
  if (card.rows) return false;
  if (card.type === "component") return card.attach !== undefined;
  if (STEP.has(card.type)) return card.type !== "state" && card.type !== "milestone";
  return ["pool", "lane", "group", "store", "stage"].includes(card.type);
}

function processSource(source: ViewSource, graph: Graph): boolean {
  if ("positions" in source) return true;
  if ("document" in source && !source.document.profileRefs.includes("process@1")) return false;
  return graph.cards.every(processCard) && !graph.links.some(link => link.ends);
}

export class BpmnLayoutError extends Error {
  constructor(locale?: string) {
    super(languageOf(locale) === "fr"
      ? "BPMN est réservé aux processus et aux collaborations. Choisissez Étapes ou le plan du fichier BPMN."
      : "BPMN is for processes and collaborations only. Choose workflow or the BPMN file layout.");
  }
}

export function prepareView(source: ViewSource, view: ViewOptions, editing = false, initialKeyWidth = 560) {
  const file = "positions" in source ? source : "document" in source ? source.bpmn : undefined;
  const choice = "document" in source ? source.authored?.choice : undefined;
  const labels = viewLabels(view.locale, view.labels);
  const fallback = defaults("document" in source ? source.document.profileRefs : []);
  const selected = view.notation ?? choice?.notation ?? (file ? "bpmn" : fallback.notation);
  const positioned = file && (file.positions.boxes.size > 0 || file.positions.drawingLinks.length > 0);
  const folded = new Set(view.collapsed ?? ("closed" in source ? source.closed : undefined));
  const opening = !!file && folded.size === file.closed.length && file.closed.every(id => folded.has(id));
  const fileLayout = positioned && selected === "bpmn";
  const initial = file ? (fileLayout ? "file" : "workflow") : fallback.layout;
  const requested = view.layout ?? choice?.layout ?? initial;
  const id = file && requested === "file" && !fileLayout ? "workflow" : requested;
  const editable = editing || (choice?.editorRendering === true && choice.layout === id && choice.notation === selected);
  const retained = "document" in source && source.authored?.summary ? source.view : undefined;
  let graph: Graph = retained ? { cards: [{ id: "summary/" + retained.viewId, type: "node", title: view.title,
    subtitle: labels.members(Object.keys(retained.entityOccurrences).length) + " · " + labels.links(Object.keys(retained.relationOccurrences).length) }],
    links: [] } : file?.graph ?? ("document" in source ? projectGraph(source, editable, view.typeKey && selected !== "bpmn") : "graph" in source ? source.graph : source);
  validate(graph);
  if (selected !== "bpmn" && graph.cards.some(card => card.marker?.kind === "archimate")) {
    graph = { ...graph, cards: graph.cards.map(card => card.marker?.kind === "archimate"
      ? { ...card, kicker: archimateMarkerLabel(card.marker.name, view.locale) } : card) };
  }
  if (selected === "bpmn" && !choice && (!viewNotations(id).includes("bpmn") || !processSource(source, graph))) {
    throw new BpmnLayoutError(view.locale);
  }
  if (id === "file" && !positioned && choice?.layout !== "file") throw new Error(
    languageOf(view.locale) === "fr" ? "Positions du fichier requises." : "File positions required.");
  if (editable && selected === "bpmn" && (id === "architecture" || id === "workflow")) {
    // Retained zones that occupy the same vertical band become swimlanes.
    const parents = new Set(graph.cards.map(card => card.parent));
    const occurrences = "document" in source ? source.view?.entityOccurrences : undefined;
    const zones = graph.cards.flatMap(card => {
      const box = card.authored ?? occurrences?.[card.id]?.geometry;
      return box && parents.has(card.id) && (card.type === "container" || card.type === "grouping") ? [{ card, box }] : [];
    });
    const lanes = new Set(zones.filter(({ card, box }) => zones.some(other => other.card !== card &&
      other.card.parent === card.parent && other.box.x === box.x && other.box.width === box.width &&
      (other.box.y >= box.y + box.height || box.y >= other.box.y + other.box.height))).map(({ card }) => card.id));
    graph = { ...graph, cards: graph.cards.map(card => lanes.has(card.id) ? { ...card, type: "lane" } : card) };
  }
  const phone = view.portraitLayout === undefined && narrow(view.containerWidth) && selected !== "bpmn" && !positioned
    && (id === "architecture" || id === "workflow") && !graph.phases?.length
    && !graph.cards.some(card => card.authored || card.manual)
    && !graph.links.some(link => link.authored?.bends?.length);
  function finish(adapter: NotationAdapter, layout: Layout, fit = true): ViewPlan {
    const authored = choice?.layout === id;
    const base = editable && authored && (id === "lifecycle" || id === "sequence") ? flatLayout(layout, id === "sequence") : layout;
    const locks = "document" in source ? source.authored?.placement?.locks : undefined;
    const placeManual = (plan: LayoutPlan, input: LayoutInput) => applyManualPositions(plan, input, locks);
    const positionedCards = id !== "architecture" && id !== "file" && selected !== "bpmn" && graph.cards.some(card => card.authored);
    const withAuthoredCards = positionedCards ? { ...base, place(input: LayoutInput) {
      const hasAuthoredCards = input.graph.cards.some(card => card.authored && input.naturalCards?.has(card.id));
      if (!hasAuthoredCards) return base.place(input);
      const partial = input.graph.cards.some(card => !card.authored && !card.junctionFor);
      return placeRetained(input, partial ? base.place(input).boxes : undefined);
    } } : base;
    const withFileAnchors = authored && id === "file"
      ? { ...base, place: (input: LayoutInput) => placeManual(base.place(input), input) }
      : withAuthoredCards;
    const spaced = editable && authored && !layout.phone ? spaceLanes(withFileAnchors, adapter.gap) : withFileAnchors;
    const options = {
      adapter, layout: spaced, labels, locale: view.locale, maxDisplayScale: view.maxDisplayScale, title: view.title, prefix: view.prefix,
      ...(authored && id !== "architecture" && id !== "file" && { placeManual }),
      legendWidth: narrow(view.containerWidth) ? view.containerWidth : undefined,
      ...(view.typeKey && selected !== "bpmn" && { typeKey: {
        width: Math.max(1, Math.min(560, view.containerWidth || initialKeyWidth)),
        viewportWidth: view.containerWidth, locale: view.locale,
      } }),
      label: view.label,
      collapsed: folded, editable, layoutLabel: editable ? view.label ?? 18 : undefined,
    };
    let plan = planScene(graph, options);
    if (editable && !layout.phone) {
      const width = view.containerWidth || Infinity;
      for (let attempt = 0; attempt < 5; attempt++) {
        const zoom = Math.min(width / plan.width, plan.maxDisplayScale);
        const font = Math.min(64, Math.ceil(12.2 / zoom));
        if (font <= (options.label ?? 18)) break;
        options.label = font;
        plan = planScene(graph, options);
      }
      if (narrow(width)) plan = fitEditableText(plan, width, adapter.id);
    }
    if (!editable && !layout.phone && fit && id === "architecture" && (selected === "atlas" || selected === "archimate") &&
        "document" in source && source.authored && narrow(view.containerWidth)) {
      plan = fitRetainedTitles(plan, view.containerWidth!);
    }
    if (!positioned || selected !== "bpmn") return plan;
    return { ...plan, commands: [id === "file" ? { layout: "workflow", label: labels.arrange } : { layout: "file", label: labels.restorePositions }] };
  }
  return { graph, file, opening, selected, labels, id, finish, phone, choice, editable };
}

export async function loadPhoneLayout() {
  return (await import("./layouts/dossierPortrait.js")).phonePortrait;
}
