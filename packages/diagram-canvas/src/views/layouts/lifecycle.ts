// Lifecycle. The normal path on one row, the exceptions under the state they leave. The start and
// the ends are marks of the layout, not cards.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { Card, Guide, Layout, Link, Rect, Vec } from "../model.js";
import { extent, labelGap, ranksOf } from "./tools.js";

const BAND = new Set(["pool", "lane", "zone", "stage"]), GAP = spacing.gapMin, SIBLING = spacing.gapBase;
export const lifecycle: Layout = {
  /** States only: a container of states becomes one state, a lane disappears. */
  prepare(graph) {
    const cards = new Map(graph.cards.map((card) => [card.id, card]));
    const inStep = (card: Card): boolean => { const up = card.parent === undefined ? undefined : cards.get(card.parent); return up !== undefined && (!BAND.has(up.type) || inStep(up)); };
    return { ...graph, phases: undefined, cards: graph.cards.filter((card) => !card.attach && !BAND.has(card.type) && !inStep(card)).map((card) => ({ ...card, parent: undefined, container: undefined })) };
  },
  place(input) {
    const { graph } = input, rank = ranksOf(graph.cards, graph.links);
    // The normal path is the longest one, unless the content says the order.
    const ahead = new Map<string, number>();
    for (const card of [...graph.cards].sort((a, b) => rank.get(b.id)! - rank.get(a.id)!)) ahead.set(card.id, Math.max(0, ...graph.links.filter((link) => link.from === card.id && (rank.get(link.to) ?? 0) > rank.get(card.id)!).map((link) => 1 + (ahead.get(link.to) ?? 0))));
    const sorted = [...graph.cards].sort((a, b) => rank.get(a.id)! - rank.get(b.id)! || (a.order ?? 0) - (b.order ?? 0) || ahead.get(b.id)! - ahead.get(a.id)!);
    const seen = new Set<number>();
    const main = sorted.filter((card) => (card.order ?? 0) === 0 && !seen.has(rank.get(card.id)!) && seen.add(rank.get(card.id)!));
    if (!main.length && sorted.length) main.push(sorted[0]!);
    // Each exception hangs under the first placed state it is linked to.
    const depth = new Map(main.map((card) => [card.id, 0])), under = new Map<string, Card[]>();
    let rest = sorted.filter((card) => !depth.has(card.id));
    for (let level = 1; rest.length > 0 && level < 6; level += 1) {
      const next: Card[] = [];
      for (const card of rest) {
        const link = graph.links.find((item) => (item.to === card.id && depth.get(item.from) === level - 1) || (item.from === card.id && depth.get(item.to) === level - 1));
        const host = link && (link.to === card.id ? link.from : link.to);
        if (host === undefined && level < 5) { next.push(card); continue; }
        const at = host ?? main.at(-1)!.id;
        under.set(at, [...(under.get(at) ?? []), card]); depth.set(card.id, depth.get(at)! + 1);
      }
      rest = next.filter((card) => !depth.has(card.id));
    }
    const pair = (a: string, b: string) => graph.links.filter((link) => (link.from === a && link.to === b) || (link.from === b && link.to === a));
    const pill = (link: Link) => input.labelSize(link);
    const own = (id: string) => { const e = extent(input, id).x; return 2 * Math.max(e.before, e.after); };
    const span = (id: string): number => { const kids = under.get(id) ?? []; return Math.max(own(id), kids.reduce((sum, kid) => sum + span(kid.id), 0) + SIBLING * Math.max(0, kids.length - 1)); };
    const levels = Math.max(0, ...depth.values());
    const tall = Array.from({ length: levels + 1 }, (_, level) => Math.max(...sorted.filter((card) => depth.get(card.id) === level).map((card) => { const e = extent(input, card.id).y; return e.before + e.after; })));
    const drop = Array.from({ length: levels }, (_, level) => Math.max(...[...under].filter(([host]) => depth.get(host) === level).flatMap(([host, kids]) => kids.map((kid) => {
      const links = pair(host, kid.id), high = Math.max(0, ...links.map((link) => pill(link).height));
      return (links.length > 1 ? 2 * high + spacing.gapMinBlock : high + 2 * spacing.routeSpacing) + (kids.length > 1 ? 74 : 0);
    }))));
    const boxes = new Map<string, Rect>(), centre = new Map<string, number>(), top = tall.map((_, i) => tall.slice(0, i).reduce((sum, value) => sum + value, 0) + drop.slice(0, i).reduce((sum, value) => sum + value, 0));
    const put = (card: Card, cx: number) => {
      const size = input.size(card.id), level = depth.get(card.id)!, kids = under.get(card.id) ?? [];
      boxes.set(card.id, { x: cx - size.width / 2, y: top[level]! + input.margin(card.id).top + (tall[level]! - input.margin(card.id).top - input.margin(card.id).bottom - size.height) / 2, ...size });
      centre.set(card.id, cx);
      let x = cx - (kids.reduce((sum, kid) => sum + span(kid.id), 0) + SIBLING * Math.max(0, kids.length - 1)) / 2;
      for (const kid of kids) { put(kid, x + span(kid.id) / 2); x += span(kid.id) + SIBLING; }
    };
    let x = 0, edge = 0;
    main.forEach((card, i) => {
      // Two neighbours share the row: their arrow needs room, their exceptions must not touch.
      if (i > 0) x = Math.max(edge + labelGap(input, pair(main[i - 1]!.id, card.id), () => true, GAP, 2 * spacing.routeSpacing) + own(card.id) / 2, x + span(main[i - 1]!.id) / 2 + SIBLING + span(card.id) / 2);
      else x = span(card.id) / 2;
      put(card, x); edge = x + own(card.id) / 2;
    });

    const routes = new Map<string, Vec[]>(), labels = new Map<string, Vec>();
    for (const [host, kids] of under) {
      const a = boxes.get(host)!, y0 = a.y + a.height;
      const all = kids.flatMap((kid) => { const links = pair(host, kid.id); return [...links].sort((p, q) => Number(q.from === host) - Number(p.from === host)).map((link, index) => ({ link, kid, index, count: links.length })); });
      const step = Math.min(120, (a.width - 70) / Math.max(1, all.length - 1));
      all.forEach(({ link, kid, index, count }, i) => {
        const b = boxes.get(kid.id)!, y1 = b.y, side = Math.sign(centre.get(kid.id)! - centre.get(host)!), foot = Math.min(150, b.width - 80);
        const xb = centre.get(kid.id)! + (count > 1 ? (index - (count - 1) / 2) * foot : 0);
        const xa = side === 0 ? xb : centre.get(host)! + (i - (all.length - 1) / 2) * step;
        const outer = side < 0 ? index === 0 : index === count - 1, bend = y0 + (outer || count === 1 ? 26 : 56);
        const down: Vec[] = side === 0 ? [{ x: xa, y: y0 }, { x: xb, y: y1 }] : [{ x: xa, y: y0 }, { x: xa, y: bend }, { x: xb, y: bend }, { x: xb, y: y1 }];
        routes.set(link.id, link.from === host ? down : [...down].reverse());
        // Two pills side by side never touch: the second one takes the lower half.
        const high = pill(link).height, free = side === 0 ? y0 : bend, middle = (free + y1) / 2;
        labels.set(link.id, { x: xb, y: count > 1 ? middle + (index === 0 ? -1 : 1) * (high / 2 + 5) + (index === 0 ? 0 : -4) : middle - 4 });
      });
    }
    const guides: Guide[] = [];
    for (const card of graph.cards) {
      const box = boxes.get(card.id)!, mark = card.pins?.mark, cy = box.y + box.height / 2;
      if (mark === "initial") guides.push({ role: "initial", at: { x: box.x - 96, y: cy } }, { role: "arrow", from: { x: box.x - 80, y: cy }, to: { x: box.x, y: cy } });
      if (mark === "final") guides.push({ role: "arrow", from: { x: box.x + box.width, y: cy }, to: { x: box.x + box.width + 70, y: cy } }, { role: "final", at: { x: box.x + box.width + 90, y: cy } });
    }
    return { boxes, guides, routes, labels };
  },
};
