import { FIXED_CARD_HEIGHT, FIXED_CARD_WIDTH, type LineLayout } from "./measure.js";
import type { PackBox } from "./pack.js";
import { DIAGRAM_SCENE_SPACING as spacing } from "./spacing.generated.js";

export const MAX_CARD_GAP_X = FIXED_CARD_WIDTH * 0.3;
export const MAX_CARD_GAP_Y = FIXED_CARD_HEIGHT * 0.8;
// A default arrowhead and six units of visible shaft on either side.
export const LABEL_RUN = 15 + 2 * 6;

export interface GridLink {
  from: number;
  to: number;
  labels: readonly LineLayout[];
  exitColumn?: number | undefined;
}

export function horizontalRun(labels: readonly LineLayout[]) {
  // Limit the stack to a half-face, leaving room for the opposite port.
  return labels.length ? Math.ceil(Math.min(...labels.filter(l => l.height <= FIXED_CARD_HEIGHT / 2 - spacing.routeSpacing).map(l => l.width)) + LABEL_RUN) : 0;
}

function connectionCost(order: readonly number[], columns: number, links: readonly GridLink[], portrait: boolean) {
  const positions: number[] = [];
  order.forEach((slot, index) => { positions[slot] = index; });
  const x = (i: number) => positions[i]! % columns;
  const y = (i: number) => Math.floor(positions[i]! / columns);
  let cost = 0;
  for (const { from, to, labels } of links) {
    if (positions[from] === undefined || positions[to] === undefined) continue;
    const dx = Math.abs(x(from) - x(to)), dy = Math.abs(y(from) - y(to));
    // A row cut needs a departure and arrival lane. Penalise diagonal
    // turns, bypassed cards and horizontal links needing a separate lane.
    cost += dx + 2 * dy;
    if (dx && dy) cost += 2;
    else if (dx + dy > 1) cost++;
    else if (!dy && horizontalRun(labels) > MAX_CARD_GAP_X) cost += portrait ? 1 : 0.5;
  }
  if (portrait) for (const link of links) {
    const i = positions[link.from] === undefined ? link.to : link.from;
    if (positions[i] === undefined || link.exitColumn === undefined) continue;
    cost += 2 * Math.abs(link.exitColumn - x(i)) + 3 * y(i);
  }
  for (const a of links) {
    if (x(a.from) === x(a.to) || y(a.from) === y(a.to)) continue;
    for (const b of links) {
      if (x(a.from) !== x(b.from) || x(a.to) !== x(b.to)) continue;
      if ((y(a.from) - y(b.from)) * (y(a.to) - y(b.to)) < 0) cost++;
    }
  }
  return cost;
}

/** Keep the incoming order for equivalent grids. A bounded exchange pass
 * avoids both permutation search and speculative calls to the router. */
function arrange(slots: number[], columns: number, links: readonly GridLink[], portrait: boolean) {
  let cost = connectionCost(slots, columns, links, portrait);
  if (links.length && slots.length <= 16 && links.length <= 64) {
    for (let sweep = 0; sweep < 3; sweep++) {
      let changed = false;
      for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i]!, b = slots[j]!;
        slots[i] = b;
        slots[j] = a;
        const next = connectionCost(slots, columns, links, portrait);
        if (next < cost) { cost = next; changed = true; }
        else { slots[i] = a; slots[j] = b; }
      }
      if (!changed) break;
    }
  }
  return cost;
}

