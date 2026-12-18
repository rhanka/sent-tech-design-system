import {
  DIAGRAM_NOTATION_V2_LAYER_TOKENS, DIAGRAM_NOTATION_V2_PIN, DIAGRAM_NOTATION_V2_SHAPES,
  type NotationV2LayerToken, type NotationV2Shape,
} from "@sentropic/diagram-core";
import type { Rect, Vec2 } from "../transform.js";

export const FRAME = "slide-16:9";
export const UNITS = "engram-scene-px/1";
export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = typeof SIDES[number];
export type Ends<T> = Readonly<{ source: T; target: T }>;
export type ById<T> = Readonly<Record<string, T>>;
export type Pin = Readonly<{ id: string; version: string; contentDigest: string }>;
export type NodeEvidence = Readonly<{
  entity: string; shape: NotationV2Shape; layer: NotationV2LayerToken; variant?: "and" | "or";
}>;

export interface Geometry {
  readonly view: string;
  readonly frame: typeof UNITS;
  readonly origin: "scene" | "preserved";
  readonly boxes: ById<Rect>;
  readonly routes: ById<readonly Vec2[]>;
  readonly labels?: ById<Rect>;
  readonly zoneBoxes?: ById<Rect>;
  readonly provenance: ById<"approximate" | "author">;
  readonly digest: string;
}

export interface SlidePlacement {
  readonly frame: typeof FRAME;
  readonly viewId: string;
  readonly scene: Rect;
  readonly geometry: Geometry;
  readonly sides: ById<Ends<Side>>;
}

export interface ShapesBody {
  readonly conformance: "conformant";
  readonly notationPin: Pin;
  readonly source: Readonly<{
    entry: string; documentId: string; revision: string; documentDigest: string; projectionDigest: string;
  }>;
  readonly layout: Readonly<{
    canvas: string; core: string; targetWidth: number; measureVersion: string; optionsDigest: string;
  }>;
  readonly nodes: ById<NodeEvidence>;
  readonly edges: ById<Ends<string> & { readonly relation: string }>;
  readonly contentBounds: Rect;
  readonly placement: SlidePlacement;
  readonly themePin?: Pin;
}

export interface DiagramShapesV1 {
  readonly pin: Pin;
  readonly body: ShapesBody;
  readonly contentDigest: string;
}

// The same closed grammar drives the packaged draft 2020-12 schema and the
// dependency-free reader. Cross-record constraints are checked separately.
export type Schema =
  | { type: "object"; properties: ById<Schema>; required: string[]; additionalProperties: false }
  | { type: "object"; additionalProperties: Schema; propertyNames: Schema }
  | { type: "array"; items: Schema; minItems: number }
  | { type: "number"; exclusiveMinimum?: number }
  | { type: "string"; pattern?: string; enum?: readonly string[]; const?: string };

function closed(properties: ById<Schema>, optional: string[] = []): Schema {
  return { type: "object", properties, required: Object.keys(properties).filter(k => !optional.includes(k)), additionalProperties: false };
}
const literal = (value: string): Schema => ({ type: "string", const: value });
const oneOf = (...values: string[]): Schema => ({ type: "string", enum: values });
const name: Schema = { type: "string", pattern: "\\S" };
const digest: Schema = { type: "string", pattern: "^[0-9a-f]{64}$" };
const version: Schema = { type: "string", pattern: "^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$" };
const map = (item: Schema): Schema => ({ type: "object", additionalProperties: item, propertyNames: name });
const number: Schema = { type: "number" };
const positive: Schema = { type: "number", exclusiveMinimum: 0 };
const rect = closed({ x: number, y: number, width: positive, height: positive });
const side = oneOf(...SIDES);
const geometry = closed({
  view: name, frame: literal(UNITS), origin: oneOf("scene", "preserved"), boxes: map(rect),
  routes: map({ type: "array", items: closed({ x: number, y: number }), minItems: 2 }),
  labels: map(rect), zoneBoxes: map(rect), provenance: map(oneOf("approximate", "author")), digest,
}, ["labels", "zoneBoxes"]);
const body = closed({
  conformance: literal("conformant"),
  notationPin: closed({ id: literal(DIAGRAM_NOTATION_V2_PIN.id), version: literal(DIAGRAM_NOTATION_V2_PIN.version),
    contentDigest: literal(DIAGRAM_NOTATION_V2_PIN.contentDigest) }),
  source: closed({ entry: name, documentId: name, revision: name, documentDigest: digest, projectionDigest: digest }),
  layout: closed({ canvas: version, core: version, targetWidth: positive, measureVersion: name, optionsDigest: digest }),
  nodes: map(closed({ entity: name, shape: oneOf(...DIAGRAM_NOTATION_V2_SHAPES),
    layer: oneOf(...DIAGRAM_NOTATION_V2_LAYER_TOKENS), variant: oneOf("and", "or") }, ["variant"])),
  edges: map(closed({ relation: name, source: name, target: name })),
  contentBounds: rect,
  placement: closed({ frame: literal(FRAME), viewId: name, scene: rect, geometry, sides: map(closed({ source: side, target: side })) }),
  themePin: closed({ id: name, version, contentDigest: digest }),
}, ["themePin"]);

const id = "ds:diagram-shapes";
const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  ...closed({ pin: closed({ id: literal(id), version: literal("1"), contentDigest: digest }), body, contentDigest: digest }),
};
export const rules = {
  profile: "archimate@2", pivot: "engram.diagram-pivot/0.2.0", expanded: true,
  frame: FRAME, units: UNITS, axes: "right-down", padding: 16, grid: 64, aspect: [16, 9],
  fit: "outward content bounds, centred common integer grid multiplier",
  coverage: "exact nodes, drawn edges, zones and visible edge labels by occurrence",
  endpoints: "source to target by role, all bends, final dock on owner boundary",
  provenance: "one per placed ID, approximate unless preserved, preserved origin iff any author",
  compensationEnds: ["diamond-hollow", "triangle-hollow", "arrow-half-open"],
  digest: "RFC8785 SHA-256 lowercase hex, instance over {pin,body}, geometry excludes digest",
};
// A release allowlist of one. Never auto-approve a changed schema or rule set.
export const DIAGRAM_SHAPES_V1_PIN = Object.freeze({
  id, version: "1", contentDigest: "5ffbb36792e08f6bab2819bdce2f3b942fcb861c22af0b6686df42158ec18e38",
});
export const contract = { pin: DIAGRAM_SHAPES_V1_PIN, schema, rules };
