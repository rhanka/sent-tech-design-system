import { segmentDistance } from "../geometry.js";
// The engine router, asked for the links a layout does not route itself. The scene it receives is
// neutral: boxes, obstacles and label texts. No type, no notation, no layout name.
import { convertR7Scene } from "../r7Scene.js";
import { cardLineMeasurer } from "../presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, type SceneLayoutInput } from "../presentation/diagramSceneModel.js";
import { shippedSceneBindings, shippedSceneRegistry } from "../focus-bridge.js";
import type { Rect, Vec } from "./model.js";
import { cardMeasure } from "./text.js";

export interface Routed { readonly points: readonly Vec[]; readonly label?: { readonly box: Rect; readonly lines: readonly string[] } }
export interface RouteRequest {
  readonly boxes: readonly { readonly id: string; readonly rect: Rect; readonly zone?: string | undefined }[];
  readonly zones?: readonly { readonly id: string; readonly rect: Rect; readonly zone?: string | undefined }[];
  readonly obstacles: readonly Rect[];
  readonly links: readonly { readonly id: string; readonly from: string; readonly to: string; readonly label?: string | undefined }[];
}

const cache = new Map<string, ReadonlyMap<string, Routed>>();

export function engineRoutes(request: RouteRequest, labelText = 18): ReadonlyMap<string, Routed> {
  if (request.links.length === 0) return new Map();
  // The engine lets every link that leaves a card share one side, with one label for the bundle. When
  // the targets are on different sides, the minority is asked from its target, then read backwards.
  const at = new Map(request.boxes.map((box) => [box.id, box.rect]));
  const heading = (from: string, to: string) => { const a = at.get(from), b = at.get(to); return !a || !b ? "" : b.x >= a.x + a.width ? "E" : b.x + b.width <= a.x ? "W" : b.y > a.y ? "S" : "N"; };
  const flipped = new Set<string>();
  for (const id of new Set(request.links.map((link) => link.from))) {
    const sides = new Map<string, string[]>();
    for (const link of request.links) if (link.from === id) { const side = heading(id, link.to); sides.set(side, [...(sides.get(side) ?? []), link.id]); }
    const main = [...sides].sort((a, b) => b[1].length - a[1].length || "ESWN".indexOf(a[0]) - "ESWN".indexOf(b[0]))[0]![0];
    for (const [side, ids] of sides) if (side !== main) for (const other of ids) flipped.add(other);
  }
  const key = labelText + JSON.stringify(request);
  const known = cache.get(key);
  if (known) return known;
  // Local names: an id of the document may hold characters the engine escapes.
  const names = new Map<string, string>();
  const name = (id: string, prefix: string) => names.get(prefix + id) ?? (names.set(prefix + id, `${prefix}${String(names.size).padStart(3, "0")}`), names.get(prefix + id)!);
  const box = ({ x, y, width, height }: Rect) => ({ x, y, w: width, h: height });
  // Straight links first, then the short ones: a neighbour keeps its straight line, a long link goes around.
  const all = [...request.boxes.map((item) => item.rect), ...request.obstacles];
  const reach = (link: RouteRequest["links"][number]) => {
    const a = at.get(link.from)!, b = at.get(link.to)!, dx = Math.abs(a.x + a.width / 2 - b.x - b.width / 2), dy = Math.abs(a.y + a.height / 2 - b.y - b.height / 2);
    const x0 = Math.min(a.x + a.width / 2, b.x + b.width / 2), y0 = Math.min(a.y + a.height / 2, b.y + b.height / 2);
    const free = (dx < 2 || dy < 2) && !all.some((r) => r !== a && r !== b && r.x < x0 + dx + 1 && r.x + r.width > x0 - 1 && r.y < y0 + dy + 1 && r.y + r.height > y0 - 1);
    return dx + dy + (free ? 0 : 1e5);
  };
  const ordered = [...request.links].sort((a, b) => reach(a) - reach(b));
  const converted = convertR7Scene({
    schema: "r7-scene/1", id: "routes",
    zones: (request.zones ?? []).map((zone) => ({ id: name(zone.id, "n"), ...box(zone.rect), title: "z", ...(zone.zone ? { zone: name(zone.zone, "n") } : {}) })),
    cards: [
      ...request.boxes.map((card) => ({ id: name(card.id, "n"), ...box(card.rect), title: "c", ...(card.zone ? { zone: name(card.zone, "n") } : {}) })),
      ...request.obstacles.map((rect, index) => ({ id: `o${index}`, ...box(rect), title: "o" })),
    ],
    links: ordered.map((link) => ({ id: name(link.id, "l"), from: name(flipped.has(link.id) ? link.to : link.from, "n"), to: name(flipped.has(link.id) ? link.from : link.to, "n"), ...(link.label ? { label: link.label } : {}) })),
  });
  const input: SceneLayoutInput = { ...converted, registry: shippedSceneRegistry, bindings: shippedSceneBindings,
    collapsed: [], targetWidth: 1440, onRouteLabels: true, legend: "none", metrics: { edgeLabelSize: labelText, labelMargin: 14 },
    measureLines: cardLineMeasurer(cardMeasure) };
  const result = layoutScene(input);
  if (result.status !== "laid-out") return new Map();
  const scene = resolveSceneAtPaintZoom(result, input, { architecture: true, viewWidth: 1440, windowHeight: 900, fitToWindow: false }, false);
  const out = new Map<string, Routed>();
  for (const link of request.links) {
    const occurrence = `occurrence:r.${name(link.id, "l")}`;
    const edge = scene.edges.find((item) => item.occurrence === occurrence);
    if (edge === undefined) continue;
    const label = scene.labels.find((item) => item.occurrence === occurrence);
    // Reserve the pill padding on both sides of a measured line.
    const air = 7 * labelText / 18, points = edge.points.map(({ x, y }) => ({ x, y }));
    out.set(link.id, { points: flipped.has(link.id) ? points.reverse() : points, ...(label ? { label: { box: { x: label.box.x - air, y: label.box.y, width: label.box.width + 2 * air, height: label.box.height }, lines: label.lines } } : {}) });
  }
  if (cache.size >= 48) cache.clear();
  cache.set(key, out);
  return out;
}

