import type { OccurrenceRef, Point } from "@sentropic/diagram-core";
import type { Rect, ViewPlan } from "../views/index.js";
import type { ViewAction } from "./actions.js";
import type { ResizeEdge } from "./resize.js";

type Link = ViewPlan["facts"]["links"][number];
export type GestureHandle = {
  id: string;
  occurrence: OccurrenceRef;
  kind: "segment" | "bend" | "source" | "target" | "name" | "resize";
  at: Point;
  bounds?: Rect;
  link?: Link;
  index?: number;
  pathIndex?: number;
  points?: readonly Point[];
  segment?: readonly [Point, Point];
  automatic?: boolean;
  resizeEdge?: ResizeEdge;
};

export const centre = (box: Rect): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function linkHandles(id: OccurrenceRef, link: Link, points: readonly Point[] | undefined,
  canMove: boolean, canReconnect: boolean): GestureHandle[] {
  const path = link.points;
  if (path.length < 2) return [];
  const handles: GestureHandle[] = [];
  const add = (kind: GestureHandle["kind"], at: Point, values?: Partial<GestureHandle>, slot = values?.index) => {
    handles.push({ id: id + ":" + kind + (slot === undefined ? "" : ":" + slot),
      occurrence: id, kind, at, link, ...values });
  };
  if (canReconnect) add("source", path[0]!);
  if (canMove) {
    const automatic = !points?.length;
    const bends = automatic ? path.slice(1, -1) : points!;
    const ordered: { handle: GestureHandle; distance: number }[] = [];
    const bendVertices = bends.map((bend, index) => automatic ? index + 1 :
      link.bendIndices?.indexOf(index) ?? path.findIndex((p, i) => i > 0 && i < path.length - 1 && distance(p, bend) < 0.01));
    const bendDistances = bends.map((bend, index) => alongPath(path, path[bendVertices[index]!] ?? bend));
    let travelled = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length) {
        const along = travelled + length / 2;
        const index = automatic ? 0 : bendDistances.filter(at => at <= along).length;
        add("segment", midpoint(a, b), { index, pathIndex: i, points: bends, segment: [a, b], automatic }, i - 1);
        ordered.push({ handle: handles.at(-1)!, distance: along });
      }
      travelled += length;
      const index = bendVertices.indexOf(i), next = path[i + 1];
      if (index >= 0 && next && length > 0.01 && distance(b, next) > 0.01 && distance(b, project(b, a, next)) > 0.01) {
        add("bend", b, { index, pathIndex: i, points: bends, automatic });
        ordered.push({ handle: handles.at(-1)!, distance: travelled });
      }
    }
    if (link.label) {
      const at = centre(link.label.box);
      add("name", at, { bounds: link.label.box });
      ordered.push({ handle: handles.at(-1)!, distance: alongPath(path, at) });
    }
    handles.splice(canReconnect ? 1 : 0, ordered.length, ...ordered
      .sort((a, b) => a.distance - b.distance).map(item => item.handle));
  }
  if (canReconnect) add("target", path.at(-1)!);
  return handles;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const inside = (at: Point, box: Rect, margin = 0) => at.x >= box.x - margin && at.x <= box.x + box.width + margin &&
  at.y >= box.y - margin && at.y <= box.y + box.height + margin;

function project(at: Point, a: Point, b: Point) {
  const x = b.x - a.x, y = b.y - a.y, square = x * x + y * y;
  const t = square ? Math.max(0, Math.min(1, ((at.x - a.x) * x + (at.y - a.y) * y) / square)) : 0;
  return { x: a.x + x * t, y: a.y + y * t };
}

function alongPath(path: readonly Point[], at: Point) {
  let before = 0, along = 0, nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, point = project(at, a, b);
    const away = distance(at, point);
    if (away < nearest) {
      nearest = away;
      along = before + distance(a, point);
    }
    before += distance(a, b);
  }
  return along;
}

export const handleRadius = { source: 4, target: 4, bend: 4, segment: 2.5, name: 0, resize: 4 };

export function visibleHandles(handles: readonly GestureHandle[], screen: (point: Point) => Point, labels: readonly Rect[],
  phone: boolean, cards: readonly Rect[] = [], ownLabel?: Rect) {
  const visible = handles.filter(handle => {
    if (handle.kind === "name" || handle.kind === "resize") return true;
    const at = screen(handle.at), radius = handleRadius[handle.kind];
    if (labels.some(box => inside(at, box, radius))) return false;
    if (ownLabel && inside(at, ownLabel, handle.kind === "segment" ? radius : -radius)) return false;
    if (cards.some(box => inside(at, box, handle.kind === "segment" ? radius : -radius))) return false;
    if (handle.kind !== "segment") return true;
    const [a, b] = handle.segment!;
    return distance(screen(a), screen(b)) >= 24;
  });
  const points = visible.filter(h => h.kind !== "name").map(h => screen(h.at));
  const crowded = phone && points.some((p, i) => points.slice(i + 1).some(q => distance(p, q) < 24));
  return crowded ? visible.filter(h => h.kind !== "segment") : visible;
}

const priority = { source: 0, target: 0, bend: 1, resize: 1, name: 2, segment: 3 };

export function nearestHandle(handles: readonly GestureHandle[], at: Point, screen: (point: Point) => Point, alongSegment = false) {
  let nearest: GestureHandle | undefined, best = Infinity;
  for (const handle of handles) {
    const point = alongSegment && handle.segment
      ? project(at, screen(handle.segment[0]), screen(handle.segment[1])) : screen(handle.at);
    const bounds = handle.bounds;
    if (Math.abs(at.x - point.x) > 22 || Math.abs(at.y - point.y) > 22) {
      if (!bounds) continue;
      const lo = screen(bounds), hi = screen({ x: bounds.x + bounds.width, y: bounds.y + bounds.height });
      if (!inside(at, { x: lo.x, y: lo.y, width: hi.x - lo.x, height: hi.y - lo.y })) continue;
    }
    const away = distance(at, point);
    if (!nearest || away < best || away === best && priority[handle.kind] < priority[nearest.kind]) {
      nearest = handle;
      best = away;
    }
  }
  return nearest;
}

export function bendAction(handle: GestureHandle, at: Point, remove: boolean, tolerance: number | undefined, bpmn: boolean): ViewAction {
  const { occurrence: id, index, link } = handle;
  const bends = handle.automatic ? [] : [...handle.points!];
  const first = link!.points[0]!, last = link!.points.at(-1)!;
  if (handle.automatic) {
    return { kind: "route", id, points: bpmn ? [first, ...remove ? [] : [at], last] : remove ? [] : [at] };
  }
  if (handle.kind === "bend") {
    const displayed = (i: number) => i < 0 ? undefined : link!.points[link!.bendIndices?.indexOf(i) ?? -1] ?? bends[i];
    const a = displayed(index! - 1) ?? first, b = displayed(index! + 1) ?? last;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy);
    const onLine = tolerance !== undefined && t >= 0 && t <= 1 &&
      Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy) <= tolerance;
    if (remove || onLine) bends.splice(index!, 1);
    else {
      const original = bends[index!]!;
      bends[index!] = { x: original.x + at.x - handle.at.x, y: original.y + at.y - handle.at.y };
    }
  } else bends.splice(index!, 0, at);
  return { kind: "route", id, points: bpmn ? [first, ...bends, last] : bends };
}
