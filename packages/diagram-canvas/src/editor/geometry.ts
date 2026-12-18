import { entityRef, localIdOf, relationRef } from "@sentropic/diagram-core";
import { ARCHIMATE_GAP } from "../layout/archimateGeometry.js";
import { routeEdges } from "../layout/route.js";
import {
  archimateNodeFragment,
  archimateEdgeFragments,
  archimateHeadLayer,
} from "../presentation/archimate-fragment.js";
import { archimateRelationOf } from "../presentation/archimate-sparx.js";
import { defaultCardMeasure, sceneCardMeasure } from "../presentation/diagramCardModel.js";
import type { SceneEdgeModel } from "../presentation/diagramSceneModel.js";
import { portAnchorPoint } from "../scene.js";
import {
  box,
  cards,
  courier,
  delivery,
  desk,
  dispatch,
  dock,
  ensure,
  ids,
  library,
  legacy,
  nameOf,
  occurrenceIds,
  typeOf,
  ports,
  sides,
  type Dock,
  type Geometry,
  type OccurrenceRef,
  type Point,
  type Project,
} from "./project.js";

export const snapDefaults = { grid: false, guides: true, magnets: true, adopt: true };
export type Snap = typeof snapDefaults;
export type Guides = { x?: number; y?: number };
const inside = (p: Point, r: Geometry) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;
const quantize = (v: number) => Math.round(v * 64) / 64;

export function snapMove(p: Project, id: OccurrenceRef, at: Point, zoom: number, snap: Snap, last: Guides = {}) {
  const guides: Guides = {};
  function axis(key: "x" | "y") {
    const value = at[key];
    if (snap.guides) {
      // Equal-size cards share edges and centres at the same origin.
      const peers = occurrenceIds(p).filter((other) => other !== id).map((other) => box(p, other)[key]);
      const nearest = peers.sort((a, b) => Math.abs(a - value) - Math.abs(b - value) || a - b)[0]!;
      const held = last[key];
      if (held !== undefined && Math.abs(held - value) * zoom <= 10) return (guides[key] = held);
      if (Math.abs(nearest - value) * zoom <= 6) return (guides[key] = nearest);
    }
    return snap.grid ? Math.round(value / 8) * 8 : quantize(value);
  }
  return { point: { x: axis("x"), y: axis("y") }, guides };
}

export function membership(p: Project, id: OccurrenceRef, at: Point, pointer: Point, enabled: boolean) {
  const { width, height } = box(p, id);
  const centre = { x: at.x + width / 2, y: at.y + height / 2 };
  if (!enabled || !legacy(p)) return p.constraints.members.includes(id);
  if (!inside(centre, desk)) return false;
  return inside(pointer, desk) || p.constraints.members.includes(id);
}

export function anchor(p: Project, end: Dock) {
  return portAnchorPoint(box(p, end.occurrence), end.side, end.fraction);
}

/** Prefer nearby named ports, then midpoints, then the closest point on a side.
 * With acquisition disabled only a direct card hit can connect. */
export function acquire(
  p: Project,
  at: Point,
  zoom: number,
  enabled: boolean,
  touch = false,
  last?: Dock,
): Dock | undefined {
  const radius = (touch ? 18 : 10) / zoom;
  const distance = (end: Dock) => {
    const pt = anchor(p, end);
    return Math.hypot(at.x - pt.x, at.y - pt.y);
  };
  if (enabled && last && distance(last) <= 1.5 * radius) return last;
  const candidates = occurrenceIds(p).flatMap((id) => {
    const r = box(p, id);
    return sides.flatMap((side) => {
      const vertical = side === "east" || side === "west";
      const f = vertical ? (at.y - r.y) / r.height : (at.x - r.x) / r.width;
      const edge = dock(id, side, Math.min(1, Math.max(0, quantize(f))));
      const options: Dock[] = [];
      if (enabled) {
        for (const port of ["upper", "lower"] as const) {
          const end = { ...dock(id, side, ports[port]), port };
          if (distance(end) <= radius) options.push(end);
        }
        if (distance(dock(id, side)) <= radius) options.push(dock(id, side));
      }
      if (inside(at, r) || (enabled && distance(edge) <= radius)) options.push(edge);
      return options;
    });
  });
  const priority = (d: Dock) => (d.port ? 0 : d.fraction === 0.5 && distance(d) <= radius ? 1 : 2);
  return candidates.sort((a, b) => priority(a) - priority(b) || distance(a) - distance(b))[0];
}

export function overlaps(a: Geometry, b: Geometry, gap = 0) {
  return (
    a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
  );
}

export function reposition(p: Project, id: OccurrenceRef, at: Point) {
  const nodes = p.view.entityOccurrences;
  const geometry = { ...box(p, id), x: at.x, y: at.y };
  p.view = { ...p.view, entityOccurrences: { ...nodes, [id]: { ...nodes[id]!, geometry } } };
}

