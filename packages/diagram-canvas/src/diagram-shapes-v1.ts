import { canonicalBytes, DIAGRAM_NOTATION_V2_PIN, digestOfPreimage } from "@sentropic/diagram-core";
import { rectContainsRect } from "./geometry.js";
import type { SceneModel } from "./presentation/diagramSceneModel.js";
import { check, checked, readShapes, snapshot, validate, type Refusal } from "./shapes/check.js";
import {
  contract, DIAGRAM_SHAPES_V1_PIN, FRAME, UNITS, type ById, type DiagramShapesV1,
  type Ends, type Geometry, type Pin, type ShapesBody, type Side, type SlidePlacement,
} from "./shapes/contract.js";
import { dock, outward, slideFrame16x9 } from "./shapes/frame.js";
import { project, type ShapesPivot } from "./shapes/projection.js";
import type { Rect } from "./transform.js";

export { DIAGRAM_SHAPES_V1_PIN, slideFrame16x9 };
export type { DiagramShapesV1, Geometry, Pin, Refusal, ShapesBody, ShapesPivot, Side, SlidePlacement };

export interface ShapesPolicy {
  readonly approvedThemes?: readonly Pin[];
  /** Independently verified placement evidence for author-preserved IDs. */
  readonly preserved?: Geometry;
  /** Optional independent receipt for a particular live export. */
  readonly expectedContentDigest?: string;
}

type ReadResult = Refusal | { status: "ok"; placement: SlidePlacement; themePin?: Pin };
const placementPath = "shapes.body.placement";
const geometryPath = placementPath + ".geometry";
const same = (a: unknown, b: unknown) => canonicalBytes(a) === canonicalBytes(b);

function coverage(map: ById<unknown> | undefined, ids: string[], path: string): void {
  check(map && Object.keys(map).length === ids.length && ids.every(id => Object.hasOwn(map, id)),
    path, "Placement must cover exactly the projected IDs");
}

function checkGeometry(body: ShapesBody, expected: ReturnType<typeof project>, policy: ShapesPolicy) {
  const { scene, geometry: g, sides, viewId } = body.placement;
  const b = body.contentBounds;
  check(same(outward(b), b), "shapes.body.contentBounds", "Bounds must be rounded outwards on the scene grid");
  check(same(scene, slideFrame16x9(b)), placementPath + ".scene", "Incorrect centred frame");
  check(g.view === viewId, geometryPath + ".view", "View mismatch");
  const { digest, ...preimage } = g;
  check(digest === digestOfPreimage(preimage), geometryPath + ".digest", "Geometry digest mismatch");

  const nodes = Object.keys(expected.nodes);
  const edges = Object.keys(expected.edges);
  const zones = [...expected.zones.keys()];
  coverage(g.boxes, nodes, geometryPath + ".boxes");
  coverage(g.routes, edges, geometryPath + ".routes");
  coverage(sides, edges, placementPath + ".sides");
  if (zones.length) coverage(g.zoneBoxes, zones, geometryPath + ".zoneBoxes");
  else check(!g.zoneBoxes, geometryPath + ".zoneBoxes", "Omit absent zones");
  coverage(g.labels ?? {}, expected.labels, geometryPath + ".labels");
  coverage(g.provenance, [...nodes, ...edges, ...zones], geometryPath + ".provenance");

  const authors = Object.keys(g.provenance).filter(id => g.provenance[id] === "author");
  check(g.origin === (authors.length ? "preserved" : "scene"), geometryPath + ".origin", "Inconsistent provenance");
  const original = policy.preserved;
  if (authors.length && original) {
    const { digest, ...preserved } = original;
    check(original.origin === "preserved" && digestOfPreimage(preserved) === digest,
      geometryPath + ".provenance", "Invalid preserved geometry receipt");
  }
  for (const id of authors) {
    check(original?.view === viewId && original.frame === UNITS && original.provenance[id] === "author" &&
      (["boxes", "routes", "labels", "zoneBoxes"] as const).every(key =>
        same(g[key]?.[id] ?? null, original[key]?.[id] ?? null)),
    geometryPath + ".provenance." + id, "Unverified author placement");
  }

  for (const key of ["boxes", "labels", "zoneBoxes"] as const) {
    for (const [id, box] of Object.entries(g[key] ?? {})) {
      check(box.x + box.width > box.x && box.y + box.height > box.y && rectContainsRect(b, box),
        geometryPath + "." + key + "." + id, "Clipped or degenerate rectangle");
    }
  }
  for (const { parent, occurrence } of expected.view.nodes) {
    if (parent) check(rectContainsRect(g.boxes[parent]!, g.boxes[occurrence]!),
      geometryPath + ".boxes." + occurrence, "Nested node exceeds parent");
  }
  for (const [id, zone] of expected.zones) {
    check(zone.members.every(key => rectContainsRect(g.zoneBoxes![id]!, g.boxes[key]!)),
      geometryPath + ".zoneBoxes." + id, "Zone excludes member");
  }
  for (const [id, edge] of Object.entries(expected.edges)) {
    const route = g.routes[id]!;
    const start = route[0]!;
    const finish = route.at(-1)!;
    check(!same(start, finish) && route.every(p =>
      p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height),
    geometryPath + ".routes." + id, "Clipped route or coincident ends");
    for (const role of ["source", "target"] as const) {
      dock(g.boxes[edge[role]]!, role === "source" ? start : finish,
        placementPath + ".sides." + id + "." + role, sides[id]![role]);
    }
  }
}

