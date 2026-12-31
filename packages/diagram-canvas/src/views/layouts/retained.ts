import type { PortOccurrence } from "@sentropic/diagram-core";
import type { LayoutInput, LayoutPlan, Link, Rect, Vec } from "../model.js";
import { authoredBend } from "../model.js";

/** A port is a fraction of its owner's measured side, in world units. */
export function portPoint(box: Rect, { side, anchor }: Pick<PortOccurrence, "side" | "anchor">, offset = 0): Vec {
  const { x, y, width, height } = box;
  switch (side) {
    case "west": return { x: x - offset, y: y + height * anchor };
    case "east": return { x: x + width + offset, y: y + height * anchor };
    case "north": return { x: x + width * anchor, y: y - offset };
    case "south": return { x: x + width * anchor, y: y + height + offset };
  }
}

const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
function facing(box: Rect, other: Vec, opposite?: PortOccurrence, owner?: Rect): Pick<PortOccurrence, "side" | "anchor"> {
  // Where there is a corridor between the boxes, meet a fixed port on
  // the facing side. Turning on the far side can run through a sibling.
  if (opposite && owner) {
    if (opposite.side === "east" && owner.x + owner.width < box.x) return { side: "west", anchor: 0.5 };
    if (opposite.side === "west" && box.x + box.width < owner.x) return { side: "east", anchor: 0.5 };
    if (opposite.side === "north" && box.y + box.height < owner.y) return { side: "south", anchor: 0.5 };
    if (opposite.side === "south" && owner.y + owner.height < box.y) return { side: "north", anchor: 0.5 };
  }
  const c = centre(box), x = other.x - c.x, y = other.y - c.y;
  return { side: Math.abs(x / box.width) > Math.abs(y / box.height)
    ? x < 0 ? "west" : "east" : y < 0 ? "north" : "south", anchor: 0.5 };
}

/** A manual bend is an interior point. Port stubs give the arrow its final
 * direction even if the other end crosses over to the opposite side. */
export function authoredRoute(a: Rect, b: Rect, { fromPort, toPort, bends }: NonNullable<Link["authored"]>) {
  const start = fromPort ?? facing(a, bends?.[0] ?? centre(b), bends?.length ? undefined : toPort, b);
  const end = toPort ?? facing(b, bends?.at(-1) ?? centre(a), bends?.length ? undefined : fromPort, a);
  const from = portPoint(a, start), to = portPoint(b, end);
  const s = portPoint(a, start, 22), t = portPoint(b, end, 22);
  const horizontal = (side: string) => side === "east" || side === "west";
  const via: Vec[] = [];
  if (bends?.length) via.push(...bends.map((point, index) => ({ ...point, [authoredBend]: index })));
  else if (horizontal(start.side) !== horizontal(end.side)) via.push(horizontal(start.side) ? { x: t.x, y: s.y } : { x: s.x, y: t.y });
  else if (horizontal(start.side)) {
    const x = (s.x + t.x) / 2;
    via.push({ x, y: s.y }, { x, y: t.y });
  } else {
    const y = (s.y + t.y) / 2;
    via.push({ x: s.x, y }, { x: t.x, y });
  }
  return [from, s, ...via, t, to].filter((p, i, all) => !i || p.x !== all[i - 1]!.x || p.y !== all[i - 1]!.y);
}

/** A drawing-only junction seeks the closest free point to the members' centre. */
function meetingPoint(members: Rect[], obstacles: Rect[]): Rect {
  const mean = (axis: "x" | "y") => members.reduce((sum, r) => sum + centre(r)[axis], 0) / Math.max(1, members.length);
  const x = mean("x"), y = mean("y");
  const candidates = [{ x, y }, ...obstacles.flatMap(r => [
    { x: r.x - 36, y }, { x: r.x + r.width + 36, y }, { x, y: r.y - 36 }, { x, y: r.y + r.height + 36 },
  ])];
  const distance = (p: Vec) => Math.hypot(p.x - x, p.y - y);
  const free = candidates.sort((a, b) => distance(a) - distance(b)).find(p =>
    obstacles.every(r => p.x <= r.x - 24 || p.x >= r.x + r.width + 24 || p.y <= r.y - 24 || p.y >= r.y + r.height + 24))
    ?? { x: obstacles.reduce((right, r) => Math.max(right, r.x + r.width), x) + 36, y };
  return { x: free.x - 6, y: free.y - 6, width: 12, height: 12 };
}

/** The architecture layout keeps authored coordinates. The reader still owns
 * minimum sizes, the router, the label seats, outlines, arrows and paint. */
export function retained(input: LayoutInput, computed?: ReadonlyMap<string, Rect>): LayoutPlan {
  const { cards, links } = input.graph, boxes = new Map(computed);
  const routes = new Map<string, readonly Vec[]>();
  for (const card of cards) {
    if (!card.authored) continue;
    const { x, y, width, height } = card.authored;
    const frame = card.container && input.frame(card.id, "top");
    const size = frame ? { width: frame.least, height: frame.top + frame.bottom } : input.size(card.id);
    const natural = card.pins?.folded || card.type === "junction";
    boxes.set(card.id, { x, y, width: natural ? size.width : Math.max(width, size.width),
      height: natural ? size.height : Math.max(height, size.height) });
  }
  // A card can measure wider than the saved rectangle. Grow its enclosing
  // frames inside-out, leaving the authored points and child sizes alone.
  const children = new Map<string, string[]>();
  for (const card of cards) if (card.parent && boxes.has(card.id)) {
    const list = children.get(card.parent) ?? [];
    list.push(card.id);
    children.set(card.parent, list);
  }
  const expandedAboveOrLeft = new Set<string>();
  function enclose(id: string): Rect {
    const box = boxes.get(id)!, nested = children.get(id);
    if (!nested?.length) return box;
    const frame = input.frame(id, "top"), gap = 24;
    let left = box.x, top = box.y, right = box.x + box.width, bottom = box.y + box.height;
    for (const child of nested) {
      const r = enclose(child);
      if (computed || input.naturalCards?.has(child) || expandedAboveOrLeft.has(child)) {
        if (r.x < box.x) left = Math.min(left, r.x - frame.left - gap);
        if (r.y < box.y) top = Math.min(top, r.y - frame.top - gap);
      }
      right = Math.max(right, r.x + r.width + frame.right + gap);
      bottom = Math.max(bottom, r.y + r.height + frame.bottom + gap);
    }
    const expanded = { x: left, y: top, width: right - left, height: bottom - top };
    if (left < box.x || top < box.y) expandedAboveOrLeft.add(id);
    boxes.set(id, expanded);
    return expanded;
  }
  for (const card of cards) if (boxes.has(card.id) && (!card.parent || !boxes.has(card.parent))) enclose(card.id);
  for (const hub of cards.filter(c => c.junctionFor)) {
    const members = links.flatMap(l => l.to === hub.id && boxes.has(l.from) ? [boxes.get(l.from)!] : []);
    const obstacles = cards.filter(c => !c.container && boxes.has(c.id)).map(c => boxes.get(c.id)!);
    boxes.set(hub.id, meetingPoint(members, obstacles));
  }
  for (const link of links) {
    const hint = link.authored;
    const from = boxes.get(link.from), to = boxes.get(link.to);
    if (from && to && hint && (hint.fromPort || hint.toPort || hint.bends?.length)) {
      routes.set(link.id, authoredRoute(from, to, hint));
    }
  }
  return { boxes, guides: [], routes, fixedRoutes: new Set(routes.keys()) };
}
