import type { OccurrenceRef, Point } from "@sentropic/diagram-core";
import type { Rect, ViewPlan } from "../views/index.js";
import type { ViewAction } from "./actions.js";

type Link = ViewPlan["facts"]["links"][number];
export type GestureHandle = {
  id: string;
  occurrence: OccurrenceRef;
  kind: "segment" | "bend" | "source" | "target" | "name";
  at: Point;
  bounds?: Rect;
  link?: Link;
  index?: number;
  points?: readonly Point[];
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
  if (canReconnect) {
    add("source", path[0]!);
    add("target", path.at(-1)!);
  }
  if (!canMove) return handles;
  const bends = points ?? path.slice(1, -1);
  bends.forEach((at, index) => add("bend", at, { index, points: bends }));
  let index = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    if (a.x !== b.x || a.y !== b.y) add("segment", midpoint(a, b), { index, points: bends }, i - 1);
    const bend = bends[index];
    if (bend && Math.hypot(b.x - bend.x, b.y - bend.y) < 0.01) index++;
  }
  if (link.label) add("name", centre(link.label.box), { bounds: link.label.box });
  return handles;
}

export function bendAction(handle: GestureHandle, at: Point, remove: boolean, tolerance: number | undefined, bpmn: boolean): ViewAction {
  const { occurrence: id, index, link } = handle;
  const bends = [...handle.points!];
  const first = link!.points[0]!, last = link!.points.at(-1)!;
  if (handle.kind === "bend") {
    const a = bends[index! - 1] ?? first, b = bends[index! + 1] ?? last;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy);
    const onLine = tolerance !== undefined && t >= 0 && t <= 1 &&
      Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy) <= tolerance;
    if (remove || onLine) bends.splice(index!, 1);
    else bends[index!] = at;
  } else bends.splice(index!, 0, at);
  return { kind: "route", id, points: bpmn ? [first, ...bends, last] : bends };
}
