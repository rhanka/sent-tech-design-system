import { edgeLabelWraps, type LineMeasurer } from "../layout/measure.js";
import { intervalOverlap, rectContainsRect, rectFromPoints } from "../geometry.js";
import type { Rect, Vec2 } from "../transform.js";
import type { SceneLabelModel } from "./diagramSceneModel.js";

/** Free space wanted between a link label and any card or foreign link: one line of label text. */
export const FRAMED_LABEL_CLEARANCE = 18;

interface FramedLink {
  readonly occurrence: string;
  readonly points: readonly Vec2[];
}

interface FramedLabelInput {
  readonly labels: readonly SceneLabelModel[];
  /** The full text of each label that can move. The others stay where they are. */
  readonly texts: ReadonlyMap<string, string>;
  readonly links: readonly FramedLink[];
  readonly cards: readonly Rect[];
  /** Arrowheads, zone titles and other ink a label must not cover. */
  readonly blockers: readonly Rect[];
  /** Open zones. A label avoids their frame lines when it can. */
  readonly zones: readonly Rect[];
  readonly measure: LineMeasurer;
  readonly scale: number;
}

/** Free space between two boxes, or `limit` when they are at least that far apart. */
const gapWithin = (a: Rect, b: Rect, limit: number): number => {
  const x = Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width);
  if (x >= limit) return limit;
  const y = Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height);
  return y >= limit ? limit : Math.min(limit, Math.hypot(x, y));
};
const covers = (a: Rect, b: Rect): boolean =>
  intervalOverlap(a.x, a.x + a.width, b.x, b.x + b.width) > 0.01
  && intervalOverlap(a.y, a.y + a.height, b.y, b.y + b.height) > 0.01;

/** Boxes within reach of a frame that slides along `run`, up to `x` and `y` away from it. */
const nearby = (run: Rect, x: number, y: number) => (box: Rect): boolean => {
  const reachX = x + FRAMED_LABEL_CLEARANCE;
  const reachY = y + FRAMED_LABEL_CLEARANCE;
  return box.x <= run.x + run.width + reachX && box.x + box.width >= run.x - reachX
    && box.y <= run.y + run.height + reachY && box.y + box.height >= run.y - reachY;
};

/** Shifts across a link, closest first. The link still runs through the frame, well inside its edges. */
const beside = (size: number): number[] => {
  const shifts = [0];
  for (let shift = 6; shift <= size / 2 - 8; shift += 6) shifts.push(shift, -shift);
  return shifts;
};

/**
 * Seat every link label on a straight run of its own link, in a one-line frame,
 * as far as the drawing allows from the cards and the other links. Two lines are
 * used only when one line would cover a card, a link or another label.
 */
