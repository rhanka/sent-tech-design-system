import { measureWholeEdgeLabel, preservesEdgeLabelWords, type LineMeasurer } from "../layout/measure.js";
import { attachPortraitLabels } from "./sceneLabelClearance.js";
import type { Rect, Vec2 } from "../transform.js";
import type { SceneLabelModel } from "./diagramSceneModel.js";
import { cardLineMeasurer, defaultCardMeasure } from "./diagramCardModel.js";
import { connectorCornerBounds, connectorPath, parseConnectorPath } from "./connectorPath.js";

interface Link {
  readonly occurrence: string;
  readonly pairKey: string;
  readonly points: readonly Vec2[];
  readonly strokeWidth: number;
  readonly cornerRadius: number;
  readonly head?: { readonly box: Rect; readonly pullbackWorld: number };
}

const pinned = cardLineMeasurer(defaultCardMeasure);
export const COMPOSED_LABEL_PADDING = 18;

// Use the computed face when a live host supplies font measurements. Static
// and cached layouts keep the pinned advances without remeasuring the scene.
function variants(label: SceneLabelModel, text: string, scale: number, composed: boolean, measure: LineMeasurer, wholeWords: boolean, paddingScale: number, maxWidth: number) {
  if (label.bundle?.groups.length) return [label];
  const { bundle, ...plain } = label;
  const source = bundle?.header ?? text;
  const choices = [];
  const seen = new Set<string>();
  const padding = composed ? COMPOSED_LABEL_PADDING : 12;
  const goal = wholeWords ? Math.min(400, Math.max(1, (maxWidth - padding * paddingScale) / scale)) : Infinity;
  for (const availableWidth of [goal, 196, 160, 144, 132, 126, 120, 108, 94, 84, 74, 66, 60, 56, 52, 46, 40, 36, 32, 28, 22, 20]) {
    if (availableWidth > goal) continue;
    const request = { text: source, role: "edge-label" as const, folded: false, availableWidth, allocatedLines: 12 };
    const layout = wholeWords && availableWidth === goal ? measureWholeEdgeLabel(measure, request) : measure(request);
    if (layout.lines.length > 12 && (!wholeWords || availableWidth !== goal)) continue;
    if (!Number.isFinite(layout.width)) continue;
    if (wholeWords && !preservesEdgeLabelWords(source, layout.lines)) continue;
    const key = layout.lines.join("\n");
    if (seen.has(key)) continue;
    seen.add(key);
    // Authored grids cannot spread tracks. Reserve room for browser
    // glyph advances in addition to the two six-unit text insets.
    const width = (layout.width + padding) * scale - padding * (scale - paddingScale);
    // The layout reserves the host's line box. A count-only bundle already
    // includes its own padding, so its raw height is not a line height.
    const measured = label.box.height / (Math.max(1, label.lines.length) * scale);
    const lineHeight = bundle || measured <= 22.001 ? 22 : measured;
    const height = (lineHeight * layout.lines.length + 8) * scale;
    choices.push({ ...plain, lines: layout.lines, box: { ...label.box, width, height } });
  }
  return choices.length === 0 ? [label] : choices;
}

function runs(link: Link) {
  const points = parseConnectorPath(connectorPath(link.points, link.cornerRadius, link.head?.pullbackWorld));
  return points.slice(1).flatMap((b, i) => {
    const a = points[i]!;
    if (a.x !== b.x && a.y !== b.y) return [];
    const horizontal = a.y === b.y;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    return [{ horizontal, lo, hi, axis: horizontal ? a.y : a.x }];
  });
}

/**
 * Sweep the centres a pill can occupy on each painted straight. Subtract
 * card, header, head and previously seated pill intervals, then prefer
 * centres that also clear every foreign shaft. In a saturated bank the
 * opaque pill masks an intersecting shaft without rerouting either link.
 */
