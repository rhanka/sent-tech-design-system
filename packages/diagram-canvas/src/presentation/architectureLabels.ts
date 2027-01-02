import { edgeLabelWraps, architectureLabelOptions, type LineLayout, type LineMeasurer } from "../layout/measure.js";
import { measureBundleLabel } from "../layout/bundleLabel.js";
import { clamp, normaliseRect, polylineIntersectsRect, polylineLength, rectsIntersect } from "../geometry.js";
import { attachPortraitLabels, connectorHeadBoxes, portraitLabelLeader, routeBounds, straightRuns } from "./sceneLabelClearance.js";
import type { Rect, Vec2 } from "../transform.js";
import type { SceneLabelModel } from "./diagramSceneModel.js";
import { cardLineMeasurer, defaultCardMeasure } from "./diagramCardModel.js";
import { paintedConnectorPoints } from "./connectorPath.js";
import { DIAGRAM_SCENE_SPACING } from "../layout/spacing.generated.js";

declare const __ST_FOCUS_DOSSIER__: boolean;

interface Link {
  readonly occurrence: string;
  readonly pairKey: string;
  readonly points: readonly Vec2[];
  readonly strokeWidth: number;
  readonly cornerRadius: number;
  readonly head?: { readonly box: Rect; readonly pullbackWorld: number };
}

export const pinnedArchitectureLabelMeasure = cardLineMeasurer(defaultCardMeasure);

// Use the computed face when a live host supplies font measurements. Static
// and cached layouts keep the pinned advances without remeasuring the scene.
function variants(label: SceneLabelModel, scale: number, composed: boolean, measure: LineMeasurer, automatic: boolean) {
  if (label.bundle?.groups.length) {
    if (!automatic) return [label];
    // Wrap each relation at spaces into narrower chips before any callout:
    // keep every row, never cut a word, and let the sweep seat the chip.
    const relations = label.bundle.groups.map(group => group.lines.join(" "));
    const baseWidth = label.box.width / scale;
    const seen = new Set([label.lines.join("\n")]);
    const options = [label];
    for (const fraction of [0.75, 0.55, 0.4]) {
      const chip = measureBundleLabel(relations, measure, baseWidth * fraction, relations.length);
      const key = chip.layout.lines.join("\n");
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        ...label, lines: chip.layout.lines,
        box: { ...label.box, width: chip.layout.width * scale, height: chip.layout.height * scale },
        bundle: {
          header: chip.header,
          groups: chip.groups.map(group => ({ ...group, top: group.top * scale, height: group.height * scale })),
        },
      });
    }
    return options;
  }
  const { bundle, ...plain } = label;
  const text = bundle?.header ?? label.lines.join(" ");
  const widths = [Infinity, 196, 160, 144, 132, 126, 120, 108, 94, 84, 74, 66, 60, 56, 52, 46, 40, 36, 32, 28, 22, 20];
  if (automatic) return architectureLabelOptions(text, measure, scale).map(({ lines, width, height }) =>
    ({ ...plain, lines, box: { ...label.box, width, height } }));
  const wraps = edgeLabelWraps(text, widths, 12, measure, false, 12);
  // The line height comes from the measurer wraps themselves, never from
  // the incoming box: a box sized for another wrap (more lines than the
  // incoming `lines`) would poison every option height derived from it.
  const first = wraps[0];
  const wrapLineHeight = first && first.lines.length > 0 ? first.height / first.lines.length : 0;
  const lineHeight = bundle || !(wrapLineHeight >= 22.001) ? 22 : wrapLineHeight;
  return wraps.map(layout => {
    // Authored grids cannot spread tracks. Reserve room for browser
    // glyph advances in addition to the two six-unit text insets.
    const width = (layout.width + (composed ? 18 : 12)) * scale;
    const height = (lineHeight * layout.lines.length + 8) * scale;
    return { ...plain, lines: layout.lines, box: { ...label.box, width, height } };
  });
}

function runs(link: Link) {
  return straightRuns(paintedConnectorPoints(link.points, link.cornerRadius, link.head?.pullbackWorld));
}