export function seatFramedLabels({ labels, texts, links, cards, blockers, zones, measure, scale }: FramedLabelInput): SceneLabelModel[] {
  const segments = links.flatMap(({ occurrence, points }) => points.slice(1).map((end, i) => ({
    occurrence, start: points[i]!, end, box: rectFromPoints([points[i]!, end])!,
  })).filter(({ box }) => box.width + box.height > 0.01));
  const placed = new Map<string, SceneLabelModel>(labels.map((label) => [label.occurrence, label]));

  const widthOf = (text: string): number =>
    measure({ text, role: "edge-label", folded: false, availableWidth: Infinity, allocatedLines: 1 }).width;

  /** The last seat of each label, with the other labels it took into account. */
  const settled = new Map<string, { readonly around: string; readonly seat: SceneLabelModel }>();

  const seat = (label: SceneLabelModel, text: string): SceneLabelModel => {
    const foreign = segments.filter(({ occurrence }) => occurrence !== label.occurrence);
    const others = labels.filter(({ occurrence }) => occurrence !== label.occurrence)
      .map(({ occurrence }) => placed.get(occurrence)!.box);
    const wraps = edgeLabelWraps(text, [Infinity, 196, 160, 132, 108, 84], 2, measure, true)
      .filter(({ lines }, i, all) => i === 0 || (lines.length === 2 && all[i - 1]!.width !== all[i]!.width));
    const widest = (Math.max(...wraps.map(({ width }) => width)) + 12) * scale;
    const tallest = (22 * Math.max(...wraps.map(({ lines }) => lines.length)) + 6) * scale;
    const around = JSON.stringify(others.filter((other) => segments.some((link) =>
      link.occurrence === label.occurrence && nearby(link.box, widest, tallest)(other))));
    const last = settled.get(label.occurrence);
    if (last?.around === around) return last.seat;
    let best = label;
    let bestCost = Infinity;
    for (const { lines, width: textWidth } of wraps) {
      const width = (textWidth + 12) * scale;
      const height = (22 * lines.length + 6) * scale;
      for (const { start, end, occurrence } of segments) {
        if (occurrence !== label.occurrence) continue;
        const horizontal = Math.abs(start.y - end.y) < 0.5;
        if (!horizontal && Math.abs(start.x - end.x) >= 0.5) continue;
        const from = horizontal ? Math.min(start.x, end.x) : Math.min(start.y, end.y);
        const length = Math.abs(horizontal ? start.x - end.x : start.y - end.y);
        const span = horizontal ? width : height;
        // A little of the link stays visible on both sides of its label.
        const short = Math.max(0, span + 24 - length);
        if (short * 60 + (lines.length - 1) * 4_000 >= bestCost) continue;
        const steps = Math.max(1, Math.ceil(length / 8));
        // Only what is near this run can weigh on a seat of this frame.
        const near = nearby(rectFromPoints([start, end])!, horizontal ? width / 2 : width, horizontal ? height : height / 2);
        const nearCards = cards.filter(near);
        const nearBlockers = blockers.filter(near);
        const nearZones = zones.filter(near);
        const nearLabels = others.filter(near);
        const nearLinks = foreign.filter((link) => near(link.box));
        for (let step = 0; step <= steps * 2; step += 1) {
          // Start from the middle, so that equal seats stay centred.
          const side = step % 2 === 0 ? 1 : -1;
          const offset = side * Math.ceil(step / 2) / steps / 2;
          if (Math.abs(offset) * length > Math.max(0, length - span) / 2 + 0.01) continue;
          const centre = from + length * (0.5 + offset);
          for (const aside of horizontal ? beside(height) : beside(width)) {
            const x = (horizontal ? centre : start.x + aside) - width / 2;
            const y = (horizontal ? start.y + aside : centre) - height / 2;
            const box = { x, y, width, height };
            let cost = Math.abs(offset) * 20 + Math.abs(aside) * 2 + short * 60 + (lines.length - 1) * 4_000;
            if (cost >= bestCost) continue;
            for (const card of nearCards) cost += covers(box, card) ? 1e6 : (FRAMED_LABEL_CLEARANCE - gapWithin(box, card, FRAMED_LABEL_CLEARANCE)) * 100;
            // Every weight adds up: a seat already worse than the best one stays worse.
            if (cost >= bestCost) continue;
            for (const blocker of nearBlockers) if (covers(box, blocker)) cost += 1e5;
            for (const zone of nearZones) if (covers(box, zone) && !rectContainsRect(zone, box)) cost += 300;
            for (const other of nearLabels) cost += covers(box, other) ? 5e5 : (8 - gapWithin(box, other, 8)) * 100;
            if (cost >= bestCost) continue;
            for (const link of nearLinks) {
              const gap = gapWithin(box, link.box, FRAMED_LABEL_CLEARANCE);
              cost += gap === 0 ? 3e4 : (FRAMED_LABEL_CLEARANCE - gap) * 100;
            }
            if (cost < bestCost) {
              bestCost = cost;
              const { leader: _leader, spaceBefore: _spaces, ...rest } = label;
              best = { ...rest, lines, box, onRoute: true, lineWidths: lines.map((line) => widthOf(line) * scale) };
            }
          }
        }
      }
    }
    settled.set(label.occurrence, { around, seat: best });
    return best;
  };

  // A label seated early does not know where the later ones go: settle them together.
  for (let pass = 0; pass < 3; pass += 1) {
    let moved = false;
    for (const label of labels) {
      const text = texts.get(label.occurrence);
      if (text === undefined) continue;
      const before = placed.get(label.occurrence)!;
      const after = seat(label, text);
      moved ||= before.box.x !== after.box.x || before.box.y !== after.box.y || before.box.width !== after.box.width;
      placed.set(label.occurrence, after);
    }
    if (!moved) break;
  }
  return labels.map(({ occurrence }) => placed.get(occurrence)!);
}
