import { DIAGRAM_SCENE_SPACING } from "../layout/spacing.generated.js";
import type { Rect } from "../transform.js";
import { connectorPath } from "./connectorPath.js";
import type { SceneModel } from "./diagramSceneModel.js";

export type LinkBridges = "off" | "auto" | "on";
export interface BridgeOptions {
  readonly mode: LinkBridges;
  readonly borders?: readonly Rect[];
  readonly obstacles?: readonly Rect[];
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
 * the crest so the arc is legible even over a tinted or transparent frame. */
export function bridgePaths(paths: ReadonlyMap<string, string>, options?: BridgeOptions): ReadonlyMap<string, string> {
  if (!options || options.mode === "off") return paths;
  const { horizontal, vertical, bends } = runs(paths);
  const clearance = RADIUS + routeSpacing;
  const border = RADIUS + routeBorderClearance;
  let count = 0;
  for (const h of horizontal) for (const v of vertical) {
    const x = v.x, y = h.y;
    if (h.id === v.id || x - h.x < clearance || h.x + h.width - x < clearance ||
        y - v.y < clearance + HALF_GAP || v.y + v.height - y < clearance) continue;
    // A frame may surround the crossing. Only its perimeter is a border.
    if (options.borders?.some(b => distance(x, y, b) < border &&
      Math.min(x - b.x, b.x + b.width - x, y - b.y, b.y + b.height - y) < border)) continue;
    if (options.obstacles?.some(b => distance(x, y, b) < RADIUS + HALF_GAP) ||
        bends.some(b => distance(x, y, b) < clearance) ||
        horizontal.some(other => other !== h && distance(x, y, other) < clearance) ||
        // Two verticals crossing the same horizontal can both get arcs.
        // Reserve a radius for each side of the 24-unit gap.
        vertical.some(other => other !== v && distance(x, y, other) < clearance + RADIUS)) continue;
    const dx = h.direction * RADIUS, dy = v.direction * HALF_GAP;
    h.edits.push({ at: x, path: `L${x - dx} ${y} A${RADIUS} ${RADIUS} 0 0 ${dx > 0 ? 1 : 0} ${x + dx} ${y} ` });
    v.edits.push({ at: y, path: `L${x} ${y - RADIUS - dy} M${x} ${y - RADIUS + dy} ` });
    count++;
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

/** Shared by live and exported scenes. Off avoids even building the run index. */
export function sceneBridges(scene: SceneModel, mode: LinkBridges = "off", radius?: number) {
  if (mode === "off") return undefined;
  const options: BridgeOptions = {
    mode, borders: scene.nodes.map(n => n.rect),
    obstacles: [...scene.connectorCutouts, ...scene.labels.map(l => l.box), ...scene.badges.map(b => b.box),
      ...scene.nodes.filter(n => n.kind !== "zone" || n.collapsed).map(n => n.rect)],
  };
  const paths = new Map<string, string>();
  for (const edge of scene.edges) {
    if (edge.r7 && !edge.archimate && !edge.flow && !edge.bundle) {
      paths.set(edge.occurrence, connectorPath(edge.points, radius, edge.head?.pullbackWorld));
    }
  }
  return { options, paths: bridgePaths(paths, options) };
}