export function architectureGrid(
  boxes: readonly PackBox[], links: readonly GridLink[], legend: PackBox | undefined, aspect: number,
  spanning: readonly number[], chromeWidth: number, chromeHeight: number, portrait: boolean,
) {
  const cards = boxes.map((_, i) => i).filter(i => !spanning.includes(i));
  const pairs = portrait ? links : links.filter(l => !spanning.includes(l.from) && !spanning.includes(l.to));
  if (!cards.length) return portrait ? {
    shelves: spanning.map(i => [i]), x: [], y: spanning.map(() => spacing.zoneGutter), sideGap: undefined,
  } : undefined;
  const candidates = [];
  for (let columns = Math.min(2, cards.length); columns <= (portrait ? Math.min(2, cards.length) : cards.length); columns++) {
    const order = cards.slice();
    let cost = arrange(order, columns, pairs, portrait);
    const reverse = cards.slice().reverse();
    const reversedCost = arrange(reverse, columns, pairs, portrait);
    if (reversedCost < cost) {
      order.splice(0, order.length, ...reverse);
      cost = reversedCost;
    }
    // If a block leaves room beside it, compare docking the end of the
    // row there with keeping the full strip below the block.
    const canShare = !portrait && spanning.length === 1 && columns > 1 && columns === cards.length;
    for (const beside of canShare ? [false, true] : [false]) {
      const shelves: number[][] = spanning.map(i => [i]);
      const strip = beside ? order.slice(0, -1) : order;
      if (beside) shelves[0]!.push(order.at(-1)!);
      const row: number[] = [], col: number[] = [];
      shelves.forEach((shelf, i) => shelf.forEach((slot, j) => { row[slot] = i; col[slot] = j; }));
      for (let i = 0; i < strip.length; i += columns) {
        const shelf = strip.slice(i, i + columns);
        shelf.forEach((slot, j) => { row[slot] = shelves.length; col[slot] = j; });
        shelves.push(shelf);
      }
      const x: number[] = Array(columns - 1).fill(spacing.gapMin);
      const y: number[] = Array(shelves.length - 1).fill(spacing.zoneGutter);
      const banks: number[] = Array(shelves.length).fill(0);
      for (const { from, to, labels } of links) {
        const i = row[from]!, j = row[to]!, l = col[from]!, r = col[to]!;
        if (i !== j) {
          if (labels.length) for (let k = Math.min(i, j); k < Math.max(i, j); k++) y[k] = MAX_CARD_GAP_Y;
        } else if (l !== r) {
          const need = horizontalRun(labels);
          const at = Math.min(l, r);
          if (Math.abs(l - r) === 1 && need <= MAX_CARD_GAP_X) x[at] = Math.max(x[at]!, need);
          else banks[i] = banks[i]! + 1;
        }
      }
      const rowWidth = (shelf: number[]) => shelf.reduce((sum, slot, i) => sum + boxes[slot]!.width + (i ? x[i - 1]! : 0), 0);
      // Align the card beside an open block with the final column below.
      const sideGap = beside ? rowWidth(shelves[1]!) - boxes[spanning[0]!]!.width - boxes[order.at(-1)!]!.width : undefined;
      if (sideGap !== undefined && (sideGap < 2 * spacing.routeBorderClearance || sideGap > MAX_CARD_GAP_X)) continue;
      const width = (beside ? rowWidth(shelves[1]!) : Math.max(...shelves.map(rowWidth))) + chromeWidth;
      const height = shelves.reduce((sum, shelf, i) => sum + Math.max(...shelf.map(slot => boxes[slot]!.height)) + (y[i] ?? 0), 0);
      const outside = (n: number) => n ? 2 * spacing.routeSpacing + n * (spacing.routeSpacing + spacing.labelBand) : 0;
      const h = height + chromeHeight + outside(banks[0]!) + (shelves.length > 1 ? outside(banks.at(-1)!) : 0);
      let fit = Math.max(width, h * aspect);
      if (legend && (width - Math.min(rowWidth(shelves[0]!), rowWidth(shelves.at(-1)!)) < legend.width + 16 || legend.height > FIXED_CARD_HEIGHT)) {
        fit = Math.min(Math.max(width + legend.width + 16, h * aspect), Math.max(width, (h + legend.height + 16) * aspect));
      }
      candidates.push({ shelves, x, y, fit, cost, sideGap });
    }
  }
  const best = Math.min(...candidates.map(c => c.fit));
  return candidates.filter(c => c.fit <= best * 1.05).sort((a, b) => a.cost - b.cost || a.fit - b.fit)[0]!;
}
