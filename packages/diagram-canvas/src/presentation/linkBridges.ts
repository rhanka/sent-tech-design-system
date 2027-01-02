import { DIAGRAM_SCENE_SPACING } from "../layout/spacing.generated.js";
import type { Rect } from "../transform.js";
import { connectorPath } from "./connectorPath.js";
import { connectorStrokeWidth, sceneStrokeMetrics } from "./connectorStyle.js";
import type { SceneModel } from "./diagramSceneModel.js";

export type LinkBridges = "off" | "auto" | "on";
export interface BridgeOptions {
  readonly mode: LinkBridges;
  readonly borders?: readonly Rect[];
  readonly obstacles?: readonly Rect[];
  /** Painted stroke width per occurrence; the hop radius is 2.5x it. */
  readonly widths?: ReadonlyMap<string, number>;
}

const AUTO_THRESHOLD = 3;
const RADIUS = 8;
const HALF_GAP = 6;
const { routeSpacing, routeBorderClearance } = DIAGRAM_SCENE_SPACING;

interface Run extends Rect {
  id: string;
  offset: number;
  direction: number;
  edits: { at: number; path: string }[];
}

// Consume only the M/L/Q grammar of the two shaft builders. Work after head
// pullback, fan trimming and corner rounding, so only real straights can jump.
function runs(paths: ReadonlyMap<string, string>) {
  const horizontal: Run[] = [], vertical: Run[] = [], bends: Rect[] = [];
  for (const [id, d] of paths) {
    let x = 0, y = 0;
    for (const command of d.matchAll(/([MLQ])([^MLQ]+)/g)) {
      const values = command[2]!.trim().split(/\s+/).map(Number);
      const u = values.at(-2)!, v = values.at(-1)!;
      const box = { x: Math.min(x, u), y: Math.min(y, v), width: Math.abs(u - x), height: Math.abs(v - y) };
      if (command[1] === "L" && (x === u || y === v)) {
        (y === v ? horizontal : vertical).push({
          ...box, id, offset: command.index!, direction: Math.sign(u - x || v - y), edits: [],
        });
      } else if (command[1] !== "M") bends.push(box);
      x = u;
      y = v;
    }
  }
  return { horizontal, vertical, bends };
}

function distance(x: number, y: number, box: Rect): number {
  return Math.max(box.x - x, x - box.x - box.width, box.y - y, y - box.y - box.height, 0);
}

/** The horizontal shaft always passes over. Break the vertical stroke at
 * the crest so the arc is legible even over a tinted or transparent frame.
 * Verticals closer than two radii share one wider (elliptical) hop. */
export function bridgePaths(paths: ReadonlyMap<string, string>, options?: BridgeOptions): ReadonlyMap<string, string> {
  if (!options || options.mode === "off") return paths;
  const { horizontal, vertical, bends } = runs(paths);
  const radiusFor = (id: string): number => {
    const width = options.widths?.get(id);
    return width === undefined ? RADIUS : Math.min(16, Math.max(5, 2.5 * width));
  };
  let count = 0;
  for (const h of horizontal) {
    const radius = radiusFor(h.id);
    const clearance = radius + routeSpacing;
    const border = radius + routeBorderClearance;
    const y = h.y;
    const candidates = vertical
      .filter(v => v.id !== h.id && v.x - h.x >= clearance && h.x + h.width - v.x >= clearance &&
        y - v.y >= clearance + HALF_GAP && v.y + v.height - y >= clearance)
      .sort((a, b) => a.x - b.x);
    // Cluster verticals closer than two radii: they share one wider hop.
    const clusters: Run[][] = [];
    for (const v of candidates) {
      const cluster = clusters.at(-1);
      if (cluster && v.x - cluster.at(-1)!.x < 2 * radius) cluster.push(v);
      else clusters.push([v]);
    }
    for (const cluster of clusters) {
      // Coincident verticals share one run: never bridged.
      if (new Set(cluster.map(v => v.x)).size < cluster.length) continue;
      const first = cluster[0]!.x, last = cluster.at(-1)!.x;
      const centre = (first + last) / 2;
      const rx = (last - first) / 2 + radius;
      const start = centre - rx, end = centre + rx;
      let blocked = false;
      for (const v of cluster) {
        const x = v.x;
        // A frame may surround the crossing. Only its perimeter is a border.
        if (options.borders?.some(b => distance(x, y, b) < border &&
          Math.min(x - b.x, b.x + b.width - x, y - b.y, b.y + b.height - y) < border)) { blocked = true; break; }
        if (options.obstacles?.some(b => distance(x, y, b) < radius + HALF_GAP) ||
            bends.some(b => distance(x, y, b) < clearance) ||
            horizontal.some(other => other !== h && distance(x, y, other) < clearance)) { blocked = true; break; }
      }
      if (blocked) continue;
      // A foreign vertical crowding either foot of the hop leaves it plain.
      const members = new Set(cluster);
      if (vertical.some(other => !members.has(other) && other.id !== h.id &&
        (distance(start, y, other) < clearance || distance(end, y, other) < clearance))) continue;
      const from = h.direction > 0 ? start : end, to = h.direction > 0 ? end : start;
      h.edits.push({ at: centre, path: `L${from} ${y} A${rx} ${radius} 0 0 ${h.direction > 0 ? 1 : 0} ${to} ${y} ` });
      for (const v of cluster) {
        const x = v.x;
        const crest = radius * Math.sqrt(Math.max(0, 1 - ((x - centre) / rx) ** 2));
        const dy = v.direction * HALF_GAP;
        v.edits.push({ at: y, path: `L${x} ${y - crest - dy} M${x} ${y - crest + dy} ` });
      }
      count++;
    }
  }
  if (!count || (options.mode === "auto" && count < AUTO_THRESHOLD)) return paths;
  const painted = new Map(paths);
  // Right-to-left insertions preserve the original command offsets.
  for (const run of [...horizontal, ...vertical].filter(r => r.edits.length).sort((a, b) => b.offset - a.offset)) {
    const d = painted.get(run.id)!;
    const insert = run.edits.sort((a, b) => run.direction * (a.at - b.at)).map(e => e.path).join("");
    painted.set(run.id, d.slice(0, run.offset) + insert + d.slice(run.offset));
  }
  return painted;
}

/** Shared by live and exported scenes. Bridges are on by default for the
 * architecture and ArchiMate paths that reach this helper; "off" avoids
 * even building the run index. */
export function sceneBridges(scene: SceneModel, mode: LinkBridges = "on", radius?: number) {
  if (mode === "off") return undefined;
  const metrics = sceneStrokeMetrics(scene.processConnectors === true, undefined);
  const widths = new Map<string, number>();
  const options: BridgeOptions = {
    mode, borders: scene.nodes.map(n => n.rect),
    obstacles: [...scene.connectorCutouts, ...scene.labels.map(l => l.box), ...scene.badges.map(b => b.box),
      ...scene.nodes.filter(n => n.kind !== "zone" || n.collapsed).map(n => n.rect)],
    widths,
  };
  const paths = new Map<string, string>();
  for (const edge of scene.edges) {
    if (edge.r7 && !edge.archimate && !edge.flow && !edge.bundle) {
      paths.set(edge.occurrence, connectorPath(edge.points, radius, edge.head?.pullbackWorld));
      widths.set(edge.occurrence, connectorStrokeWidth(edge, metrics));
    }
  }
  return { options, paths: bridgePaths(paths, options) };
}