export function placeArchitectureLabels(
  labels: readonly SceneLabelModel[], links: readonly Link[], shapes: readonly Rect[], scale: number, portrait: boolean, composed: boolean,
  measure: LineMeasurer = pinned,
  fixedCaptions = false,
  cleanWrap = false,
  allowMeasuredCallouts = false,
  labelText?: ReadonlyMap<string, string>,
  paddingScale = scale,
  maxWidth = Infinity,
  shapeClearance = 3,
) {
  const wholeWords = labelText !== undefined;
  const blocked = [...shapes, ...links.flatMap(link => link.head ? [link.head.box] : [])];
  const routes = new Map(links.map(link => [link.occurrence, runs(link)]));
  const ink = links.flatMap(link => link.points.slice(1).map((b, i) => {
    const a = link.points[i]!, pad = link.strokeWidth / 2 + 4;
    return { occurrence: link.occurrence, x: Math.min(a.x, b.x) - pad, y: Math.min(a.y, b.y) - pad,
      width: Math.abs(a.x - b.x) + 2 * pad, height: Math.abs(a.y - b.y) + 2 * pad };
  }));
  // Include the pixels inside rounded corners as well as the raw legs.
  for (const link of links) {
    const pad = link.strokeWidth / 2 + 4;
    for (const box of connectorCornerBounds(link.points, link.cornerRadius)) {
      ink.push({ occurrence: link.occurrence, x: box.x - pad, y: box.y - pad,
        width: box.width + 2 * pad, height: box.height + 2 * pad });
    }
  }
  const length = (id: string) => routes.get(id)?.reduce((sum, run) => sum + run.hi - run.lo, 0) ?? 0;
  const seats = new Map<string, SceneLabelModel>();
  for (const label of [...labels].sort((a, b) => length(a.occurrence) - length(b.occurrence))) {
    let best: SceneLabelModel | undefined;
    let score = Infinity;
    let crosses = false;
    const foreign = ink.filter(rect => rect.occurrence !== label.occurrence);
    const previousText = label.lines.join(" ");
    const text = labelText?.get(label.occurrence) ?? previousText;
    const options = fixedCaptions ? [label] : variants(label, text, scale, composed, measure, wholeWords, paddingScale, maxWidth);
    const own = links.find(link => link.occurrence === label.occurrence)!;
    const shaft = length(label.occurrence);
    const siblings = links.filter(link => link.pairKey === own.pairKey && link !== own)
      .flatMap(link => routes.get(link.occurrence) ?? []);
    for (const { horizontal, lo, hi, axis } of routes.get(label.occurrence) ?? []) {
      for (const option of options) {
        const splitsWord = !wholeWords && option.lines.join(" ") !== previousText;
        const { width, height } = option.box;
        const half = (horizontal ? width : height) / 2;
        const across = (horizontal ? height : width) / 2;
        const mid = (lo + hi) / 2;
        const overlapsPair = siblings.some(run => run.horizontal === horizontal && run.lo < hi && run.hi > lo
          && Math.abs(axis - run.axis) < across * 2 + 4);
        const events: [number, number][] = [[lo, 0], [hi, 0]];
        const reserve = (r: Rect, weight: number, pad: number) => {
          const low = horizontal ? r.y : r.x;
          if (axis + across + pad <= low || axis - across - pad >= low + (horizontal ? r.height : r.width)) return;
          const a = (horizontal ? r.x : r.y) - half - pad;
          const b = a + (horizontal ? r.width : r.height) + 2 * (half + pad);
          if (b > lo && a < hi) events.push([Math.max(lo, a), weight], [Math.min(hi, b), -weight]);
        };
        for (const rect of blocked) reserve(rect, 10_000, fixedCaptions ? 6 : shapeClearance);
        for (const rect of foreign) reserve(rect, 100, 0);
        events.sort(([a], [b]) => a - b);
        let penalty = 0;
        for (let i = 0; i + 1 < events.length; i++) {
          const [start, delta] = events[i]!, end = events[i + 1]![0];
          penalty += delta;
          if (start === end || penalty > score) continue;
          const centre = Math.max(start, Math.min(mid, end));
          const overhang = Math.max(0, half - Math.min(centre - lo, hi - centre));
          if (fixedCaptions && (penalty > 0 || overhang > 0)) continue;
          // Prefer wrapping to obscuring over half the visible shaft. Keep
          // short portrait labels compact even when their words can wrap.
          const obscures = portrait && half * 4 > shaft;
          const manyLines = cleanWrap && portrait && !label.bundle?.groups.length && option.lines.length >= 3 && text.trim().split(/\s+/).length <= 3;
          const cost = penalty + (obscures ? 200 : 0) + (overlapsPair ? 1000 : 0) + (splitsWord ? (cleanWrap ? 500 : 50) : 0) + (manyLines ? 350 : 0) + option.lines.length * 2 + Math.abs(centre - mid) / (hi - lo)
            + Math.min(20, overhang / 5) + 50 / (hi - lo);
          if (cost >= score) continue;
          score = cost;
          crosses = penalty > 0;
          const x = (horizontal ? centre : axis) - width / 2;
          const y = (horizontal ? axis : centre) - height / 2;
          const { leader: _leader, ...rest } = option;
          best = { ...rest, box: { x, y, width, height }, onRoute: true };
        }
      }
    }
    // A folded relation list can be larger than the entire gap. Keep
    // every row, clear of the cards, without moving either end of a link.
    // The existing callout placement supplies a leader if it must leave the shaft.
    // A portrait label may cover only its own shaft. Move a crossing
    // label to a callout and unwrap crowded lists before placing them.
    // A stack taller than the entire shaft can intersect a foreign route
    // even on a short straight with no room for two rounded turns.
    const crowded = portrait && best && best.lines.length > 3 && best.box.height > shaft / 2
      && (best.box.height > shaft || own.points.length > 2 || best.box.width + 4 * own.cornerRadius <= shaft);
    // A live font can leave no clear seat on a retained wide route. Use a
    // readable callout instead of stacking fragments across another shaft.
    const measuredCallout = crosses && !portrait && !composed && allowMeasuredCallouts;
    if ((!best && wholeWords) || (best && (score >= 10_000 || (crosses && (composed || crowded || measuredCallout))))) {
      const routes = links.map(link => ({
        occurrence: link.occurrence, points: link.points, extraMargin: link.strokeWidth / 2,
        paintPoints: parseConnectorPath(connectorPath(link.points, link.cornerRadius, link.head?.pullbackWorld)),
      }));
      const { onRoute: _onRoute, ...callout } = crowded || measuredCallout ? options[0]! : best ?? label;
      const compact = wholeWords && allowMeasuredCallouts;
      const inset = compact && composed && shapeClearance >= 1 ? 6 * paddingScale : 0;
      const box = { ...callout.box, x: callout.box.x + inset / 2, width: callout.box.width - inset };
      const [cleared] = attachPortraitLabels([{ ...callout, box }], routes, blocked,
        compact ? 0.25 : 10, own.cornerRadius, undefined, true);
      if (cleared) best = cleared;
    }
    if (best) {
      seats.set(label.occurrence, best);
      blocked.push(best.box);
    }
  }
  return labels.map(label => seats.get(label.occurrence) ?? label);
}
