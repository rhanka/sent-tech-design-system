// Timeline. The position on the axis is the date; rows are the containers. A dot on the row line, a
// short stem, the standard card under it. Two cards of a row never overlap: the earlier one drops a
// level, so that no stem ever crosses a card.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Guide, Layout, Rect, Side } from "../model.js";
import { extent, hierarchy } from "./tools.js";

const LINE = 36, STEM = 34, LEVEL_GAP = spacing.routeSpacing;
export function ticks(span: number, width: number, minimum: number, steps: readonly number[]): number[] {
  const step = steps.find((value) => (value / span) * width >= minimum) ?? Math.ceil(span * minimum / width);
  return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => i * step);
}
export function timeline(labels: ReturnType<typeof import("../labels.js").viewLabels>, retained = false): Layout {
  const stamp = (time: number, unit: "clock" | "ms") => labels.time(unit === "ms" ? time : time * 60_000);
  return {
  /** Only dated cards; the date goes to the header; links are read on the axis. */
  prepare(graph) {
    const dated = graph.cards.filter((card) => Number.isFinite(card.start) && !card.attach);
    const rows = new Set(dated.map((card) => card.parent));
    const counts = new Map<string | undefined, number>();
    for (const card of dated) counts.set(card.parent, (counts.get(card.parent) ?? 0) + 1);
    const dates = dated.length ? dated.map((card) => card.start!) : [0];
    const axis = { unit: "clock", base: 0, ...graph.axis, first: Math.min(...dates), last: Math.max(...dates) } as const;
    return {
      ...graph, links: retained ? graph.links : [], phases: undefined, axis,
      cards: [...graph.cards.filter((card) => !dated.includes(card) && (retained || card.container && rows.has(card.id)))
        .map((card) => ({ ...card, parent: undefined, ...(retained && { start: undefined }) })),
        ...dated.map((card) => ({ ...card, container: undefined, kicker: stamp(axis.base + card.start!, axis.unit),
          pins: { ...card.pins, dated: true, rowCount: counts.get(card.parent) } }))],
    };
  },
  place(input) {
    const { graph } = input, h = hierarchy(graph);
    const rows = h.roots.filter((card) => h.open(card) || card.start === undefined);
    const free = h.roots.filter((card) => card.start !== undefined);
    const dated = graph.cards.filter((card) => card.start !== undefined);
    const first = graph.axis!.first!, span = Math.max(1, graph.axis!.last! - first);
    const head = Math.max(0, ...rows.filter(h.open).map((row) => input.frame(row.id, "left").left));
    const widest = Math.max(0, ...dated.map((card) => extent(input, card.id).x.before + extent(input, card.id).x.after), ...rows.filter((row) => !h.open(row)).map((row) => input.size(row.id).width));
    const x0 = head + 34 + widest / 2;
    // Keep time proportional and the axis stable across folds. Reserve a
    // normal card pitch per interval in the busiest row, never a page width.
    const count = Math.max(2, ...dated.map(card => Number(card.pins?.rowCount)));
    const plot = (count - 1) * (widest + spacing.gapBase);
    const xOf = (minutes: number) => x0 + ((minutes - first) / span) * plot;
    const boxes = new Map<string, Rect>(), headers = new Map<string, Side>(), guides: Guide[] = [], marks: Guide[] = [];
    const end = xOf(first + span) + widest / 2 + 24;
    let y = 0;
    const events = (cards: readonly Card[], top: number): number => {
      const sorted = [...cards].sort((a, b) => a.start! - b.start!);
      // The card hangs under the middle of its date; when a row is dense it hangs from its left edge.
      const dense = sorted.some((card, i) => i > 0 && xOf(card.start!) - xOf(sorted[i - 1]!.start!) < input.size(card.id).width / 2 + 24);
      const anchor = (card: Card) => (dense ? 30 : input.size(card.id).width / 2);
      const level = new Map<string, number>();
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        const left = xOf(sorted[i]!.start!) - anchor(sorted[i]!), right = left + input.size(sorted[i]!.id).width + 22;
        level.set(sorted[i]!.id, Math.max(-1, ...sorted.slice(i + 1).filter((later) => xOf(later.start!) - anchor(later) < right).map((later) => level.get(later.id)!)) + 1);
      }
      const tall = Math.max(...sorted.map((card) => input.size(card.id).height)), line = top + LINE;
      for (const card of sorted) {
        const x = xOf(card.start!), size = input.size(card.id), at = line + STEM + level.get(card.id)! * (tall + LEVEL_GAP);
        const box = card.manual ? { ...card.manual, width: Math.max(size.width, card.manual.width),
          height: Math.max(size.height, card.manual.height) } : { x: x - anchor(card), y: at, ...size };
        boxes.set(card.id, box);
        const edge = Math.min(box.x + box.width, Math.max(box.x, x));
        marks.push({ role: "stem", from: { x, y: line }, to: { x: edge, y: box.y } }, { role: "dot", at: { x, y: line }, tone: card.tone });
      }
      guides.push({ role: "axis", from: { x: head + 18, y: line }, to: { x: end - 16, y: line } });
      return LINE + STEM + (Math.max(...level.values()) + 1) * (tall + LEVEL_GAP) - LEVEL_GAP + 26;
    };
    for (const row of rows) {
      if (h.open(row)) {
        const height = Math.max(input.frame(row.id, "left").least, events(h.children(row.id), y));
        headers.set(row.id, "left"); boxes.set(row.id, { x: 0, y, width: end, height });
        y += height + input.gap;
      } else {
        const size = input.size(row.id);
        const inset = size.elastic ? 0 : 12;
        boxes.set(row.id, { x: 0, y: y + inset, width: size.elastic ? end : size.width, height: size.height });
        y += size.height + 2 * inset + input.gap;
      }
    }
    if (free.length > 0) y += events(free, y);
    else y -= input.gap;
    const base = graph.axis?.base ?? 0;
    const at = ticks(span, plot, 210, [1, 2, 5, 10, 15, 30, 60, 120, 240]);
    for (const tick of at) {
      const x = xOf(first + tick);
      guides.unshift({ role: "grid", from: { x, y: -28 }, to: { x, y } });
      guides.push({ role: "tick", from: { x, y: -40 }, to: { x, y: -24 } }, { role: "text", at: { x, y: -52 }, text: stamp(base + first + tick, graph.axis!.unit), size: 23, anchor: "middle", muted: true });
    }
    guides.push({ role: "axis", from: { x: xOf(first), y: -32 }, to: { x: end - 16, y: -32 } });
    return { boxes, headers, guides: [...guides, ...marks] };
  },
  };
}