/**
 * Middles of every free band the run crosses (drawing 26 item 2, pass 3
 * point 1): merge the along-intervals of every card the label's span
 * overlaps across the run, then take each gap between consecutive
 * intervals that the run actually crosses (positive overlap), middle
 * first. A vertical run meets row bands, a horizontal run column bands.
 * Empty when no such band exists.
 */
function bandMiddles(
  cards: readonly Rect[] | undefined, horizontal: boolean, axis: number, half: number, lo: number, hi: number,
): number[] {
  if (!cards?.length) return [];
  const intervals = cards
    .filter(card => horizontal
      ? card.y < axis + half && card.y + card.height > axis - half
      : card.x < axis + half && card.x + card.width > axis - half)
    .map(card => horizontal
      ? [card.x, card.x + card.width] as const
      : [card.y, card.y + card.height] as const)
    .sort((a, b) => a[0] - b[0]);
  if (intervals.length < 2) return [];
  const merged: [number, number][] = [];
  for (const [top, bottom] of intervals) {
    const last = merged.at(-1);
    if (last && top <= last[1]) last[1] = Math.max(last[1], bottom);
    else merged.push([top, bottom]);
  }
  const middles: number[] = [];
  for (let i = 1; i < merged.length; i++) {
    const gapTop = merged[i - 1]![1], gapBottom = merged[i]![0];
    if (Math.min(hi, gapBottom) - Math.max(lo, gapTop) > 0) middles.push((gapTop + gapBottom) / 2);
  }
  return middles;
}

/** Largest-overlap band middle (the pass-1 layout-pass target). */
function rowBandMiddle(cards: readonly Rect[] | undefined, axis: number, half: number, lo: number, hi: number): number | undefined {
  if (!cards?.length) return undefined;
  const intervals = cards
    .filter(card => card.x < axis + half && card.x + card.width > axis - half)
    .map(card => [card.y, card.y + card.height] as const)
    .sort((a, b) => a[0] - b[0]);
  if (intervals.length < 2) return undefined;
  const merged: [number, number][] = [];
  for (const [top, bottom] of intervals) {
    const last = merged.at(-1);
    if (last && top <= last[1]) last[1] = Math.max(last[1], bottom);
    else merged.push([top, bottom]);
  }
  let best: number | undefined;
  let bestOverlap = 0;
  for (let i = 1; i < merged.length; i++) {
    const gapTop = merged[i - 1]![1], gapBottom = merged[i]![0];
    const overlap = Math.min(hi, gapBottom) - Math.max(lo, gapTop);
    if (overlap > bestOverlap) { bestOverlap = overlap; best = (gapTop + gapBottom) / 2; }
  }
  return best;
}

/**
 * Crossings on a link's own painted straights: a foreign perpendicular run
 * meeting this run in its interior. The clearance a pill must keep from the
 * crossing point is one bridge arc radius (4x the hopping shaft's stroke
 * width, as in `linkBridges`) plus the route border clearance.
 */
function ownRunCrossings(links: readonly Link[], routes: ReadonlyMap<string, ReturnType<typeof straightRuns>>) {
  const { routeBorderClearance } = DIAGRAM_SCENE_SPACING;
  const radiusFor = (width: number) => Math.min(20, Math.max(5, 4 * width));
  const byLink = new Map<string, { horizontal: boolean; axis: number; along: number; clear: number }[]>();
  for (const link of links) {
    const found: { horizontal: boolean; axis: number; along: number; clear: number }[] = [];
    for (const run of routes.get(link.occurrence) ?? []) {
      for (const other of links) {
        if (other.occurrence === link.occurrence) continue;
        for (const foreign of routes.get(other.occurrence) ?? []) {
          if (foreign.horizontal === run.horizontal) continue;
          // Crossing point of the two straights: the perpendicular run's
          // axis along this run, this run's axis along the foreign run.
          const along = foreign.axis;
          const foreignAlong = run.axis;
          if (along <= run.lo + 0.5 || along >= run.hi - 0.5) continue;
          if (foreignAlong <= foreign.lo + 0.5 || foreignAlong >= foreign.hi - 0.5) continue;
          const hopping = run.horizontal ? link : other;
          found.push({
            horizontal: run.horizontal, axis: run.axis, along,
            clear: radiusFor(hopping.strokeWidth) + routeBorderClearance,
          });
        }
      }
    }
    if (found.length) byLink.set(link.occurrence, found);
  }
  return byLink;
}