/** Reserve the complement and pins before trying gaps in authored rank order. */
export function reflow(p: Project, scope: OccurrenceRef[]) {
  const order = legacy(p) ? ids : occurrenceIds(p);
  const movable = order.filter((id) => scope.includes(id) && !p.placement.locks[id]);
  const occupied = order.filter((id) => !movable.includes(id)).map((id) => box(p, id));
  for (const id of movable) {
    const preferred = { ...box(p, id) };
    if (legacy(p)) {
      const [, , , x, y] = cards[ids.indexOf(id)]!;
      preferred.x = x;
      preferred.y = y;
      if (id === delivery) {
        preferred.x = box(p, dispatch).x;
        preferred.y = box(p, courier).y;
      }
      if (id === dispatch) preferred.y = box(p, library).y;
      if (id === courier && scope.includes(library)) preferred.x = box(p, library).x;
    }
    const xs = [
      preferred.x,
      ...occupied.flatMap((r) => [r.x + r.width + ARCHIMATE_GAP, r.x - preferred.width - ARCHIMATE_GAP]),
    ];
    const ys = [
      preferred.y,
      ...occupied.flatMap((r) => [r.y + r.height + ARCHIMATE_GAP, r.y - preferred.height - ARCHIMATE_GAP]),
    ];
    const cost = (r: Point) => Math.abs(r.x - preferred.x) + Math.abs(r.y - preferred.y);
    const found = xs
      .flatMap((left) => ys.map((top) => ({ ...preferred, x: left, y: top })))
      .sort((a, b) => cost(a) - cost(b))
      .find(
        (r) =>
          !occupied.some((other) => overlaps(r, other, ARCHIMATE_GAP)) &&
          (!legacy(p) || !p.constraints.members.includes(id) || inside({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, desk)),
      );
    ensure(found, "No free gap for " + nameOf(id, p) + ". Expand the selection or release a neighbouring pin.");
    reposition(p, id, found);
    occupied.push(found);
  }
}

const normal = { north: { x: 0, y: -1 }, east: { x: 1, y: 0 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 } };

export function routes(p: Project): SceneEdgeModel[] {
  const drawings = Object.values(p.view.relationOccurrences);
  // The router's key types are semantic. Give every drawing its own routing key.
  const result = routeEdges({
    rects: new Map(occurrenceIds(p).map((id) => [entityRef(localIdOf(id)), box(p, id)])),
    clearance: 18,
    avoidFallbackInteriors: true,
    requests: drawings.map((edge) => {
      const { source, target } = p.constraints.glue[edge.id]!;
      return {
        id: relationRef(localIdOf(edge.id)),
        pairKey: [source.occurrence, target.occurrence].sort().join("|"),
        start: anchor(p, source),
        startExit: normal[source.side],
        end: anchor(p, target),
        endExit: normal[target.side],
        passable: new Set(),
        startStubLength: 22,
        endStubLength: 22,
      };
    }),
  });
  ensure(!result.obstructed.length, "Leave more room for " + result.obstructed.join(", "));
  return drawings.map(({ id, relation }) => ({
    occurrence: id,
    directed: true,
    arrows: [],
    points: result.routes.get(relationRef(localIdOf(id)))!,
    archimate: archimateRelationOf(p.document.relations[relation])!,
  }));
}

const measure = sceneCardMeasure(defaultCardMeasure);
export function drawing(p: Project) {
  const edges = routes(p);
  const paint = { ink: "var(--st-semantic-text-primary, #243345)", radius: 9 };
  const shafts = archimateEdgeFragments(edges, paint);
  const nodes = occurrenceIds(p).map((id) => {
    const node = p.view.entityOccurrences[id]!;
    const type = typeOf(p, id);
    const svg = archimateNodeFragment(
      p.document,
      {
        occurrence: id,
        entity: node.entity,
        text: nameOf(id, p),
        kind: "card",
        collapsed: false,
        rect: node.geometry,
      },
      measure,
    );
    return { id, type, svg, ...node.geometry };
  });
  const points = edges.flatMap((e) => e.points);
  const rects = legacy(p) ? [desk, ...nodes] : nodes.length ? nodes : [{ x: 0, y: 0, width: 1, height: 1 }];
  const x = Math.min(...rects.map((r) => r.x), ...points.map((p) => p.x)) - 32;
  const y = Math.min(...rects.map((r) => r.y), ...points.map((p) => p.y)) - 32;
  const width = Math.max(...rects.map((r) => r.x + r.width), ...points.map((p) => p.x)) + 32 - x;
  const height = Math.max(...rects.map((r) => r.y + r.height), ...points.map((p) => p.y)) + 48 - y;
  return {
    nodes,
    edges,
    bounds: { x, y, width, height },
    links: Array.from(shafts.values()).join("") + archimateHeadLayer(edges, paint),
  };
}
