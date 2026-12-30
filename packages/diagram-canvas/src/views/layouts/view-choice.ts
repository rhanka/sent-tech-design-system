import type { DiagramPlacement } from "@sentropic/diagram-core";
import type { Layout, LayoutInput, LayoutPlan, Rect } from "../model.js";
import { authoredRoute } from "./retained.js";

export function flatLayout(base: Layout, byMessageOrder = false): Layout {
  return { ...base, prepare(graph) {
    const flat = { ...graph, cards: graph.cards.map(card => ({ ...card, parent: undefined, container: undefined })) };
    if (!byMessageOrder) return flat;
    return base.prepare!({ ...flat, links: [...flat.links].sort((a, b) =>
      (a.messageOrder ?? Infinity) - (b.messageOrder ?? Infinity)) });
  } };
}

export function manualLayout(base: Layout, computedGroups?: ReadonlySet<string | undefined>, locks?: DiagramPlacement["locks"]): Layout {
  return {
    ...base,
    place(input) {
      const plan = base.place(input);
      const boxes = new Map(plan.boxes);
      const moved = new Set<string>();
      for (const card of input.graph.cards) {
        if (!card.manual) continue;
        const box = boxes.get(card.id);
        if (!box) continue;
        const { x, y } = card.manual;
        // A computed group owns its frame size unless a placement lock sets it.
        const autoSize = computedGroups?.has(card.id);
        const lock = locks?.[card.id];
        const width = autoSize ? lock?.w ?? box.width : card.manual.width;
        const height = autoSize ? lock?.h ?? box.height : card.manual.height;
        if (box.x === x && box.y === y && box.width >= width && box.height >= height) continue;
        boxes.set(card.id, { x, y, width: Math.max(box.width, width), height: Math.max(box.height, height) });
        moved.add(card.id);
      }
      const routes = new Map(plan.routes), fixedRoutes = new Set(plan.fixedRoutes);
      const labels = new Map(plan.labels), joins = new Set(plan.joins), gates = new Map(plan.gates);
      for (const link of input.graph.links) {
        const from = boxes.get(link.from), to = boxes.get(link.to);
        if (!from || !to) continue;
        const hint = link.authored;
        if (hint && (hint.bends?.length || !plan.routes?.has(link.id) && (hint.fromPort || hint.toPort))) {
          routes.set(link.id, authoredRoute(from, to, hint));
          fixedRoutes.add(link.id);
        } else if (moved.has(link.from) || moved.has(link.to)) {
          routes.delete(link.id);
          fixedRoutes.delete(link.id);
        } else continue;
        labels.delete(link.id);
        joins.delete(link.id);
        gates.delete(link.id);
      }
      return { ...plan, boxes, routes, fixedRoutes, labels, joins, ...(plan.gates && { gates }) };
    },
  };
}

export function spaceLanes(base: Layout, gap: number): Layout {
  return { ...base, place: input => laneSpacing(base.place(input), input, gap) };
}

function laneSpacing(plan: LayoutPlan, input: LayoutInput, gap: number): LayoutPlan {
  const cards = input.graph.cards, boxes = new Map(plan.boxes);
  const headers = new Map(plan.headers);
  const families = new Map<string | undefined, string[]>();
  const children = new Map<string, string[]>();
  for (const card of cards) {
    if (!boxes.has(card.id)) continue;
    if (card.container && (card.type === "lane" || card.type === "pool")) headers.set(card.id, "left");
    if (card.type === "lane") families.set(card.parent, [...families.get(card.parent) ?? [], card.id]);
    if (card.parent) children.set(card.parent, [...children.get(card.parent) ?? [], card.id]);
  }
  const offsets = new Map<string, number>();
  const shift = (id: string, dy: number) => {
    const box = boxes.get(id);
    if (!box) return;
    boxes.set(id, { ...box, y: box.y + dy });
    offsets.set(id, (offsets.get(id) ?? 0) + dy);
    for (const child of children.get(id) ?? []) shift(child, dy);
  };
  for (const [parent, lanes] of families) {
    const bands = lanes.sort((a, b) => boxes.get(a)!.y - boxes.get(b)!.y);
    let previous: Rect | undefined;
    for (const id of bands) {
      const box = boxes.get(id)!;
      if (previous && previous.x < box.x + box.width && box.x < previous.x + previous.width) {
        const next = previous.y + previous.height + gap;
        const y = gap ? Math.max(box.y, next) : next;
        if (y !== box.y) shift(id, y - box.y);
      }
      previous = boxes.get(id)!;
    }
    const pool = parent && boxes.get(parent);
    if (pool) {
      const bottom = Math.max(...bands.map(id => {
        const box = boxes.get(id)!;
        return box.y + box.height;
      }));
      boxes.set(parent, { ...pool, height: Math.max(pool.height, bottom - pool.y) });
    }
  }
  if (!offsets.size) return { ...plan, boxes, headers };
  const routes = new Map(plan.routes);
  for (const { id, from, to } of [...input.graph.links, ...plan.drawingLinks ?? []]) {
    const route = routes.get(id);
    const start = offsets.get(from) ?? 0, end = offsets.get(to) ?? 0;
    if (!route?.length || (!start && !end)) continue;
    const first = route[0]!.y, span = route.at(-1)!.y - first;
    routes.set(id, route.map((point, i) => {
      const progress = span ? Math.min(1, Math.max(0, (point.y - first) / span)) : i / Math.max(1, route.length - 1);
      return { x: point.x, y: point.y + start + (end - start) * progress };
    }));
  }
  const fixedLabels = plan.fixedLabels && new Map([...plan.fixedLabels].map(([id, label]) =>
    [id, { ...label, y: label.y + (offsets.get(id) ?? 0) }]));
  return { ...plan, boxes, headers, routes, ...(fixedLabels && { fixedLabels }) };
}