/** Read raw JSON (including duplicate-key checks) or an already decoded data record. */
export function validateDiagramShapesV1(
  shapes: unknown, pivot: ShapesPivot, requestedFrame: string, policy: ShapesPolicy = {},
): ReadResult {
  return checked(() => {
    check(requestedFrame === FRAME, "frame", "Unsupported slide frame", "codec-frame-unsupported");
    const value = readShapes(shapes);
    check(value.pin && same(value.pin, DIAGRAM_SHAPES_V1_PIN), "shapes.pin", "Unknown shapes pin", "codec-contract-unsupported");
    validate(contract.schema, value, "shapes");
    const { pin, body, contentDigest } = value as unknown as DiagramShapesV1;
    check(contentDigest === digestOfPreimage({ pin, body }) &&
      (policy.expectedContentDigest === undefined || policy.expectedContentDigest === contentDigest),
    "shapes.contentDigest", "Instance digest mismatch");
    const expected = project(snapshot(pivot, "pivot") as ShapesPivot, body.placement.viewId);
    for (const key of ["source", "nodes", "edges"] as const) {
      check(same(body[key], expected[key]), "shapes.body." + key, "Projection mismatch");
    }
    check(!body.themePin || policy.approvedThemes?.some(theme => same(body.themePin, theme)),
      "shapes.body.themePin", "Unapproved theme pin", "codec-contract-unsupported");
    checkGeometry(body, expected, policy);
    return { status: "ok" as const, placement: body.placement, ...(body.themePin && { themePin: body.themePin }) };
  });
}

export interface ShapesInput {
  readonly pivot: ShapesPivot;
  readonly viewId: string;
  readonly scene: SceneModel;
  readonly layout: Omit<ShapesBody["layout"], "optionsDigest">;
  /** Effective JSON inputs, including any additional layout controls. */
  readonly options: {
    readonly presentation: unknown;
    readonly hints: unknown;
    readonly metrics: unknown;
    readonly collapsed: readonly string[];
    readonly legend: "none";
    readonly locale: string;
    readonly [key: string]: unknown;
  };
  readonly zoneBoxes?: ById<Rect>;
  readonly docks?: ById<Ends<"north" | "east" | "south" | "west">>;
  readonly themePin?: Pin;
}

