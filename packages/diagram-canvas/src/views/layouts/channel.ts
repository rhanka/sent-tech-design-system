// Links between two neighbouring columns: ports spread on the facing sides, one vertical channel per
// link, label before the turn. Used by the layouts whose reading order is left to right.
import { DIAGRAM_SCENE_SPACING as spacing } from "../../layout/spacing.generated.js";
import type { LayoutInput, Link, Rect, Vec } from "../model.js";

interface Turn { readonly link: Link; readonly y1: number; readonly y2: number; readonly x1: number; readonly x2: number }
const STEP = spacing.routeSpacing, inset = spacing.routeBorderClearance;
/** Room a gap needs: the widest label, then one channel per turning link, then the arrow. */
export const channelGap = (input: LayoutInput, links: readonly Link[]): number =>
  Math.max(0, ...links.map((link) => input.labelSize(link).width)) + 2 * inset + STEP * Math.max(1, links.length);

export function channels(input: LayoutInput, links: readonly Link[], boxes: ReadonlyMap<string, Rect>, from: number, to: number): { readonly routes: Map<string, Vec[]>; readonly labels: Map<string, Vec> } {
  const routes = new Map<string, Vec[]>(), labels = new Map<string, Vec>();
  const cy = (id: string) => { const box = boxes.get(id)!; return box.y + box.height / 2; };
  const port = (side: "from" | "to") => {
    const out = new Map<string, number>(), other = side === "from" ? "to" : "from";
    for (const id of new Set(links.map((link) => link[side]))) {
      const mine = links.filter((link) => link[side] === id).sort((a, b) => cy(a[other]) - cy(b[other]) || cy(a[side]) - cy(b[side]));
      const pill = Math.max(34, ...mine.map((link) => input.labelSize(link).height + 18)), step = Math.min(pill, (boxes.get(id)!.height - 40) / Math.max(1, mine.length - 1));
      mine.forEach((link, i) => out.set(link.id, cy(id) + (i - (mine.length - 1) / 2) * step));
    }
    return out;
  };
  const start = port("from"), end = port("to");
  const count = (side: "from" | "to", id: string) => links.filter((link) => link[side] === id).length;
  const turns: Turn[] = [];
  const zone = Math.max(0, ...links.map((link) => input.labelSize(link).width));
  for (const link of links) {
    const a = boxes.get(link.from)!, b = boxes.get(link.to)!;
    let y1 = start.get(link.id)!, y2 = end.get(link.id)!;
    // Almost level: one straight line, on the side that has several ports.
    if (Math.abs(y1 - y2) < 30) { const y = count("from", link.from) > 1 ? y1 : count("to", link.to) > 1 ? y2 : (y1 + y2) / 2; y1 = y; y2 = y; }
    const x1 = a.x + a.width, x2 = b.x;
    if (y1 === y2) { routes.set(link.id, [{ x: x1, y: y1 }, { x: x2, y: y1 }]); labels.set(link.id, { x: from + inset + zone / 2, y: y1 }); continue; }
    turns.push({ link, y1, y2, x1, x2 });
  }
  // The order of the channels that crosses the fewest lines.
  const slots = turns.map((_, i) => Math.min(to - STEP, from + 2 * inset + zone + (turns.length === 1 ? Math.max(0, (to - STEP - from - 2 * inset - zone) / 2) : i * Math.min(STEP * 1.6, (to - STEP - from - 2 * inset - zone) / Math.max(1, turns.length - 1)))));
  const cost = (order: readonly number[]) => {
    let sum = 0;
    turns.forEach((a, i) => turns.forEach((b, j) => {
      if (i === j) return;
      const xa = slots[order[i]!]!, xb = slots[order[j]!]!, top = Math.min(a.y1, a.y2), low = Math.max(a.y1, a.y2);
      if (b.y1 > top && b.y1 < low && xa < xb) sum += 1;
      if (b.y2 > top && b.y2 < low && xa > xb) sum += 1;
    }));
    return sum;
  };
  let best = turns.map((_, i) => i), least = cost(best);
  const permute = (done: number[], rest: number[]): void => {
    if (least === 0) return;
    if (rest.length === 0) { const value = cost(done); if (value < least) { least = value; best = done; } return; }
    rest.forEach((value, i) => permute([...done, value], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  if (turns.length < 7) permute([], turns.map((_, i) => i));
  turns.forEach(({ link, x1, x2, y1, y2 }, i) => {
    const x = slots[best[i]!]!;
    routes.set(link.id, [{ x: x1, y: y1 }, { x, y: y1 }, { x, y: y2 }, { x: x2, y: y2 }]);
    labels.set(link.id, { x: from + inset + zone / 2, y: y1 });
  });
  return { routes, labels };
}
