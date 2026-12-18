import { routeEdges } from "./layout/route.js";
import {
  archimateNodeFragment,
  archimateEdgeFragments,
  archimateHeadLayer,
} from "./presentation/archimate-fragment.js";
import { archimateRelationOf } from "./presentation/archimate-sparx.js";
import { defaultCardMeasure, sceneCardMeasure } from "./presentation/diagramCardModel.js";
import type { SceneEdgeModel } from "./presentation/diagramSceneModel.js";
import { portAnchorPoint } from "./scene.js";

import {
  box,
  idsOf,
  dock,
  ensure,
  nameOf,
  ports,
  sides,
  type Dock,
  type Drawing as Project,
} from "@sentropic/diagram-core/edit";
import type { Geometry, OccurrenceRef, Point } from "@sentropic/diagram-core";
export const snapDefaults = { grid: false, guides: true, magnets: true, adopt: true };
export type Snap = typeof snapDefaults;
export type Guides = { x?: number; y?: number };
const inside = (p: Point, r: Geometry) =>
  p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;
const quantize = (v: number) => Math.round(v * 64) / 64;

export function snapMove(p: Project, id: OccurrenceRef, at: Point, zoom: number, snap: Snap, last: Guides = {}) {
  const ids = idsOf(p);
  const guides: Guides = {};
  function axis(key: "x" | "y") {
    const value = at[key];
    if (snap.guides) {
      // Equal-size cards share edges and centres at the same origin.
      const peers = ids.filter((other) => other !== id).map((other) => box(p, other)[key]);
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
  const desk = p.constraints.frame;
  const { width, height } = box(p, id);
  const centre = { x: at.x + width / 2, y: at.y + height / 2 };
  if (!enabled) return p.constraints.members.includes(id);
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
  const candidates = idsOf(p).flatMap((id) => {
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

const normal = { north: { x: 0, y: -1 }, east: { x: 1, y: 0 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 } };

export function routes(p: Project): SceneEdgeModel[] {
  const drawings = Object.values(p.view.relationOccurrences);
  const nodes = p.view.entityOccurrences;
  const result = routeEdges({
    rects: new Map(idsOf(p).map((id) => [nodes[id]!.entity, box(p, id)])),
    clearance: 18,
    avoidFallbackInteriors: true,
    requests: drawings.map((edge) => {
      const { source, target } = p.constraints.glue[edge.id]!;
      return {
        id: edge.relation,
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
    points: result.routes.get(relation)!,
    archimate: archimateRelationOf(p.document.relations[relation])!,
  }));
}

const measure = sceneCardMeasure(defaultCardMeasure);
export function drawing(p: Project) {
  const edges = routes(p);
  const paint = { ink: "var(--st-semantic-text-primary, #243345)", radius: 9 };
  const shafts = archimateEdgeFragments(edges, paint);
  const desk = p.constraints.frame;
  const nodes = idsOf(p).map((id) => {
    const node = p.view.entityOccurrences[id]!;
    const type = "Business " + p.document.entities[node.entity]!.type.slice(9);
    const svg = archimateNodeFragment(
      p.document,
      {
        occurrence: id,
        entity: node.entity,
        text: nameOf(p, id),
        kind: "card",
        collapsed: false,
        rect: node.geometry,
      },
      measure,
    );
    return { id, type, svg, ...node.geometry };
  });
  const points = edges.flatMap((e) => e.points);
  const rects = [desk, ...nodes];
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
