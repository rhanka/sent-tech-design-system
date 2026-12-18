import type { EntityRef } from "@sentropic/diagram-core";
import { rectsIntersect } from "../geometry.js";
import type { Rect } from "../transform.js";
import type { LayerCorridor, LayerStack, LayerStackGroup } from "./route.js";

const byString = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

function envelope(boxes: readonly Rect[]): Rect {
  const x = Math.min(...boxes.map(box => box.x));
  const y = Math.min(...boxes.map(box => box.y));
  return {
    x, y,
    width: Math.max(...boxes.map(box => box.x + box.width)) - x,
    height: Math.max(...boxes.map(box => box.y + box.height)) - y,
  };
}

/** Only ArchiMate routes between sibling layer bands and around painted label tabs. */
export function archimateLayerStack(
  rects: ReadonlyMap<EntityRef, Rect>,
  isStretchedBox: (id: EntityRef) => boolean,
  placementParentOf: (id: EntityRef) => EntityRef | undefined,
  tabBoxOf: (id: EntityRef, rect: Rect) => Rect | undefined,
  tracksBetween: (lo: number, hi: number) => number[],
): LayerStack | undefined {
  const corridorBetween = (a: Rect, b: Rect): LayerCorridor | undefined => {
    const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    const above = a.y + a.height <= b.y + 1e-6;
    const below = b.y + b.height <= a.y + 1e-6;
    if (above || below) {
      const lo = above ? a.y + a.height : b.y + b.height;
      const hi = above ? b.y : a.y;
      if (!(hi > lo) || overlapX <= 0) return undefined;
      return {
        horizontal: true,
        rect: { x: Math.max(a.x, b.x), y: lo, width: overlapX, height: hi - lo },
        tracks: tracksBetween(lo, hi),
      };
    }
    const leftOf = a.x + a.width <= b.x + 1e-6;
    const rightOf = b.x + b.width <= a.x + 1e-6;
    if (!leftOf && !rightOf) return undefined;
    const lo = leftOf ? a.x + a.width : b.x + b.width;
    const hi = leftOf ? b.x : a.x;
    if (!(hi > lo) || overlapY <= 0) return undefined;
    return {
      horizontal: false,
      rect: { x: lo, y: Math.max(a.y, b.y), width: hi - lo, height: overlapY },
      tracks: tracksBetween(lo, hi),
    };
  };
  const siblings = new Map<EntityRef | undefined, { readonly id: EntityRef; readonly rect: Rect }[]>();
  for (const id of [...rects.keys()].sort(byString)) {
    if (!isStretchedBox(id)) continue;
    const parent = placementParentOf(id);
    const group = siblings.get(parent);
    if (group === undefined) siblings.set(parent, [{ id, rect: rects.get(id)! }]);
    else group.push({ id, rect: rects.get(id)! });
  }
  // ONE group per set of sibling frames, and its corridors detected inside that group only: an
  // ancestor frame (or a frame of an unrelated stack) can never invalidate the corridor a
  // nested sibling group legitimately offers. Within a group, two frames share a corridor only
  // when no third frame of the SAME group sits between them — the gap across a whole band is
  // not a corridor, it is that band.
  const groups: LayerStackGroup[] = [];
  for (const [, members] of [...siblings.entries()].sort(([left], [right]) => byString(String(left), String(right)))) {
    if (members.length < 2) continue;
    members.sort((left, right) => byString(left.id, right.id));
    const corridors: LayerCorridor[] = [];
    for (let first = 0; first < members.length; first += 1) {
      for (let second = first + 1; second < members.length; second += 1) {
        const a = members[first]!, b = members[second]!;
        const corridor = corridorBetween(a.rect, b.rect);
        if (corridor === undefined || corridor.tracks.length === 0) continue;
        if (members.some((frame) => frame.id !== a.id && frame.id !== b.id && rectsIntersect(frame.rect, corridor.rect))) continue;
        corridors.push(corridor);
      }
    }
    if (corridors.length === 0) continue;
    groups.push({
      frames: members.map((frame) => frame.id),
      envelope: envelope(members.map(frame => frame.rect)),
      corridors,
    });
  }
  if (groups.length === 0) return undefined;
  const frames = groups.flatMap((group) => group.frames);
  return {
    frames,
    groups,
    labels: frames.flatMap((id) => {
      const tab = tabBoxOf(id, rects.get(id)!);
      return tab === undefined ? [] : [tab];
    }),
    envelope: envelope(groups.map(group => group.envelope)),
  };
}
