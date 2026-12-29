// Shared arithmetic of the layouts. Boxes and gaps only: no notation, no colour, no text style.
import type { Card, Graph, Insets, LayoutInput, Link, Rect } from "../model.js";

export const PAD = 34;
/** Containers that sit in the flow like a card, not as a band around a row. */
const INLINE = new Set(["subprocess", "transaction", "event-subprocess", "group"]);
/** Links that do not order the steps. */
const SIDE_LINKS = new Set(["message", "data", "trace", "return", "association", "reference"]);

export interface Hierarchy {
  readonly roots: readonly Card[];
  readonly card: (id: string) => Card;
  readonly children: (id: string) => readonly Card[];
  readonly open: (card: Card) => boolean;
  /** A band is an open container around rows or columns. */
  readonly band: (card: Card) => boolean;
}
export function hierarchy(graph: Graph): Hierarchy {
  const cards = new Map(graph.cards.map((card) => [card.id, card]));
  const drawn = graph.cards.filter((card) => card.attach === undefined);
  const children = new Map<string, Card[]>();
  for (const card of drawn) if (card.parent !== undefined && cards.has(card.parent)) children.set(card.parent, [...(children.get(card.parent) ?? []), card]);
  const open = (card: Card) => card.container === true && (children.get(card.id)?.length ?? 0) > 0;
  return {
    roots: drawn.filter((card) => card.parent === undefined || !cards.has(card.parent)), card: (id) => cards.get(id)!, children: (id) => children.get(id) ?? [],
    open, band: (card) => open(card) && !INLINE.has(card.type),
  };
}

/** Column of each step: the one the content gives, or the longest path from a start. Loops are ignored. */
export function ranksOf(cards: readonly Card[], links: readonly Link[]): ReadonlyMap<string, number> {
  const ids = new Set(cards.map((card) => card.id));
  const next = new Map<string, string[]>();
  for (const link of links) if (!SIDE_LINKS.has(link.type) && ids.has(link.from) && ids.has(link.to)) next.set(link.from, [...(next.get(link.from) ?? []), link.to]);
  const state = new Map<string, "open" | "done">(), order: string[] = [], back = new Set<string>();
  // A chain can span thousands of steps in a single XML level.
  for (const card of cards) {
    if (state.has(card.id)) continue;
    const stack = [{ id: card.id, index: 0 }];
    state.set(card.id, "open");
    while (stack.length) {
      const frame = stack.at(-1)!;
      const to = next.get(frame.id)?.[frame.index++];
      if (to === undefined) {
        state.set(frame.id, "done");
        order.push(frame.id);
        stack.pop();
      } else if (state.get(to) === "open") back.add(`${frame.id}>${to}`);
      else if (!state.has(to)) {
        state.set(to, "open");
        stack.push({ id: to, index: 0 });
      }
    }
  }
  order.reverse();
  const rank = new Map<string, number>(cards.map((card) => [card.id, card.rank ?? 0]));
  const fixed = new Set(cards.filter((card) => card.rank !== undefined).map((card) => card.id));
  for (const id of order) for (const to of next.get(id) ?? []) if (!back.has(`${id}>${to}`) && !fixed.has(to)) rank.set(to, Math.max(rank.get(to)!, rank.get(id)! + 1));
  return rank;
}

/** Order of every card, containers included. A step inside a step keeps the place of its container. */
export function flowRanks(graph: Graph): ReadonlyMap<string, number> {
  const h = hierarchy(graph), ids = new Set(graph.cards.map((card) => card.id));
  const steps = graph.cards.filter((card) => !card.attach && !h.band(card) && (card.parent === undefined || !ids.has(card.parent) || h.band(h.card(card.parent))));
  const rank = new Map(ranksOf(steps, graph.links));
  const inside = (card: Card): void => { const own = h.children(card.id), order = ranksOf(own, graph.links); for (const child of own) { rank.set(child.id, rank.get(card.id)! + 0.01 * (1 + order.get(child.id)!)); inside(child); } };
  steps.forEach(inside);
  const mean = (card: Card): number => rank.get(card.id) ?? h.children(card.id).reduce((sum, child) => sum + mean(child), 0) / Math.max(1, h.children(card.id).length);
  for (const card of graph.cards) if (!card.attach && !rank.has(card.id)) rank.set(card.id, mean(card));
  return rank;
}
/** Order written once on the whole content: folding a container never moves the others. */
export const frozen = (graph: Graph): Graph => { const rank = flowRanks(graph); return { ...graph, cards: graph.cards.map((card) => (card.attach || card.rank !== undefined ? card : { ...card, rank: rank.get(card.id) })) }; };

export interface Cell { readonly id: string; readonly col: number; readonly row: number }
export interface Slot { readonly before: number; readonly after: number }
const slot = (extents: readonly Slot[]): Slot => ({ before: Math.max(0, ...extents.map((e) => e.before)), after: Math.max(0, ...extents.map((e) => e.after)) });
/** What a card needs on each side of its centre. */
export function extent(input: LayoutInput, id: string): { readonly x: Slot; readonly y: Slot } {
  const s = input.size(id), m: Insets = input.margin(id);
  return { x: { before: s.width / 2 + m.left, after: s.width / 2 + m.right }, y: { before: s.height / 2 + m.top, after: s.height / 2 + m.bottom } };
}
export function tracks(cells: readonly { readonly at: number; readonly extent: Slot }[]): ReadonlyMap<number, Slot> {
  const by = new Map<number, Slot[]>();
  for (const cell of cells) {
    const list = by.get(cell.at);
    if (list) list.push(cell.extent);
    else by.set(cell.at, [cell.extent]);
  }
  return new Map([...by.entries()].sort(([a], [b]) => a - b).map(([at, list]) => [at, slot(list)]));
}
/** Centres of successive tracks, and the total length. */
export function centres(map: ReadonlyMap<number, Slot>, gap: (from: number, to: number) => number, start = 0): { readonly at: ReadonlyMap<number, number>; readonly length: number } {
  const at = new Map<number, number>();
  let cursor = start, previous: number | undefined;
  for (const [key, size] of map) {
    if (previous !== undefined) cursor += gap(previous, key);
    at.set(key, cursor + size.before);
    cursor += size.before + size.after;
    previous = key;
  }
  return { at, length: cursor - start };
}
export const boxAt = (input: LayoutInput, id: string, cx: number, cy: number): Rect => {
  const { width, height } = input.size(id);
  return { x: cx - width / 2, y: cy - height / 2, width, height };
};
/** Column gap: room for the arrow, and for the longest label that has to cross it. */
export function labelGap(input: LayoutInput, links: readonly Link[], crosses: (link: Link) => boolean, minimum: number, margin = 52): number {
  return Math.max(minimum, ...links.filter((link) => link.label !== undefined && crosses(link)).map((link) => input.labelSize(link).width + margin));
}
export const union = (rects: readonly Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
  return { x, y, width: Math.max(...rects.map((r) => r.x + r.width)) - x, height: Math.max(...rects.map((r) => r.y + r.height)) - y };
};
export const shift = (r: Rect, dx: number, dy: number): Rect => ({ ...r, x: r.x + dx, y: r.y + dy });
