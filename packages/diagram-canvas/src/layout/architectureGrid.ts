import { FIXED_CARD_HEIGHT, FIXED_CARD_WIDTH, type LineLayout } from "./measure.js";
import type { PackBox } from "./pack.js";
import { DIAGRAM_SCENE_SPACING as spacing } from "./spacing.generated.js";

export const MAX_CARD_GAP_X = FIXED_CARD_WIDTH * 0.3;
export const MAX_CARD_GAP_Y = FIXED_CARD_HEIGHT * 0.8;
// A default arrowhead and six units of visible shaft on either side.
export const LABEL_RUN = 15 + 2 * 6;

export interface GridLink {
  readonly from: number;
  readonly to: number;
  readonly labels: readonly LineLayout[];
  readonly exitColumn?: number | undefined;
}

type MeasuredLink = GridLink & { readonly run: number };

export function horizontalRun(labels: readonly LineLayout[]) {
  // A wrap taller than a half-face can still seat on a widened shaft; the
  // grid caps the gap at MAX_CARD_GAP_X and the painter falls back to a
  // callout when even the narrowest wrap cannot fit the cap.
  if (!labels.length) return 0;
  const widths = labels.map(l => l.width);
  return Math.ceil(Math.min(...widths) + LABEL_RUN);
}

function connectionCost(order: readonly number[], columns: number, links: readonly MeasuredLink[], portrait: boolean) {
  const positions: number[] = [];
  order.forEach((slot, index) => { positions[slot] = index; });
  const x = (i: number) => positions[i]! % columns;
  const y = (i: number) => Math.floor(positions[i]! / columns);
  let cost = 0;
  for (const { from, to, run } of links) {
    if (positions[from] === undefined || positions[to] === undefined) continue;
    const dx = Math.abs(x(from) - x(to)), dy = Math.abs(y(from) - y(to));
    // A row cut needs a departure and arrival lane. Penalise diagonal
    // turns, bypassed cards and horizontal links needing a separate lane.
    cost += dx + 2 * dy;
    if (dx && dy) cost += 2;
    else if (dx + dy > 1) cost++;
    else if (!dy && run > MAX_CARD_GAP_X) cost += portrait ? 1 : 0.5;
  }
  if (portrait) for (const link of links) {
    const i = positions[link.from] === undefined ? link.to : link.from;
    if (positions[i] === undefined || link.exitColumn === undefined) continue;
    cost += 2 * Math.abs(link.exitColumn - x(i)) + 3 * y(i);
  }
  // The crossing estimate is quadratic. Large levels retain input order
  // and use the linear distance and turn estimate alone.
  if (links.length > 64) return cost;
  for (const a of links) {
    if (positions[a.from] === undefined || positions[a.to] === undefined) continue;
    if (x(a.from) === x(a.to) || y(a.from) === y(a.to)) continue;
    for (const b of links) {
      if (x(a.from) !== x(b.from) || x(a.to) !== x(b.to)) continue;
      if ((y(a.from) - y(b.from)) * (y(a.to) - y(b.to)) < 0) cost++;
    }
  }
  return cost;
}

/** Keep the incoming order for equivalent grids. A bounded exchange pass
 * avoids both permutation search and speculative calls to the router.
 * `budget` caps the number of swap evaluations for one seed at one
 * column count, so no column count can starve the wider ones and the
 * worst case stays linear in the budget instead of columns × seeds ×
 * sweeps × swaps × links². */
