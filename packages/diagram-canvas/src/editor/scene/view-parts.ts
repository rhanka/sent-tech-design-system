/** Editor-only hit records for the already painted reader plan. No second layout or SVG. */
import type { OccurrenceRef, Point, ViewDocument } from "@sentropic/diagram-core";
import { parentOccurrenceOf } from "@sentropic/diagram-core";
import { applyPoint, applyRect, invert, worldToView } from "../../transform.js";
import type { Rect, Shape, ViewPlan } from "../../views/index.js";
import { portPoint } from "../../views/layouts/retained.js";
import { textWidth } from "../../views/text.js";
import type { EditorSceneSubpart, EditorViewportState } from "../core/contracts.js";
import { refuse } from "../messages.js";

export interface ViewPart extends EditorSceneSubpart {
  /** CSS pixels relative to the scroll viewport. Bounds stay in world units. */
  readonly css: Rect;
  readonly ownerOccurrence?: OccurrenceRef;
  readonly originals?: readonly OccurrenceRef[];
  readonly outline?: string;
  readonly points?: readonly Point[];
}

export interface SurfaceMetrics {
  readonly width: number;
  readonly height: number;
  readonly scrollLeft: number;
  readonly scrollTop: number;
  readonly devicePixelRatio: number;
  /** Rendered SVG box relative to the unscrolled content. */
  readonly svg: Rect;
}

export function viewportFor(plan: ViewPlan, { svg, ...metrics }: SurfaceMetrics): EditorViewportState {
  const [x, y, w, h] = String(plan.root.attrs.viewBox).split(" ").map(Number);
  const zoom = Math.min(svg.width / w!, svg.height / h!);
  if (!(zoom > 0) || !Number.isFinite(zoom)) refuse("geometry");
  return { ...metrics, transform: {
    x: x! - (svg.x + (svg.width - zoom * w!) / 2) / zoom,
    y: y! - (svg.y + (svg.height - zoom * h!) / 2) / zoom, zoom,
  } };
}

function matrix(v: EditorViewportState) {
  const { x, y, zoom } = v.transform;
  if (!(zoom > 0) || ![zoom, x, y, v.scrollLeft, v.scrollTop].every(Number.isFinite)) refuse("geometry");
  return worldToView({ x: x + v.scrollLeft / zoom, y: y + v.scrollTop / zoom, zoom });
}

export function worldPoint(viewport: EditorViewportState, point: Point): Point {
  const inverse = invert(matrix(viewport));
  if (!inverse || !Number.isFinite(point.x) || !Number.isFinite(point.y)) refuse("geometry");
  return applyPoint(inverse, point);
}

export function screenPoint(viewport: EditorViewportState, point: Point): Point {
  return applyPoint(matrix(viewport), point);
}

function bounds(points: readonly Point[]): Rect {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function viewParts(plan: ViewPlan, view: ViewDocument, viewport: EditorViewportState): ViewPart[] {
  const transform = matrix(viewport);
  const result: ViewPart[] = [];
  function add(part: Omit<ViewPart, "css">) {
    result.push({ ...part, css: applyRect(transform, part.bounds) });
  }
  const roots = new Map(plan.root.children?.map(s => [s.attrs["data-card"], s]));
  const boxes = new Map(plan.facts.boxes.map(b => [b.id, b.rect]));
  for (const { id, rect, outline, container } of plan.facts.boxes) {
    const occurrence = view.entityOccurrences[id]?.id;
    const root = roots.get(id);
    if (!occurrence || !root) continue;
    const name = String(root.attrs["aria-label"] ?? occurrence);
    add({ occurrence, kind: "body", id: id + ":body", bounds: rect, accessibleName: name, outline });
    const handle = { x: rect.x + rect.width - 12, y: rect.y + (container ? 48 : rect.height / 2 - 12), width: 24, height: 24 };
    add({ occurrence, kind: "handle", id: id + ":handle", bounds: handle, accessibleName: name });
    let index = 0;
    function read(s: Shape) {
      const a = s.attrs;
      if (a["data-toggle"]) {
        const [x, y] = String(a.transform).slice(10, -1).split(" ").map(Number);
        const size = Number(s.children?.find(c => c.tag === "rect")?.attrs.width);
        add({ occurrence: occurrence!, kind: "toggle", id: id + ":toggle", accessibleName: String(a["aria-label"]),
          bounds: { x: rect.x + x!, y: rect.y + y!, width: size, height: size } });
      }
      if (a["data-slot"] === "title" && s.content) {
        const size = Number(a["font-size"]), width = textWidth(s.content, "title", size);
        const x = rect.x + Number(a.x) - (a["text-anchor"] === "middle" ? width / 2 : a["text-anchor"] === "end" ? width : 0);
        add({ occurrence: occurrence!, kind: "label", id: id + ":label:" + index++, accessibleName: s.content,
          bounds: { x, y: rect.y + Number(a.y) - size, width, height: size * 1.3 } });
      }
      s.children?.forEach(read);
    }
    read(root);
  }
  for (const port of Object.values(view.portOccurrences)) {
    const box = boxes.get(port.ownerOccurrence);
    if (!box) continue;
    const { x, y } = portPoint(box, port);
    add({ occurrence: port.id, ownerOccurrence: port.ownerOccurrence, id: port.id + ":port", kind: "port",
      bounds: { x: x - 6, y: y - 6, width: 12, height: 12 } });
  }
  for (const link of plan.facts.links) {
    const originals = link.originals?.map(id => view.relationOccurrences[id]!.id);
    if (!originals?.length) continue;
    const base = { occurrence: originals[0]!, originals };
    add({ ...base, kind: "shaft", id: link.id + ":shaft", bounds: bounds(link.points), points: link.points });
    if (link.label) add({ ...base, kind: "label", id: link.id + ":label", bounds: link.label.box, accessibleName: link.label.text });
    link.headBoxes?.forEach((box, index) => add({ ...base, kind: "head", id: link.id + ":head:" + index, bounds: box }));
  }
  return result;
}

/** Selection follows its nearest visible ancestor on a fold. */
export function visibleFocus(view: ViewDocument, plan: ViewPlan, selected: OccurrenceRef) {
  const visible = new Set(plan.facts.boxes.map(b => b.id));
  let id: OccurrenceRef | undefined = view.portOccurrences[selected]?.ownerOccurrence ?? selected;
  while (id && !visible.has(id)) id = parentOccurrenceOf(view, id);
  return id;
}