/**
 * Sweep the centres a pill can occupy on each painted straight. Subtract
 * card, header, head and previously seated pill intervals, then prefer
 * centres that also clear every foreign shaft. In a saturated bank the
 * opaque pill masks an intersecting shaft without rerouting either link.
 */
export function placeArchitectureLabels(
  labels: readonly SceneLabelModel[], links: readonly Link[], shapes: readonly Rect[], scale: number, portrait: boolean, composed: boolean,
  measure: LineMeasurer = pinnedArchitectureLabelMeasure,
  fixedCaptions = false,
  cleanWrap = false,
  allowMeasuredCallouts = false,
  content?: Rect,
  prepared?: ReadonlyMap<string, readonly LineLayout[]>,
  cards?: readonly Rect[],
  zones?: readonly Rect[],
) {
  const blocked = [...shapes, ...links.flatMap(connectorHeadBoxes)];
  // Block borders are walls for a name (drawing 26 pass 3 point 2): a zone
  // edge crossing the run is reserved like a crossing (weight 5, clearance
  // pad), paint pass only (the layout pass keeps its pass-1 seats), so a
  // pill lifts off the border point its line crosses. A pill on a line
  // along the phone drawing's left/right border keeps its horizontal
  // shift; its height still leaves a crossing border when there is room.
  const borderRects = prepared ? [] : (zones ?? []).flatMap(z => [
    { x: z.x, y: z.y, width: z.width, height: 0 },
    { x: z.x, y: z.y + z.height, width: z.width, height: 0 },
    { x: z.x, y: z.y, width: 0, height: z.height },
    { x: z.x + z.width, y: z.y, width: 0, height: z.height },
  ]);
  const routes = new Map(links.map(link => [link.occurrence, runs(link)]));
  const crossingsByLink = ownRunCrossings(links, routes);
  const ink = links.flatMap(link => routeBounds(link.points, link.cornerRadius, link.strokeWidth / 2 + 4)
    .map(box => ({ ...box, occurrence: link.occurrence })));
  const length = (id: string) => routes.get(id)?.reduce((sum, run) => sum + run.hi - run.lo, 0) ?? 0;
  const seats = new Map<string, SceneLabelModel>();
  const placedBoxes: Rect[] = [];
  // The callout fallback races many trial placements per label against the
  // same routes. Build the painted routes and their bounds once (bounds
  // keyed by corner radius, the only per-label input) instead of
  // recomputing them for every label and every trial.
  let sharedLabelRoutes: {
    occurrence: string; points: readonly Vec2[]; extraMargin: number; paintPoints: readonly Vec2[];
  }[] | undefined;
  const sharedRouteObstacles = new Map<number, Rect[][]>();
  for (const label of [...labels].sort((a, b) => length(a.occurrence) - length(b.occurrence))) {
    let best: SceneLabelModel | undefined;
    let score = Infinity;
    let crosses = false;
    const foreign = ink.filter(rect => rect.occurrence !== label.occurrence);
    const options = prepared?.get(label.occurrence)?.map(({ lines, width, height }) =>
      ({ ...label, lines, box: { ...label.box, width, height } })) ??
      (fixedCaptions ? [label] : variants(label, scale, composed, measure, content !== undefined));
    const own = links.find(link => link.occurrence === label.occurrence)!;
    const shaft = length(label.occurrence);
    const text = label.lines.join(" ");
    const avoidTallStack = cleanWrap && portrait && !label.bundle?.groups.length && text.split(/\s+/).length <= 3;
    const siblings = links.filter(link => link.pairKey === own.pairKey && link !== own)
      .flatMap(link => routes.get(link.occurrence) ?? []);
    for (const { horizontal, axes, lo, hi, axis } of routes.get(label.occurrence) ?? []) {
      // Only rects whose along-range can reach this run (expanded by the
      // widest option half plus the largest pad) can contribute a shift
      // edge or a reserve interval; filtering once per run keeps the
      // per-option sweeps over the full obstacle lists. The expansion
      // makes the filter a superset of both uses, so results are unchanged.
      const maxHalf = Math.max(0, ...options.map(option => option.box[axes.span] / 2));
      const nearRun = (rect: Rect) => rect[axes.along] < hi + maxHalf + 6
        && rect[axes.along] + rect[axes.span] > lo - maxHalf - 6;
      const runBlocked = blocked.filter(nearRun);
      const runForeign = foreign.filter(nearRun);
      const runBorders = borderRects.filter(nearRun);
      for (const option of options) {
        const splitWord = option.lines.join(" ") !== text;
        const { width, height } = option.box;
        const half = option.box[axes.span] / 2;
        const across = option.box[axes.depth] / 2;
        const mid = (lo + hi) / 2;
        // On a vertical run crossing the space between two card rows, the
        // preferred centre is the middle of that space (drawing 26 item 2);
        // the sweep then takes the nearest free height when it is taken.
        // Pass 3 point 1 (paint pass only, like the crossing reserve): every
        // band the run crosses is a candidate middle, so a name displaced
        // from a contested middle takes the middle of another band on its
        // own run instead of the edge of the contested one. The layout pass
        // keeps the single largest-overlap band, unchanged.
        const bandMiddle = horizontal || prepared ? (horizontal ? undefined : rowBandMiddle(cards, axis, across, lo, hi)) : undefined;
        // Row bands only: a vertical run crossing several row spaces can
        // take another space's middle; horizontal runs keep run-middle.
        // A band middle inside the crossing clearance of a crossing on
        // this run is not a free middle (a foreign shaft runs along it),
        // so it is not a candidate target.
        const runBandCrossings = (crossingsByLink.get(label.occurrence) ?? [])
          .filter(c => c.horizontal === horizontal && c.axis === axis && c.along > lo && c.along < hi);
        const bandTargets = prepared || horizontal ? [] : bandMiddles(cards, horizontal, axis, across, lo, hi)
          .filter(m => !runBandCrossings.some(c => Math.abs(m - c.along) < half + c.clear + 1));
        const targets = bandTargets.length ? bandTargets : bandMiddle !== undefined ? [bandMiddle] : [mid];
        const target = targets[0]!;
        const overlapsPair = siblings.some(run => run.horizontal === horizontal && run.lo < hi && run.hi > lo
          && Math.abs(axis - run.axis) < across * 2 + 4);
        // Let a pill lean into adjoining free space while the shaft still
        // crosses its frame. Try its centred position first.
        const lean = Math.max(0, across - 10);
        const startAt = content ? lo + half + 5 : lo, endAt = content ? hi - half - 5 : hi;
        if (startAt >= endAt) continue;
        // A change of clearance occurs only at a blocker edge. Include
        // those offsets so that a narrow lane need not take a full pill
        // outside the drawing just to clear the next parallel shaft.
        const shifts = new Set([0]);
        if (content && lean > 0) {
          shifts.add(-lean).add(lean);
          const addEdges = (rect: Rect, pad: number) => {
            if (rect[axes.along] > hi + pad || rect[axes.along] + rect[axes.span] < lo - pad) return;
            const left = rect[axes.cross] - axis - across - pad - 0.01;
            const right = rect[axes.cross] + rect[axes.depth] - axis + across + pad + 0.01;
            if (Math.abs(left) < lean) shifts.add(left);
            if (Math.abs(right) < lean) shifts.add(right);
          };
          for (const rect of runBlocked) addEdges(rect, 3);
          for (const rect of runForeign) addEdges(rect, 0);
        }
        // Bound the sweep: blocker-edge shifts beyond the cap are thinned
        // evenly across the whole range (near and far edges kept, so a
        // clear far-side shift survives), and reserve intervals are
        // computed once per option instead of once per shift. Below the
        // cap the sweep is unchanged.
        const shiftList = shifts.size > 32
          ? [0, -lean, lean, ...(() => {
            const rest = [...shifts].filter(s => s !== 0 && Math.abs(s) !== lean).sort((a, b) => a - b);
            const picked: number[] = [];
            for (let i = 0; i < 29; i++) {
              const s = rest[Math.floor(i * (rest.length - 1) / 28)]!;
              if (!picked.includes(s)) picked.push(s);
            }
            return picked;
          })()]
          : [...shifts];
        const intervals = (rects: readonly Rect[], weight: number, pad: number) => rects.flatMap(r => {
          const a = r[axes.along] - half - pad;
          const b = a + r[axes.span] + 2 * (half + pad);
          return b > startAt && a < endAt
            ? [{ low: r[axes.cross], high: r[axes.cross] + r[axes.depth], pad, a, b, weight }] : [];
        });
        // A pill keeps one arc radius plus the border clearance from every
        // crossing on its own run (drawing 26 pass 2, point 3): centres
        // whose box comes closer are reserved away. The weight sits below
        // covering a foreign shaft and far below covering a card, so a run
        // with no stretch that clears everything still seats its name, and
        // clearing the crossing also unblocks the bridge arc under it. The
        // layout pass (prepared wraps) keeps its pass-1 seats untouched:
        // only the final paint placement moves names off crossings, so gap
        // sizing and detour seating are unchanged.
        const runCrossings = (crossingsByLink.get(label.occurrence) ?? [])
          .filter(c => c.horizontal === horizontal && c.axis === axis && c.along > lo && c.along < hi);
        const crossingReserved = prepared ? [] : runCrossings.flatMap(c => intervals(
          [horizontal ? { x: c.along, y: c.axis, width: 0, height: 0 } : { x: c.axis, y: c.along, width: 0, height: 0 }],
          5, c.clear + 1));
        const reserved = [
          ...intervals(runBlocked, content ? 1_000_000 : 10_000, fixedCaptions ? 6 : 3),
          ...intervals(runBorders, 1, fixedCaptions ? 6 : 3),
          ...intervals(runForeign, content ? 100_000 : 100, 0),
          ...crossingReserved,
        ];
        const crossingIdx = new Set(crossingReserved.map((_, k) => reserved.length - crossingReserved.length + k));
        // Sweep the reserve intervals in position order without rebuilding
        // and sorting an event list per shift: starts sorted by `a` and
        // ends sorted by `b` merge into the same critical positions, and
        // applying every delta at a position before its segment gives the
        // same penalties as the sorted-event scan (zero-length segments
        // were skipped there too).
        const ivs = reserved.map((iv, i) => ({ ...iv, i }));
        const byStart = [...ivs].sort((a, b) => a.a - b.a);
        const byEnd = [...ivs].sort((a, b) => a.b - b.b);
        for (const shift of shiftList) {
          const pillAxis = axis + shift;
          const included = new Uint8Array(ivs.length);
          for (const iv of ivs) {
            included[iv.i] = pillAxis + across + iv.pad <= iv.low || pillAxis - across - iv.pad >= iv.high ? 0 : 1;
          }
          let penalty = 0;
          let crossingPenalty = 0;
          let prev = startAt;
          let si = 0, ei = 0;
          const nextStart = () => { while (si < byStart.length && !included[byStart[si]!.i]) si++; return si < byStart.length ? Math.max(startAt, byStart[si]!.a) : Infinity; };
          const nextEnd = () => { while (ei < byEnd.length && !included[byEnd[ei]!.i]) ei++; return ei < byEnd.length ? Math.min(endAt, byEnd[ei]!.b) : Infinity; };
          const applyAt = (pos: number) => {
            while (nextStart() === pos) { const iv = byStart[si]!; penalty += iv.weight; if (crossingIdx.has(iv.i)) crossingPenalty += iv.weight; si++; }
            while (nextEnd() === pos) { const iv = byEnd[ei]!; penalty -= iv.weight; if (crossingIdx.has(iv.i)) crossingPenalty -= iv.weight; ei++; }
          };
          // Deltas at the initial position apply before the first segment.
          applyAt(prev);
          let end = Math.min(nextStart(), nextEnd(), endAt);
          while (prev < endAt) {
            const start = prev;
            if (penalty <= score) {
              // Nearest candidate middle in this segment; ties break to
              // the centre closest to the middle of the line (run).
              let centre = clamp(target, start, end);
              let bandDist = Math.abs(centre - target);
              for (const t of targets) {
                const c = clamp(t, start, end);
                const d = Math.abs(c - t);
                if (d < bandDist - 1e-9 || (d <= bandDist + 1e-9 && Math.abs(c - mid) < Math.abs(centre - mid))) {
                  centre = c; bandDist = d;
                }
              }
              const overhang = Math.max(0, half - Math.min(centre - lo, hi - centre));
              // A shifted or fixed seat is refused only for a card, head or
              // foreign-shaft penalty: a crossing-only penalty keeps the seat
              // as a fallback (its cost still loses to any fully clear seat),
              // instead of pushing the name onto a foreign shaft or a callout.
              if (!((fixedCaptions || shift !== 0) && (penalty - crossingPenalty > 0 || overhang > 0))) {
                // Prefer wrapping to obscuring over half the visible shaft; when cleanWrap
                // is on, never split a word or expand a short label to 3+ lines solely to
                // clear the obscurity/foreign-rail threshold.
                const obscures = portrait && half * 4 > shaft;
                const manyLines = avoidTallStack && option.lines.length >= 3;
                const x = (horizontal ? centre : pillAxis) - width / 2;
                const y = (horizontal ? pillAxis : centre) - height / 2;
                const outside = content === undefined ? 0 :
                  Math.max(0, content.x - x, x + width - content.x - content.width);
                const cost = outside * 3 + Math.abs(shift) / 3 + (content && !horizontal ? 6 : 0) + penalty + (obscures ? 200 : 0) + (overlapsPair ? 1000 : 0) + (splitWord ? (cleanWrap ? 500 : 50) : 0) + (manyLines ? 350 : 0) + option.lines.length * 2 + (bandTargets.length ? bandDist / 4 + Math.abs(centre - mid) / (hi - lo) * 0.001 : bandMiddle === undefined ? Math.abs(centre - mid) / (hi - lo) : Math.abs(centre - bandMiddle) / 4)
                  + Math.min(20, overhang / 5) + 50 / (hi - lo);
                if (cost < score) {
                  score = cost;
                  // Near a crossing is not crossing a foreign shaft: only the
                  // card/head/foreign part of the penalty discards a layout seat.
                  crosses = penalty - crossingPenalty > 0;
                  const { leader: _leader, ...rest } = option;
                  best = { ...rest, box: { x, y, width, height }, onRoute: true };
                }
              }
            }
            prev = end;
            applyAt(prev);
            end = Math.min(nextStart(), nextEnd(), endAt);
          }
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
    const measuredCallout = (typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__) && crosses && !portrait && !composed && allowMeasuredCallouts;
    if (!content && best && (score >= 10_000 || (crosses && (composed || crowded || measuredCallout)))) {
      const routes = links.map(link => ({
        occurrence: link.occurrence, points: link.points, extraMargin: link.strokeWidth / 2,
        paintPoints: paintedConnectorPoints(link.points, link.cornerRadius, link.head?.pullbackWorld),
      }));
      const { onRoute: _onRoute, ...callout } = crowded || measuredCallout ? options[0]! : best;
      const [cleared] = attachPortraitLabels([callout], routes, blocked, 10, own.cornerRadius, undefined, true);
      if (cleared) best = cleared;
    }
    // On an automatic grid a label that cannot sit on its route (or only by
    // covering a card or an already placed label) must never paint over
    // either: after the layout has had its bounded chances to widen a gap
    // and the wraps above have been tried on the shaft, place a callout
    // beside the route. The layout pass (prepared) discards any result
    // that is not on its route, so it skips this fallback entirely and a
    // discarded callout never pollutes `blocked`. In the paint pass a
    // callout must avoid cards, placed labels and foreign routes with a
    // leader clear of cards whenever such a place exists; otherwise keep
    // the placement ranked by card hits, label hits, leader card
    // crossings, foreign hits, then shortest leader.
    if (content && !prepared && (!best || shapes.some(shape => rectsIntersect(shape, best!.box))
      || placedBoxes.some(box => rectsIntersect(box, best!.box)))) {
      const ownRuns = routes.get(label.occurrence) ?? [];
      sharedLabelRoutes ??= links.map(link => ({
        occurrence: link.occurrence, points: link.points, extraMargin: link.strokeWidth / 2,
        paintPoints: paintedConnectorPoints(link.points, link.cornerRadius, link.head?.pullbackWorld),
      }));
      const labelRoutes = sharedLabelRoutes;
      let routeObstacles = sharedRouteObstacles.get(own.cornerRadius);
      if (routeObstacles === undefined) {
        routeObstacles = labelRoutes.map(route => routeBounds(route.points, own.cornerRadius, route.extraMargin));
        sharedRouteObstacles.set(own.cornerRadius, routeObstacles);
      }
      const byWidth = [...options].sort((a, b) => a.box.width - b.box.width || a.box.height - b.box.height);
      const candidates = [...(best ? [best] : []), ...byWidth].slice(0, 3);
      const pool: SceneLabelModel[] = [];
      // Trial searches are pop-bounded: most clear boxes are found well
      // within the budget, and a search that exceeds it returns its start
      // box, ranked like any failed placement. When no candidate comes
      // back clear of cards and placed labels the placements are retried
      // uncapped (plain batch below, seeds after their loop), so the
      // bound never costs a clear placement — it only skips the searches
      // whose result another candidate already beats.
      const MAX_SEARCH_POPS = 800;
      const attach = (candidate: SceneLabelModel, mode: boolean | "clear", maxPops?: number) => {
        const { onRoute: _onRoute, leader: _leader, ...callout } = candidate;
        const [cleared] = attachPortraitLabels([callout], labelRoutes, blocked, 10, own.cornerRadius, undefined, mode, routeObstacles, maxPops);
        if (cleared) pool.push(cleared);
        return cleared;
      };
      // A leader crosses a card only when it enters the card interior:
      // touching the border (where leaders anchor) is not a crossing.
      const interiors = shapes.map(shape => ({ x: shape.x + 1, y: shape.y + 1,
        width: Math.max(0, shape.width - 2), height: Math.max(0, shape.height - 2) }));
      const scoreOf = (cand: SceneLabelModel) => {
        const cardHits = shapes.filter(shape => rectsIntersect(shape, cand.box)).length;
        const labelHits = placedBoxes.filter(box => rectsIntersect(box, cand.box)).length;
        const foreignHits = foreign.filter(rect => rectsIntersect(rect, cand.box)).length;
        const leaderCardHits = cand.leader ? interiors.filter(shape => polylineIntersectsRect(cand.leader!, shape)).length : 0;
        const leaderLen = cand.leader ? polylineLength(cand.leader) : Infinity;
        return { cardHits, labelHits, leaderCardHits, foreignHits, leaderLen,
          perfect: cardHits === 0 && labelHits === 0 && foreignHits === 0 && leaderCardHits === 0 && cand.leader !== undefined };
      };
      // Both leader modes search the same cleared box; only the leader
      // choice differs. Race the tolerated-leader placement first, then
      // derive each clear-leader variant from its box instead of paying
      // for a second whole-route search per candidate.
      let attached: SceneLabelModel[] = [];
      const racePlain = (maxPops?: number) => {
        const raced: SceneLabelModel[] = [];
        for (const candidate of candidates) {
          const { onRoute: _onRoute, leader: _leader, ...callout } = candidate;
          const [plain] = attachPortraitLabels([callout], labelRoutes, blocked, 10, own.cornerRadius, undefined, true, routeObstacles, maxPops);
          if (!plain) continue;
          raced.push(plain);
          pool.push(plain);
          if (scoreOf(plain).perfect) break;
        }
        return raced;
      };
      attached = racePlain(MAX_SEARCH_POPS);
      const boxClear = (cand: SceneLabelModel) => { const s0 = scoreOf(cand); return s0.cardHits === 0 && s0.labelHits === 0; };
      const originalCount = pool.length;
      if (!pool.some(cand => scoreOf(cand).perfect)) {
        const ownIndex = labelRoutes.findIndex(route => route.occurrence === label.occurrence);
        const foreignBoxes = [...blocked.map(normaliseRect),
          ...routeObstacles.filter((_, i) => i !== ownIndex).flat()];
        for (const plain of attached) {
          const clearLeader = portraitLabelLeader(labelRoutes[ownIndex]!.paintPoints, plain.box, foreignBoxes, "clear");
          const { leader: _leader, ...rest } = plain;
          pool.push(clearLeader === undefined ? rest : { ...rest, leader: clearLeader });
        }
      }
      // No clear-leader placement from the seated sizes: try seeds beside
      // each straight of the own route, narrowest sizes first. The attempt
      // budget bounds the search: every attempt re-runs the whole-route
      // clearance search, so an unbounded sweep over runs, sizes, sides
      // and centres multiplies the paint-resolve time on dense scenes.
      const seedCallouts: SceneLabelModel[] = [];
      if (!pool.slice(0, originalCount).some(cand => scoreOf(cand).perfect)) {
        const MAX_SEED_ATTEMPTS = 4;
        let seedAttempts = 0;
        seedLoop:
        for (const run of ownRuns) {
          for (const option of byWidth.slice(0, 2)) {
            const { onRoute: _onRoute, leader: _leader, ...seed } = option;
            const half = option.box[run.axes.span] / 2, across = option.box[run.axes.depth] / 2;
            const loBound = run.lo + half + 5, hiBound = run.hi - half - 5;
            const alongs = [...new Set([(run.lo + run.hi) / 2,
              ...(loBound <= hiBound ? [clamp((run.lo + run.hi) / 2, loBound, hiBound)] : [])])];
            for (const along of alongs) for (const side of [1, -1]) {
              if (seedAttempts >= MAX_SEED_ATTEMPTS) break seedLoop;
              seedAttempts++;
              const cross = run.axis + side * (across + 12);
              const box = run.horizontal
                ? { x: along - option.box.width / 2, y: cross - option.box.height / 2, width: option.box.width, height: option.box.height }
                : { x: cross - option.box.width / 2, y: along - option.box.height / 2, width: option.box.width, height: option.box.height };
              const before = pool.length;
              const seeded = { ...seed, box };
              seedCallouts.push(seeded);
              attach(seeded, "clear", MAX_SEARCH_POPS);
              if (pool.length > before && scoreOf(pool.at(-1)!).perfect) break seedLoop;
            }
          }
        }
      }
      // Bounded searches above may all have come back at their start box:
      // only then retry the plain placements, then the seeds, uncapped.
      if (!pool.some(boxClear)) {
        const retried = racePlain();
        if (retried.length > 0 && !pool.some(cand => scoreOf(cand).perfect)) {
          const ownIndex = labelRoutes.findIndex(route => route.occurrence === label.occurrence);
          const foreignBoxes = [...blocked.map(normaliseRect),
            ...routeObstacles.filter((_, i) => i !== ownIndex).flat()];
          for (const plain of retried) {
            const clearLeader = portraitLabelLeader(labelRoutes[ownIndex]!.paintPoints, plain.box, foreignBoxes, "clear");
            const { leader: _leader, ...rest } = plain;
            pool.push(clearLeader === undefined ? rest : { ...rest, leader: clearLeader });
          }
        }
        if (!pool.some(boxClear)) {
          for (const seeded of seedCallouts) attach(seeded, "clear");
        }
      }
      if (best) {
        const { onRoute: _onRoute, leader: _leader, ...seated } = best;
        pool.push(seated);
      }
      const scored = pool.map((cand, i) => ({ cand, i, ...scoreOf(cand) }));
      const perfect = scored.filter(s => s.perfect);
      // An on-route sweep seat that covers no card stays on its route even
      // when it grazes an already placed pill: a leader callout beside the
      // route is the worse outcome (the name leaves its own line).
      const seatedScored = best?.onRoute ? scored.at(-1) : undefined;
      const picked = seatedScored && seatedScored.cardHits === 0 ? seatedScored
        : perfect.find(s => s.i < originalCount)
          ?? perfect.sort((a, b) => a.leaderLen - b.leaderLen || a.i - b.i)[0]
          ?? scored.sort((a, b) => a.cardHits - b.cardHits || a.labelHits - b.labelHits
            || a.leaderCardHits - b.leaderCardHits || a.foreignHits - b.foreignHits
            || a.leaderLen - b.leaderLen || a.i - b.i)[0];
      if (picked) {
        best = picked === seatedScored ? { ...picked.cand, onRoute: true } : picked.cand;
        crosses = false;
      }
    }
    if (best && !(prepared && crosses)) {
      seats.set(label.occurrence, best);
      blocked.push(best.box);
      placedBoxes.push(best.box);
    }
  }
  return labels.map(label => seats.get(label.occurrence) ?? label);
}