/** Project the final expanded scene, without camera, viewport or slide-slot transforms. */
export function createDiagramShapesV1(input: ShapesInput, policy: ShapesPolicy = {}):
  Refusal | { status: "ok"; shapes: DiagramShapesV1 } {
  return checked(() => {
    const { scene, viewId, options, zoneBoxes, themePin } = input;
    const pivot = snapshot(input.pivot, "pivot") as ShapesPivot;
    const { source, nodes, edges } = project(pivot, viewId);
    check(scene.bounds && !scene.linkLegend && !scene.processLegend && !scene.badges.length &&
      !options.collapsed.length && options.legend === "none" && options.locale.trim() &&
      ["presentation", "hints", "metrics"].every(k => Object.hasOwn(options, k)),
    "scene", "Expected expanded content without badges or legends");
    const contentBounds = outward(scene.bounds);
    const boxes = Object.fromEntries(scene.nodes.map(node => {
      check(!node.collapsed && (node.kind === "card" || node.kind === "zone") &&
        Object.hasOwn(nodes, node.occurrence) && nodes[node.occurrence]!.entity === node.entity,
      "scene.nodes", "Unexpected or folded node");
      return [node.occurrence, node.rect];
    }));
    const labels = Object.fromEntries(scene.labels.map(label => {
      check(!label.bundle && !label.leader?.length, "scene.labels", "Unsupported label decoration");
      return [label.occurrence, label.box];
    }));
    const routes = Object.fromEntries(scene.edges.map(edge => {
      check(!edge.bundle && !edge.flow && edge.points.length >= 2 && Object.hasOwn(edges, edge.occurrence),
        "scene.edges", "Expected an unbundled route");
      return [edge.occurrence, edge.points];
    }));
    check(scene.nodes.length === Object.keys(boxes).length && scene.labels.length === Object.keys(labels).length &&
      scene.edges.length === Object.keys(routes).length, "scene", "Repeated placement");
    const compass = { north: "top", east: "right", south: "bottom", west: "left" } as const;
    const sides = Object.fromEntries(Object.entries(routes).map(([id, route]) => {
      const edge = edges[id]!;
      function side(role: "source" | "target"): Side {
        const evidence = input.docks?.[id]?.[role];
        check(evidence === undefined || Object.hasOwn(compass, evidence), "scene.edges." + id, "Unknown dock side");
        return dock(boxes[edge[role]]!, role === "source" ? route[0]! : route.at(-1)!,
          "scene.edges." + id + "." + role, evidence && compass[evidence]);
      }
      return [id, { source: side("source"), target: side("target") }];
    }));
    const ids = [...Object.keys(boxes), ...Object.keys(routes), ...Object.keys(zoneBoxes ?? {})];
    const provenance = Object.fromEntries(ids.map(id => [id, "approximate" as const]));
    const geometry = {
      view: viewId, frame: UNITS, origin: "scene", boxes, routes, provenance,
      ...(scene.labels.length > 0 && { labels }), ...(zoneBoxes && { zoneBoxes }),
    } as const;
    const body: ShapesBody = {
      conformance: "conformant", notationPin: DIAGRAM_NOTATION_V2_PIN, source,
      layout: { ...input.layout, optionsDigest: digestOfPreimage({ ...input.layout, options }) },
      nodes, edges, contentBounds, ...(themePin === undefined ? {} : { themePin }),
      placement: { frame: FRAME, viewId, scene: slideFrame16x9(contentBounds),
        geometry: { ...geometry, digest: digestOfPreimage(geometry) }, sides },
    };
    const data = { pin: DIAGRAM_SHAPES_V1_PIN, body };
    const shapes = snapshot({ ...data, contentDigest: digestOfPreimage(data) }, "shapes") as DiagramShapesV1;
    const result = validateDiagramShapesV1(shapes, pivot, FRAME, policy);
    if (result.status === "refused") return result;
    return { status: "ok" as const, shapes };
  });
}
