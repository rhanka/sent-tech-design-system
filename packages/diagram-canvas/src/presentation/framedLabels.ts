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

/** Distance missing between two boxes to reach `wanted`. */
const missingGap = (a: Rect, b: Rect, wanted: number): number => {
  const across = Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width);
  if (across >= wanted) return 0;
  const down = Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height);
  return down >= wanted ? 0 : Math.max(0, wanted - Math.sqrt(across * across + down * down));
};
const covers = (a: Rect, b: Rect): boolean =>
  intervalOverlap(a.x, a.x + a.width, b.x, b.x + b.width) > 0.01
  && intervalOverlap(a.y, a.y + a.height, b.y, b.y + b.height) > 0.01;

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

  const seat = (label: SceneLabelModel, text: string): SceneLabelModel => {
    const foreign = segments.filter(({ occurrence }) => occurrence !== label.occurrence);
    const others = labels.filter(({ occurrence }) => occurrence !== label.occurrence)
      .map(({ occurrence }) => placed.get(occurrence)!.box);
    const wraps = edgeLabelWraps(text, [Infinity, 196, 160, 132, 108, 84], 2, measure, true)
      .filter(({ lines }, i, all) => i === 0 || (lines.length === 2 && all[i - 1]!.width !== all[i]!.width));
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
        // Only what the label can meet along this run counts.
        const run = rectFromPoints([start, end])!;
        const reach = {
          x: run.x - width - FRAMED_LABEL_CLEARANCE, y: run.y - height - FRAMED_LABEL_CLEARANCE,
          width: run.width + 2 * (width + FRAMED_LABEL_CLEARANCE), height: run.height + 2 * (height + FRAMED_LABEL_CLEARANCE),
        };
        const near = (box: Rect): boolean => missingGap(reach, box, 1) > 0;
        const nearCards = cards.filter(near);
        const nearBlockers = blockers.filter(near);
        const nearOthers = others.filter(near);
        const nearLinks = foreign.filter(({ box }) => near(box));
        const steps = Math.max(1, Math.ceil(length / 8));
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
            for (const card of nearCards) cost += covers(box, card) ? 1e6 : missingGap(box, card, FRAMED_LABEL_CLEARANCE) * 100;
            if (cost >= bestCost) continue;
            for (const blocker of nearBlockers) if (covers(box, blocker)) cost += 1e5;
            for (const zone of zones) if (covers(box, zone) && !rectContainsRect(zone, box)) cost += 300;
            for (const other of nearOthers) cost += covers(box, other) ? 5e5 : missingGap(box, other, 8) * 100;
            for (const link of nearLinks) {
              const missing = missingGap(box, link.box, FRAMED_LABEL_CLEARANCE);
              cost += missing === FRAMED_LABEL_CLEARANCE ? 3e4 : missing * 100;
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