/** The last point of a route, moved from the bounding box onto the outline of an event or a gateway. */
export function dock(points: readonly Vec[], rect: Rect, outline: "rect" | "ellipse" | "diamond", end: "start" | "end"): readonly Vec[] {
  if (outline === "rect" || points.length < 2) return points;
  const list = end === "end" ? [...points] : [...points].reverse();
  const tip = list.at(-1)!, before = list.at(-2)!;
  const a = rect.width / 2, b = rect.height / 2, cx = rect.x + a, cy = rect.y + b;
  const vertical = Math.abs(tip.x - before.x) < 0.5;
  if (vertical) {
    const u = Math.min(1, Math.abs(tip.x - cx) / a);
    const reach = outline === "diamond" ? b * (1 - u) : b * Math.sqrt(1 - u * u);
    list[list.length - 1] = { x: tip.x, y: before.y < cy ? cy - reach : cy + reach };
  } else {
    const u = Math.min(1, Math.abs(tip.y - cy) / b);
    const reach = outline === "diamond" ? a * (1 - u) : a * Math.sqrt(1 - u * u);
    list[list.length - 1] = { x: before.x < cx ? cx - reach : cx + reach, y: tip.y };
  }
  return end === "end" ? list : list.reverse();
}

/** Middle of the longest segment that can hold a pill, for the routes a layout draws itself. */
export function seatLabel(points: readonly Vec[], size: { readonly width: number; readonly height: number }, onConnector = false): Rect {
  let best = { score: onConnector ? -Infinity : -1, x: points[0]!.x, y: points[0]!.y };
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i - 1]!, q = points[i]!;
    const length = segmentDistance(q, p);
    const need = Math.abs(p.y - q.y) < 1 ? size.width : size.height;
    const score = length - need;
    if (score > best.score) best = { score, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  }
  return { x: best.x - size.width / 2, y: best.y - size.height / 2, ...size };
}