function arrange(slots: number[], columns: number, links: readonly MeasuredLink[], portrait: boolean, budget: { left: number }) {
  let cost = connectionCost(slots, columns, links, portrait);
  if (links.length && slots.length <= 16 && links.length <= 64) {
    sweeps: for (let sweep = 0; sweep < 3; sweep++) {
      let changed = false;
      for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
        if (budget.left-- <= 0) break sweeps;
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
  const spans = new Set(spanning);
  const cards = boxes.map((_, i) => i).filter(i => !spans.has(i));
  const measured = links.map(link => ({ ...link, run: horizontalRun(link.labels) }));
  const pairs = portrait ? measured : measured.filter(l => !spans.has(l.from) && !spans.has(l.to));
  if (!cards.length) return portrait ? {
    shelves: spanning.map(i => [i]), x: [], y: spanning.slice(1).map(() => spacing.zoneGutter), sideGap: undefined,
  } : undefined;
  const candidates = [];
  // Fill from the last (potentially incomplete) row with the endpoints
  // in relation order. This preserves a chain even when lexical ordering
  // separates its neighbours and a single pair exchange cannot restore it.
  const linked = [...new Set([...pairs.flatMap(l => [l.from, l.to]), ...cards])].filter(i => !spans.has(i)).reverse();
  // Each column count gets its own bounded share of the 8000-evaluation
  // swap budget, so wider counts are never starved by narrower ones, and
  // the share is split evenly across the seeds of that count — with a
  // floor of three full sweeps per seed, so the chain-preserving
  // `linked` seed (evaluated last) is never starved by the earlier ones
  // before completing its passes.
  const firstColumns = Math.min(2, cards.length);
  const lastColumns = portrait ? firstColumns : cards.length;
  const share = Math.ceil(8000 / (lastColumns - firstColumns + 1));
  const seedCount = pairs.length && cards.length <= 16 && pairs.length <= 64 ? 3 : 1;
  const perSeed = Math.max(Math.ceil(share / seedCount), 3 * (cards.length * (cards.length - 1)) / 2);
  for (let columns = firstColumns; columns <= lastColumns; columns++) {
    let order = cards.slice();
    let cost = arrange(order, columns, pairs, portrait, { left: perSeed });
    const seeds = pairs.length && cards.length <= 16 && pairs.length <= 64 ? [cards.slice().reverse(), linked.slice()] : [];
    for (const seed of seeds) {
      const score = arrange(seed, columns, pairs, portrait, { left: perSeed });
      if (score < cost) { order = seed; cost = score; }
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
      const crossings: number[] = Array(shelves.length - 1).fill(0);
      for (const { from, to, labels, run } of measured) {
        const i = row[from]!, j = row[to]!, l = col[from]!, r = col[to]!;
        if (i !== j) {
          // Only what the gap must hold (drawing 26 item 2b): the smallest
          // pill of each crossing name plus its border clearances and
          // arrowhead run-up, and room for the horizontal runs routed
          // there at minimum spacing (one track per crossing link: every
          // crossing route bends or runs horizontally somewhere in the
          // space it traverses). The name can slide into any crossed gap,
          // so each crossed gap is opened to that need (never the 160
          // ceiling); names side by side in one gap take the maximum,
          // never the sum, and the routing rounds widen a gap further
          // only where a label proves it needs more.
          for (let k = Math.min(i, j); k < Math.max(i, j); k++) crossings[k] = crossings[k]! + 1;
          if (labels.length) {
            const need = Math.min(MAX_CARD_GAP_Y,
              Math.min(...labels.map(label => label.height)) + 2 * spacing.routeBorderClearance + LABEL_RUN);
            for (let k = Math.min(i, j); k < Math.max(i, j); k++) y[k] = Math.max(y[k]!, need);
          }
        } else if (l !== r) {
          const at = Math.min(l, r);
          if (Math.abs(l - r) === 1 && run <= MAX_CARD_GAP_X) x[at] = Math.max(x[at]!, run);
          else banks[i] = banks[i]! + 1;
        }
      }
      for (let k = 0; k < y.length; k++) {
        const tracks = crossings[k]!;
        if (tracks > 1) {
          const trackNeed = 2 * spacing.routeBorderClearance + LABEL_RUN + (tracks - 1) * spacing.labelBand;
          y[k] = Math.max(y[k]!, Math.min(MAX_CARD_GAP_Y, trackNeed));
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
      // Penalise candidates much taller than the target aspect:
      // minimising the larger frame side alone lets a tall arrangement
      // win on size once the gaps shrink to what they must hold. Wide
      // arrangements are not penalised: the widest natural grid is the
      // desktop norm the cost choice below already prefers.
      fit *= 1 + Math.max(0, (aspect - width / Math.max(1, h)) / aspect);
      candidates.push({ shelves, x, y, fit, cost, sideGap });
    }
  }
  const best = Math.min(...candidates.map(c => c.fit));
  return candidates.filter(c => c.fit <= best * 1.05).sort((a, b) => a.cost - b.cost || a.fit - b.fit)[0]!;
}
