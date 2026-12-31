// The positions of a BPMN file. The drawing is the one of the file; opening or folding a container
// stretches the plane at that place, so everything after it is pushed and every route keeps its shape.
import type { Card, Layout, LayoutInput, LayoutPlan, Link, Rect, Side, Vec } from "../model.js";
import { authoredBend } from "../model.js";
import { hierarchy, PAD, ranksOf, shift } from "./tools.js";
import { workflow } from "./workflow.js";

export interface FilePositions {
  readonly boxes: ReadonlyMap<string, Rect>;
  readonly routes: ReadonlyMap<string, readonly Vec[]>;
  readonly ends: ReadonlyMap<string, readonly [string, string]>;
  readonly labels: ReadonlyMap<string, Rect>;
  readonly drawingLinks: readonly Link[];
}
const centre = (box: Rect): Vec => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const waypoints = (points: readonly Vec[]): Vec[] =>
  points.map((p, i) => i > 0 && i < points.length - 1 ? { ...p, [authoredBend]: i - 1 } : p);
export const imported = (file: FilePositions, opening = true): Layout => ({
  /** Titles under events keep the width BPMN tools give them. */
  prepare: (graph) => ({ ...graph, cards: graph.cards.map((card) => ({ ...card, pins: { ...card.pins, placed: true } })) }),
  place(input: LayoutInput) {
    const { graph } = input, h = hierarchy(graph);
    const boxes = new Map<string, Rect>(), headers = new Map<string, Side>();
    for (const card of graph.cards) { const box = file.boxes.get(card.id); if (box) boxes.set(card.id, box); if (h.band(card)) headers.set(card.id, card.type === "group" ? "top" : "left"); }
    // A missing lane can still contain positioned tasks. Infer its frame
    // from those children before assigning workflow blocks to empty areas.
    function infer(card: Card) {
      if (!h.open(card)) return;
      for (const child of h.children(card.id)) infer(child);
      if (boxes.has(card.id)) return;
      const placed = h.children(card.id).flatMap(child => boxes.get(child.id) ?? []);
      if (!placed.length) return;
      const frame = input.frame(card.id, headers.get(card.id) ?? "top");
      const x = Math.min(...placed.map(b => b.x)) - frame.left - PAD;
      const y = Math.min(...placed.map(b => b.y)) - frame.top - PAD;
      const width = Math.max(...placed.map(b => b.x + b.width)) + PAD + frame.right - x;
      const height = Math.max(...placed.map(b => b.y + b.height)) + PAD + frame.bottom - y;
      boxes.set(card.id, { x, y, width, height });
    }
    if (opening) for (const root of h.roots) infer(root);

    // Only the outermost missing frame owns a replacement block. A placed
    // sibling, even in the same pool, keeps its coordinates and DI routes.
    const detached = new Set<string>();
    const blocks = new Map<string, LayoutPlan>();
    function collect(card: Card, members: Card[]) {
      members.push(card);
      detached.add(card.id);
      boxes.delete(card.id);
      for (const child of h.children(card.id)) collect(child, members);
    }
    function visit(card: Card) {
      if (!h.open(card)) return;
      if (boxes.has(card.id)) {
        for (const child of h.children(card.id)) visit(child);
        return;
      }
      const cards: Card[] = [];
      collect(card, cards);
      const ids = new Set(cards.map(item => item.id));
      const links = graph.links.filter(link => ids.has(link.from) && ids.has(link.to));
      cards[0] = { ...card, parent: undefined };
      blocks.set(card.id, workflow.place({ ...input, graph: workflow.prepare!({ cards, links }) }));
    }
    for (const root of h.roots) visit(root);
    const sizeOf = (id: string) => blocks.get(id)?.boxes.get(id) ?? input.size(id);
    const kept = graph.links.filter((link) => {
      const ends = file.ends.get(link.id);
      return boxes.has(link.from) && boxes.has(link.to) && ends && ends[0] === link.from && ends[1] === link.to && (file.routes.get(link.id)?.length ?? 0) >= 2;
    });
    let routes = new Map<string, Vec[]>(kept.map((link) => [link.id, waypoints(file.routes.get(link.id)!)]));

    const stretch = (id: string, width: number, height: number, append = false) => {
      const old = boxes.get(id)!, dw = width - old.width, dh = height - old.height;
      if (Math.abs(dw) < 0.001 && Math.abs(dh) < 0.001) return;
      const before = new Map(boxes);
      const f = (at: number, from: number, size: number, more: number) => at + more * Math.min(1, Math.max(0, (at - from) / size));
      const fx = (x: number) => append ? x + (x >= old.x + old.width ? dw : 0) : f(x, old.x, old.width, dw);
      const fy = (y: number) => f(y, old.y, old.height, dh);
      for (const [key, box] of before) {
        const card = h.card(key);
        if (h.open(card) || key === id || input.size(key).elastic || card.pins?.band === true) boxes.set(key, { x: fx(box.x), y: fy(box.y), width: fx(box.x + box.width) - fx(box.x), height: fy(box.y + box.height) - fy(box.y) });
        else { const at = centre(box); boxes.set(key, { ...box, x: fx(at.x) - box.width / 2, y: fy(at.y) - box.height / 2 }); }
      }
      // A route follows its cards: the ends keep their place on the side, the turns keep their direction.
      const seat = (link: Link, end: 0 | 1, point: Vec): Vec => {
        const key = end === 0 ? link.from : link.to, a = before.get(key)!, b = boxes.get(key)!, own = h.card(key);
        if (key === id || h.open(own) || input.size(key).elastic) return { x: fx(point.x), y: fy(point.y) };
        return { x: point.x + centre(b).x - centre(a).x, y: point.y + centre(b).y - centre(a).y };
      };
      routes = new Map(kept.map((link) => {
        const from = routes.get(link.id)!, last = from.length - 1;
        const to = from.map((point, i) => (i === 0 ? seat(link, 0, point) : i === last ? seat(link, 1, point) : { ...point, x: fx(point.x), y: fy(point.y) }));
        for (const [end, next] of [[0, 1], [last, last - 1]] as const) {
          if (last < 2) continue;
          if (Math.abs(from[end]!.x - from[next]!.x) < 0.5) to[next] = { ...to[next]!, x: to[end]!.x }; else if (Math.abs(from[end]!.y - from[next]!.y) < 0.5) to[next] = { ...to[next]!, y: to[end]!.y };
        }
        // Two points that shared a line share it again: the message end on a pool is the one that slides.
        if (last === 1) {
          const slide = input.size(link.from).elastic ? 0 : 1;
          if (Math.abs(from[0]!.x - from[1]!.x) < 0.5) to[slide] = { ...to[slide]!, x: to[1 - slide]!.x }; else if (Math.abs(from[0]!.y - from[1]!.y) < 0.5) to[slide] = { ...to[slide]!, y: to[1 - slide]!.y };
        }
        return [link.id, to];
      }));
    };
    for (const card of graph.cards) {
      if (detached.has(card.id)) continue;
      const box = boxes.get(card.id);
      if (!box) continue;
      const size = input.size(card.id);
      if (!opening && !h.open(card) && (size.width > box.width || size.height > box.height)) {
        stretch(card.id, Math.max(box.width, size.width), Math.max(box.height, size.height));
      }
      if (!opening && card.pins?.band === true && !h.open(card) && card.footer !== undefined) {
        // A folded lane keeps its place in the pool, as a card at the start of the band.
        stretch(card.id, Math.max(box.width, size.width), size.height + (size.elastic ? 0 : 28));
        if (!size.elastic) { const now = boxes.get(card.id)!; boxes.set(card.id, { x: now.x + 14, y: now.y + 14, width: size.width, height: size.height }); }
      } else if (h.open(card) && h.children(card.id).some((child) => !boxes.has(child.id))) {
        // Keep the positioned siblings. A newly opened sub-process with no
        // child DI uses its whole row, otherwise extend the existing row.
        const children = h.children(card.id);
        const steps = children.filter(child => !boxes.has(child.id));
        const side = headers.get(card.id) ?? "top";
        const rank = ranksOf(steps, graph.links), frame = input.frame(card.id, side);
        const append = steps.length < children.length;

        steps.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
        const tall = Math.max(...steps.map((step) => sizeOf(step.id).height));
        const width = steps.reduce((sum, step) => sum + sizeOf(step.id).width, 0) + 84 * (steps.length - 1);
        // Prefer unused rows inside the existing DI frame. In particular a
        // missing lane often leaves just such a gap between two placed lanes.
        const local = steps.some(step => blocks.has(step.id));
        const siblings = children.flatMap(child => boxes.get(child.id) ?? []);
        const start = !append ? frame.left : opening
          ? Math.max(...siblings.map(b => b.x + b.width - box.x)) + 84
          : box.width;
        const row = local && width + frame.left + 2 * PAD <= box.width
          ? [box.y + frame.top, ...siblings.map(b => b.y + b.height)].sort((a, b) => a - b)
            .find(y => y + tall + 30 <= box.y + box.height - frame.bottom
              && siblings.every(b => b.y >= y + tall + 30 || b.y + b.height <= y))
          : undefined;
        const w = Math.max(box.width, (row === undefined ? start : frame.left) + width + 2 * PAD, side === "top" ? frame.least : 0);
        const height = Math.max(box.height, frame.top + 16 + tall + frame.bottom + 14, side === "left" ? frame.least : 0);
        if (opening) {
          if (!file.boxes.has(card.id)) boxes.set(card.id, { ...box, width: w, height });
        } else if (local) {
          // Expand only the enclosing frames. Stretching the plane here
          // would move unrelated pools and their waypoints.
          boxes.set(card.id, { ...box, width: w, height });
          let parent = card.parent;
          while (parent && boxes.has(parent)) {
            const outer = boxes.get(parent)!;
            boxes.set(parent, { ...outer, width: Math.max(outer.width, box.x + w - outer.x), height: Math.max(outer.height, box.y + height - outer.y) });
            parent = h.card(parent).parent;
          }
        } else stretch(card.id, w, height, append);
        const at = boxes.get(card.id)!;
        let x = Math.max(at.x + at.width - width - PAD, at.x + (row === undefined ? start : frame.left));
        for (const step of steps) {
          const own = sizeOf(step.id);
          const y = (row ?? at.y + frame.top) + 16 + (tall - own.height) / 2;
          boxes.set(step.id, { x, y, width: own.width, height: own.height });
          x += own.width + 84;
        }
      } else if (!opening && h.open(card)) {
        const side = headers.get(card.id) ?? "top";
        const { least } = input.frame(card.id, side);
        if (side === "top" && least > box.width) stretch(card.id, least, box.height);
        if (side === "left" && least > box.height) stretch(card.id, box.width, least);
      }
    }
    // Top-level elements without DI occupy a new block beside the file.
    const missing = h.roots.filter(card => !boxes.has(card.id) && !blocks.has(card.id));
    if (missing.length) {
      const ids = new Set(missing.map(card => card.id));
      const links = graph.links.filter(link => ids.has(link.from) && ids.has(link.to));
      const extra = workflow.place({ ...input, graph: workflow.prepare!({ cards: missing, links }) });
      const right = Math.max(0, ...[...boxes.values()].map(box => box.x + box.width)) + 104;
      const top = boxes.size ? Math.min(...[...boxes.values()].map(box => box.y)) : 0;
      for (const [id, box] of extra.boxes) boxes.set(id, { ...box, x: right + box.x, y: top + box.y });
    }
    for (const [root, block] of blocks) {
      const base = block.boxes.get(root)!;
      const anchor = boxes.get(root);
      const x = anchor?.x ?? (boxes.size ? Math.max(...[...boxes.values()].map(b => b.x + b.width)) + 104 : 0);
      const y = anchor?.y ?? (boxes.size ? Math.min(...[...boxes.values()].map(b => b.y)) : 0);
      for (const [id, box] of block.boxes) boxes.set(id, shift(box, x - base.x, y - base.y));
      for (const [id, side] of block.headers ?? []) headers.set(id, side);
      for (const [id, points] of block.routes ?? []) routes.set(id, points.map(p => ({ x: p.x + x - base.x, y: p.y + y - base.y })));
    }
    if (opening) {
      // Authored strokes can also end on another stroke.
      const fixedRoutes = new Set<string>();
      for (const link of [...graph.links, ...file.drawingLinks]) {
        const points = file.routes.get(link.id), ends = file.ends.get(link.id);
        if (!points || (ends && (!file.boxes.has(link.from) || !file.boxes.has(link.to)
          || ends[0] !== link.from || ends[1] !== link.to))) continue;
        routes.set(link.id, waypoints(points));
        fixedRoutes.add(link.id);
      }
      return { boxes, headers, guides: [], routes, fixedRoutes, fixedLabels: file.labels, drawingLinks: file.drawingLinks };
    }
    // A message between two full-width cards keeps the column it has in the file.
    const gates = new Map<string, number>();
    for (const link of graph.links) if (!routes.has(link.id) && input.size(link.from).elastic && input.size(link.to).elastic) { const points = file.routes.get(link.id); if (points) gates.set(link.id, points[0]!.x); }
    return { boxes, headers, guides: [], routes, gates, fixedRoutes: new Set(kept.map(link => link.id)) };
  },
});
/** Marks lanes and pools, so that a folded one keeps its place in the drawing of the file. */
export const banded = (card: Card): Card => (card.type === "lane" || card.type === "pool" ? { ...card, pins: { ...card.pins, band: true } } : card);

/** Saved file anchors use the same placement path as diagram interchange. */
export function retainedFile(opening: boolean): Layout {
  return {
    prepare: graph => ({ ...graph, cards: graph.cards.map(banded) }),
    place(input) {
      const boxes = new Map(input.graph.cards.flatMap(card => card.manual ? [[card.id, card.manual] as const] : []));
      return imported({ boxes, routes: new Map(), ends: new Map(), labels: new Map(), drawingLinks: [] }, opening).place(input);
    },
  };
}
