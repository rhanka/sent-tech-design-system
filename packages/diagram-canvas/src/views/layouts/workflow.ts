// Process flow. Lanes are rows, steps advance from left to right, a lane keeps its header on its left
// so that a link enters from above without meeting a header. A sub-process that is open is a step
// with steps inside.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Guide, Layout, LayoutInput, Rect, Side, Vec } from "../model.js";
import { centres, extent, hierarchy, labelGap, PAD, ranksOf, shift, tracks, type Slot } from "./tools.js";

/** Cards beside the flow: they never take a column of their own. */
const SIDE = new Set(["data", "data-input", "data-output", "document", "annotation"]);
const COLUMN_GAP = spacing.gapMin, ROOT_GAP = spacing.zoneGutter, ROW_GAP = spacing.labelBand;

interface Placed { readonly boxes: Map<string, Rect>; readonly headers: Map<string, Side> }

const flow: Layout = {
  /** Columns are read on the whole process: folding a lane never reorders the others. */
  prepare(graph) {
    const h = hierarchy(graph);
    const steps = graph.cards.filter((card) => !card.attach && !h.band(card) && !SIDE.has(card.type) && (card.parent === undefined || h.band(h.card(card.parent))));
    const rank = ranksOf(steps, graph.links);
    // What a step reads or writes takes the column of the step, even when the step is folded away.
    const step = (id: string | undefined): string | undefined => (id === undefined || rank.has(id) ? id : step(h.card(id)?.parent));
    const column = (card: Card): number | undefined => { const link = graph.links.find((item) => item.from === card.id || item.to === card.id), near = link && step(link.from === card.id ? link.to : link.from); return near === undefined ? undefined : rank.get(near); };
    return { ...graph, cards: graph.cards.map((card) => { const at = rank.get(card.id) ?? (SIDE.has(card.type) ? card.rank ?? column(card) : undefined); return h.band(card) ? { ...card, pins: { ...card.pins, row: true } } : at === undefined ? card : { ...card, rank: at }; }) };
  },
  place(input: LayoutInput) {
    const { graph } = input;
    const h = hierarchy(graph);
    const headers = new Map<string, Side>();
    const inner = new Map<string, Placed & { width: number; height: number }>();

    /** An open sub-process becomes one step, sized by the steps it holds. */
    const inline = (card: Card): void => {
      const steps = h.children(card.id);
      for (const step of steps) if (h.open(step)) inline(step);
      const rank = ranksOf(steps, graph.links);
      const cells = seats(steps, rank);
      const cols = tracks(cells.map((cell) => ({ at: cell.col, extent: reach(cell.id).x })));
      const rows = tracks(cells.map((cell) => ({ at: cell.row, extent: reach(cell.id).y })));
      const frame = input.frame(card.id, "top");
      const x = centres(cols, (a, b) => gapBetween(cells, a, b)), width = Math.max(x.length + 2 * PAD, frame.least);
      const y = centres(rows, () => ROW_GAP + 20, frame.top + 22);
      const boxes = new Map<string, Rect>(), own = new Map<string, Side>([[card.id, "top"]]);
      for (const cell of cells) put(cell.id, (width - x.length) / 2 + x.at.get(cell.col)!, y.at.get(cell.row)!, boxes, own);
      inner.set(card.id, { boxes, headers: own, width, height: frame.top + 22 + y.length + Math.max(22, frame.bottom + 14) });
    };
    const sizeOf = (id: string) => inner.get(id) ?? input.size(id);
    const reach = (id: string): { x: Slot; y: Slot } => {
      const own = inner.get(id);
      return own ? { x: { before: own.width / 2, after: own.width / 2 }, y: { before: own.height / 2, after: own.height / 2 + input.margin(id).bottom } } : extent(input, id);
    };
    const put = (id: string, cx: number, cy: number, boxes: Map<string, Rect>, own: Map<string, Side>) => {
      const { width, height } = sizeOf(id), nested = inner.get(id);
      const at = { x: cx - width / 2, y: cy - height / 2, width, height };
      boxes.set(id, at);
      if (nested) { for (const [key, box] of nested.boxes) boxes.set(key, shift(box, at.x, at.y)); for (const [key, side] of nested.headers) own.set(key, side); }
    };
    /** One seat per step: its column, then the first free row of its lane. What a step reads or writes sits under it. */
    function seats(steps: readonly Card[], rank: ReadonlyMap<string, number>) {
      const taken = new Set<string>(), busy = new Set<number>(), firstFree = new Map<number, number>();
      const flowing = steps.filter((step) => !SIDE.has(step.type)), side = steps.filter((step) => SIDE.has(step.type));
      const placed = flowing.map(seat);
      const under = side.map((step) => {
        const col = step.rank ?? 0;
        const order = [0, -1, 1, 2].map((shift) => col + shift).filter((at) => at >= 0);
        const at = order.find((value) => !busy.has(value)) ?? col;
        let row = 1;
        while (taken.has(`${at}:${row}`)) row += 1;
        taken.add(`${at}:${row}`); busy.add(at);
        return { id: step.id, col: at, row };
      });
      return [...placed, ...under];
      function seat(step: Card) {
        const col = rank.get(step.id) ?? 0;
        let row = step.order || firstFree.get(col) || 0;
        while (taken.has(`${col}:${row}`)) row += 1;
        taken.add(`${col}:${row}`);
        if (!step.order) firstFree.set(col, row + 1);
        return { id: step.id, col, row };
      }
    }
    function gapBetween(cells: readonly { id: string; col: number }[], a: number, b: number) {
      const col = new Map(cells.map((cell) => [cell.id, cell.col]));
      return labelGap(input, graph.links, (link) => { const p = col.get(link.from), q = col.get(link.to); return p !== undefined && q !== undefined && p !== q && (p < q ? p === a : q === a && p === b); }, COLUMN_GAP);
    }

    const bands = graph.cards.filter((card) => h.band(card));
    const inBand = (card: Card) => card.parent !== undefined && bands.some((band) => band.id === card.parent);
    const roots = new Set(h.roots);
    const steps = graph.cards.filter((card) => card.attach === undefined && !h.band(card) && (inBand(card) || roots.has(card)) && !input.size(card.id).elastic);
    for (const step of steps) if (h.open(step)) inline(step);
    const rank = ranksOf(steps, graph.links);
    const lane = new Map<string, ReturnType<typeof seats>>();
    for (const band of bands) lane.set(band.id, seats(h.children(band.id).filter((card) => !h.band(card) && !input.size(card.id).elastic), rank));
    // A folded lane keeps its row, between its neighbours.
    const lone = (card: Card) => !h.band(card) && !input.size(card.id).elastic && card.pins?.row === true;
    const free = h.roots.filter((card) => !h.band(card) && !input.size(card.id).elastic && !lone(card));
    lane.set("rows", seats(h.roots.filter(lone), rank));
    lane.set("", seats(free, rank));
    const cells = [...lane.values()].flat();

    // Header side of a band: a lane on the left; a pool where its header costs the least.
    const side = (card: Card): Side => (h.children(card.id).some((child) => h.band(child)) && input.frame(card.id, "left").left > 100 ? "top" : "left");
    const left = (card: Card): number => { const own = side(card) === "left" ? input.frame(card.id, "left").left : 0; const up = card.parent === undefined ? undefined : bands.find((band) => band.id === card.parent); return own + (up ? left(up) + input.gap : 0); };
    const x0 = Math.max(0, ...bands.map(left)) + PAD;
    const x = centres(tracks(cells.map((cell) => ({ at: cell.col, extent: reach(cell.id).x }))), (a, b) => gapBetween(cells, a, b), x0);
    const nesting = (card: Card): number => (card.parent !== undefined && bands.some((band) => band.id === card.parent) ? 1 + nesting(h.card(card.parent)) : 0);
    const depth = Math.max(0, ...bands.map(nesting));
    // When everything is folded, the strips keep the look of a drawing, not of a card.
    const right = Math.max(x0 + x.length + PAD + 28, ...bands.filter((card) => side(card) === "top").map((card) => input.frame(card.id, "top").least), ...graph.cards.filter((card) => input.size(card.id).elastic).map((card) => Math.max(1100, input.size(card.id).width)));

    const boxes = new Map<string, Rect>();
    let y = 0;
    const row = (id: string, top: number): number => {
      const mine = lane.get(id) ?? [];
      if (mine.length === 0) return 0;
      const beside = mine.filter((cell) => SIDE.has(h.card(cell.id).type)), flowing = mine.filter((cell) => !beside.includes(cell));
      const rows = centres(tracks(flowing.map((cell) => ({ at: cell.row, extent: reach(cell.id).y }))), () => ROW_GAP, top), foot = new Map<number, number>();
      let bottom = top;
      const low = (cell: (typeof mine)[number], cy: number) => { const end = cy + reach(cell.id).y.after; put(cell.id, x.at.get(cell.col)!, cy, boxes, headers); foot.set(cell.col, Math.max(foot.get(cell.col) ?? top, end)); bottom = Math.max(bottom, end); };
      for (const cell of flowing) low(cell, rows.at.get(cell.row)!);
      // What a step reads or writes hangs right under it; neighbours at about the same height share one line.
      const floor = bottom;
      for (const level of [...new Set(beside.map((cell) => cell.row))].sort((a, b) => a - b)) {
        const seats = beside.filter((cell) => cell.row === level).map((cell) => ({ cell, cy: (foot.get(cell.col) ?? floor) + ROW_GAP + 26 + reach(cell.id).y.before })).sort((a, b) => a.cy - b.cy);
        for (let from = 0; from < seats.length;) {
          let to = from;
          while (to + 1 < seats.length && seats[to + 1]!.cy - seats[to]!.cy < 130) to += 1;
          for (const seat of seats.slice(from, to + 1)) low(seat.cell, seats[to]!.cy);
          from = to + 1;
        }
      }
      return bottom - top;
    };
    const place = (card: Card, at: number, top: number, end: number): number => {
      const where = side(card), frame = input.frame(card.id, where);
      headers.set(card.id, where);
      let cursor = top + frame.top;
      const nested = h.children(card.id).filter((child) => h.band(child) || input.size(child.id).elastic);
      // Next to a full-width strip, the arrow and its label need more air.
      const siblings = card.parent === undefined ? h.roots : h.children(card.parent);
      const foldedSibling = siblings.some(other => input.size(other.id).elastic && other.id !== card.id);
      const adjacent = input.gap === 0 && card.type === "lane" && siblings.some(other => other.type === "lane" && other.id !== card.id);
      // At a folded sibling the whole label and head fit in this one margin.
      const air = adjacent && (card.parent === undefined || foldedSibling)
        ? Math.max(68, ...graph.links.filter(l => l.label).map(l => input.labelSize(l).height + (foldedSibling ? 48 : 28)))
        : foldedSibling && card.parent !== undefined ? 62 : 26;
      if (nested.length === 0) {
        // The steps stay in the middle of a lane that its header makes taller.
        const tall = row(card.id, cursor + air), spare = where === "left" ? Math.max(0, frame.least - frame.top - frame.bottom - tall - 2 * air) / 2 : 0;
        if (spare > 0) row(card.id, cursor + air + spare);
        cursor += tall + 2 * (air + spare);
      }
      else {
        // Lanes in the order of the content; a folded lane is a card, on its own row.
        for (const child of h.children(card.id)) {
          cursor += input.gap;
          if (h.band(child)) cursor += place(child, at + frame.left + input.gap, cursor, end - input.gap);
          else if (input.size(child.id).elastic) { const { height } = input.size(child.id); boxes.set(child.id, { x: at + frame.left + input.gap, y: cursor, width: end - at - frame.left - 2 * input.gap, height }); cursor += height; }
          else {
            const seat = lane.get(card.id)!.find((cell) => cell.id === child.id)!, need = reach(child.id).y;
            put(child.id, x.at.get(seat.col)!, cursor + 14 + need.before, boxes, headers);
            cursor += need.before + need.after + 28;
          }
        }
        cursor += input.gap;
      }
      const height = Math.max(cursor - top + frame.bottom, where === "left" ? frame.least : 0);
      boxes.set(card.id, { x: at, y: top, width: end - at, height });
      return height;
    };
    const end = right + depth * input.gap;
    const linked = (a: Card, b: Card) => { const inside = (id: string, root: string): boolean => id === root || (h.card(id)?.parent !== undefined && inside(h.card(id).parent!, root)); return graph.links.some((link) => (inside(link.from, a.id) && inside(link.to, b.id)) || (inside(link.from, b.id) && inside(link.to, a.id))); };
    const stack = h.roots.filter((card) => h.band(card) || input.size(card.id).elastic || lone(card));
    stack.forEach((card, index) => {
      if (index > 0) {
        const previous = stack[index - 1]!;
        const lanes = previous.type === "lane" && card.type === "lane";
        const pools = previous.type === "pool" && card.type === "pool";
        y += lanes && input.gap === 0 ? 0 : pools || linked(previous, card) ? ROOT_GAP : Math.max(input.gap, 18);
      }
      if (h.band(card)) y += place(card, 0, y, end);
      else if (lone(card)) { const seat = lane.get("rows")!.find((cell) => cell.id === card.id)!, need = reach(card.id).y; put(card.id, x.at.get(seat.col)!, y + 14 + need.before, boxes, headers); y += need.before + need.after + 28; }
      else { const height = input.size(card.id).height; boxes.set(card.id, { x: 0, y, width: end, height }); y += height; }
    });
    if (free.length > 0) row("", stack.length > 0 ? y + ROOT_GAP : 0);

    // A line between a step and what it reads or writes is short and straight: the layout draws it.
    const routes = new Map<string, Vec[]>(), rowOf = new Map(cells.map((cell) => [cell.id, cell]));
    const leaves = cells.map((cell) => ({ id: cell.id, box: boxes.get(cell.id)! }));
    const clear = (points: readonly Vec[], own: readonly string[]) => leaves.every(({ id, box }) => own.includes(id) || points.every((q, i) => { if (i === 0) return true; const p = points[i - 1]!; return Math.min(p.x, q.x) >= box.x + box.width + 8 || Math.max(p.x, q.x) <= box.x - 8 || Math.min(p.y, q.y) >= box.y + box.height + 4 || Math.max(p.y, q.y) <= box.y - 4; }));
    for (const link of graph.links) {
      const a = h.card(link.from), b = h.card(link.to);
      if (!a || !b || SIDE.has(a.type) === SIDE.has(b.type)) continue;
      const near = SIDE.has(a.type) ? a : b, far = near === a ? b : a, s = boxes.get(near.id), t = boxes.get(far.id);
      if (!s || !t || !rowOf.has(near.id) || !rowOf.has(far.id)) continue;
      const cx = s.x + s.width / 2, tx = t.x + t.width / 2, under = s.y > t.y, side = Math.sign(cx - tx), edge = under ? t.y + t.height : t.y, tip = under ? s.y : s.y + s.height;
      const tries: Vec[][] = Math.abs(cx - tx) < t.width / 2 - 12
        ? [[{ x: cx, y: tip }, { x: cx, y: edge }]]
        : [0.36, 0.22, 0.44].flatMap((part) => { const x = tx + side * part * t.width, cy = s.y + s.height / 2, mid = (tip + edge) / 2; return [[{ x: side > 0 ? s.x : s.x + s.width, y: cy }, { x, y: cy }, { x, y: edge }], [{ x: cx, y: tip }, { x: cx, y: mid }, { x, y: mid }, { x, y: edge }]]; });
      const best = tries.find((points) => clear(points, [near.id, far.id]));
      if (best) routes.set(link.id, near === a ? best : [...best].reverse());
    }

    // An open sub-process is entered from its left and left from its right, like any step.
    for (const link of graph.links) {
      const a = h.card(link.from), b = h.card(link.to);
      if (routes.has(link.id) || !a || !b || !(inner.has(a.id) || inner.has(b.id)) || !rowOf.has(a.id) || !rowOf.has(b.id)) continue;
      const s = boxes.get(a.id)!, t = boxes.get(b.id)!, x0 = s.x + s.width, y0 = s.y + s.height / 2, y1 = t.y + t.height / 2;
      if (t.x < x0 + 60 || Math.abs(y0 - y1) < 2 || input.size(a.id).width < 60) continue;
      const best = [t.x - 42, x0 + 42].map((x): Vec[] => [{ x: x0, y: y0 }, { x, y: y0 }, { x, y: y1 }, { x: t.x, y: y1 }]).find((points) => clear(points, [a.id, b.id]));
      if (best && !graph.links.some((other) => other !== link && other.from === a.id && h.card(other.to) && boxes.has(other.to) && Math.abs(boxes.get(other.to)!.y + boxes.get(other.to)!.height / 2 - y0) < 2)) routes.set(link.id, best);
    }

    const guides: Guide[] = [];
    for (const phase of graph.phases ?? []) {
      const span = cells.filter((cell) => cell.col >= phase.from && cell.col <= phase.to).map((cell) => boxes.get(cell.id)!);
      if (span.length === 0) continue;
      const from = Math.min(...span.map((box) => box.x)), to = Math.max(...span.map((box) => box.x + box.width));
      guides.push({ role: "axis", from: { x: from, y: -26 }, to: { x: to, y: -26 } }, { role: "text", at: { x: from, y: -40 }, text: phase.label, size: 24, anchor: "start", strong: true, muted: true });
    }
    return { boxes, headers, guides, routes, grow: stack.flatMap(function deep(card): string[] { return h.band(card) ? [card.id, ...h.children(card.id).flatMap(deep)] : input.size(card.id).elastic ? [card.id] : []; }) };
  },
};

