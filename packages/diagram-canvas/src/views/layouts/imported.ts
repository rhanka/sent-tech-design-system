// The positions of a BPMN file. The drawing is the one of the file; opening or folding a container
// stretches the plane at that place, so everything after it is pushed and every route keeps its shape.
import type { Card, Layout, LayoutInput, Link, Rect, Side, Vec } from "../model.js";
import { hierarchy, PAD, ranksOf } from "./tools.js";
import { workflow } from "./workflow.js";

export interface FilePositions { readonly boxes: ReadonlyMap<string, Rect>; readonly routes: ReadonlyMap<string, readonly Vec[]>; readonly ends: ReadonlyMap<string, readonly [string, string]> }
const centre = (box: Rect): Vec => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
export const imported = (file: FilePositions): Layout => ({
  /** Titles under events keep the width BPMN tools give them. */
  prepare: (graph) => ({ ...graph, cards: graph.cards.map((card) => ({ ...card, pins: { ...card.pins, placed: true } })) }),
  place(input: LayoutInput) {
    const { graph } = input, h = hierarchy(graph);
    const boxes = new Map<string, Rect>(), headers = new Map<string, Side>();
    for (const card of graph.cards) { const box = file.boxes.get(card.id); if (box) boxes.set(card.id, box); if (h.band(card)) headers.set(card.id, card.type === "group" ? "top" : "left"); }
    // A missing frame cannot anchor its children. Arrange that hierarchy together.
    if (graph.cards.some(card => h.open(card) && !boxes.has(card.id))) {
      return workflow.place({ ...input, graph: workflow.prepare!(graph) });
    }
    const kept = graph.links.filter((link) => {
      const ends = file.ends.get(link.id);
      return boxes.has(link.from) && boxes.has(link.to) && ends && ends[0] === link.from && ends[1] === link.to && (file.routes.get(link.id)?.length ?? 0) >= 2;
    });
    let routes = new Map<string, Vec[]>(kept.map((link) => [link.id, [...file.routes.get(link.id)!]]));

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
        const to = from.map((point, i) => (i === 0 ? seat(link, 0, point) : i === last ? seat(link, 1, point) : { x: fx(point.x), y: fy(point.y) }));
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
      const box = boxes.get(card.id);
      if (!box) continue;
      const size = input.size(card.id);
      if (!h.open(card) && (size.width > box.width || size.height > box.height)) {
        stretch(card.id, Math.max(box.width, size.width), Math.max(box.height, size.height));
      }
      if (card.pins?.band === true && !h.open(card) && card.footer !== undefined) {
        // A folded lane keeps its place in the pool, as a card at the start of the band.
        stretch(card.id, Math.max(box.width, size.width), size.height + (size.elastic ? 0 : 28));
        if (!size.elastic) { const now = boxes.get(card.id)!; boxes.set(card.id, { x: now.x + 14, y: now.y + 14, width: size.width, height: size.height }); }
      } else if (h.open(card) && h.children(card.id).some((child) => !file.boxes.has(child.id))) {
        // Keep the positioned siblings. A newly opened sub-process with no
        // child DI uses its whole row, otherwise extend the existing row.
        const children = h.children(card.id);
        const steps = children.filter(child => !boxes.has(child.id));
        const side = headers.get(card.id) ?? "top";
        const rank = ranksOf(steps, graph.links), frame = input.frame(card.id, side);
        const append = steps.length < children.length;
        const start = append ? box.width : frame.left;
        steps.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
        const tall = Math.max(...steps.map((step) => input.size(step.id).height));
        const width = steps.reduce((sum, step) => sum + input.size(step.id).width, 0) + 84 * (steps.length - 1);
        stretch(card.id, Math.max(box.width, start + width + 2 * PAD, side === "top" ? frame.least : 0),
          Math.max(box.height, frame.top + 16 + tall + frame.bottom + 14, side === "left" ? frame.least : 0), append);
        const at = boxes.get(card.id)!;
        let x = at.x + at.width - width - PAD;
        for (const step of steps) { const own = input.size(step.id); boxes.set(step.id, { x, y: at.y + frame.top + 16 + (tall - own.height) / 2, ...own }); x += own.width + 84; }
      } else if (h.open(card)) {
        const side = headers.get(card.id) ?? "top";
        const { least } = input.frame(card.id, side);
        if (side === "top" && least > box.width) stretch(card.id, least, box.height);
        if (side === "left" && least > box.height) stretch(card.id, box.width, least);
      }
    }
    // Top-level elements without DI occupy a new block beside the file.
    const missing = h.roots.filter(card => !boxes.has(card.id));
    if (missing.length) {
      const ids = new Set(missing.map(card => card.id));
      const links = graph.links.filter(link => ids.has(link.from) && ids.has(link.to));
      const extra = workflow.place({ ...input, graph: workflow.prepare!({ cards: missing, links }) });
      const right = Math.max(0, ...[...boxes.values()].map(box => box.x + box.width)) + 104;
      const top = boxes.size ? Math.min(...[...boxes.values()].map(box => box.y)) : 0;
      for (const [id, box] of extra.boxes) boxes.set(id, { ...box, x: right + box.x, y: top + box.y });
    }
    // A message between two full-width cards keeps the column it has in the file.
    const gates = new Map<string, number>();
    for (const link of graph.links) if (!routes.has(link.id) && input.size(link.from).elastic && input.size(link.to).elastic) { const points = file.routes.get(link.id); if (points) gates.set(link.id, points[0]!.x); }
    return { boxes, headers, guides: [], routes, gates };
  },
});
/** Marks lanes and pools, so that a folded one keeps its place in the drawing of the file. */
export const banded = (card: Card): Card => (card.type === "lane" || card.type === "pool" ? { ...card, pins: { ...card.pins, band: true } } : card);