export const workflow: Layout = {
  prepare: flow.prepare!,
  place(input: LayoutInput) {
    // Boundary events share a step's column and sit on its lower edge.
    const groups = new Map<string, Card[]>();
    for (const card of input.graph.cards) {
      const host = input.size(card.id).boundary;
      if (typeof host !== "string" || !input.graph.cards.some(c => c.id === host)) continue;
      groups.set(host, [...(groups.get(host) ?? []), card]);
    }
    if (groups.size === 0) return flow.place(input);
    const attached = new Set([...groups.values()].flat().map(c => c.id));
    const graph = {
      ...input.graph, cards: input.graph.cards.filter(c => !attached.has(c.id)),
      links: input.graph.links.filter(l => !attached.has(l.from) && !attached.has(l.to)),
    };
    const plan = flow.place({ ...input, graph, margin(id) {
      const original = input.margin(id);
      const events = groups.get(id);
      return events ? { ...original, bottom: original.bottom + Math.max(...events.map(c => input.size(c.id).height / 2 + input.margin(c.id).bottom)) } : original;
    } });
    const boxes = new Map(plan.boxes);
    for (const [id, events] of groups) {
      const host = plan.boxes.get(id);
      if (!host) continue;
      events.forEach((event, index) => {
        const { width, height } = input.size(event.id);
        const cx = host.x + host.width * (events.length === 1 ? 0.7 : (index + 0.5) / events.length);
        boxes.set(event.id, { x: cx - width / 2, y: host.y + host.height - height / 2, width, height });
      });
    }
    return { ...plan, boxes };
  },
};
