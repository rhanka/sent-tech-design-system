import {
  ARCHIMATE2_PROFILE_ID, archimate2Notation, archimate2Profile, isEntityRef, isRelationRef,
  resolveNotationEntity, resolveNotationRelation, type AttributeValue,
} from "@sentropic/diagram-core";
import { check, record } from "./check.js";
import { rules, type ById, type NodeEvidence, type ShapesBody } from "./contract.js";

// Structural subset of an already projected, validated 0.2.0 pivot. The peer
// owns envelope projection, profile admission, ranks and semantic validation.
interface Element {
  readonly entity: string;
  readonly profile: string;
  readonly type: string;
  readonly attributes: ById<unknown>;
}
interface Relation {
  readonly relation: string;
  readonly profile: string;
  readonly type: string;
  readonly name?: string;
  readonly attributes: ById<unknown>;
  readonly ends: readonly { role: string; entity: string; part?: string }[];
}
interface View {
  readonly view: string;
  readonly nodes: readonly { occurrence: string; entity: string; parent?: string; nestedBy?: string; collapsed?: true }[];
  readonly edges: readonly { occurrence: string; relation: string; ends: readonly { role: string; occurrence: string }[] }[];
  readonly zones?: readonly { zone: string; members: readonly string[] }[];
}
export interface ShapesPivot {
  readonly format: string;
  readonly source: { entry: string; documentId: string; revision: string | number };
  readonly digests: { document: string; projection: ById<string> };
  readonly elements: readonly Element[];
  readonly relations: readonly Relation[];
  readonly views: readonly View[];
}

function index<T>(values: readonly T[], id: (value: T) => string, path: string): Map<string, T> {
  check(Array.isArray(values), path, "Expected an array");
  const map = new Map<string, T>();
  for (const item of values) {
    const key = id(item);
    check(typeof key === "string" && key.trim() && !map.has(key), path, "Expected unique non-empty identifiers");
    map.set(key, item);
  }
  return map;
}

// Only forward the attributes Core reads for visual slots. The projector
// retains Core attribute envelopes. Flat scalars are also used by the peer.
function attributes(raw: ById<unknown>, path: string): ById<AttributeValue> {
  check(record(raw), path, "Missing notation attributes");
  const result: Record<string, AttributeValue> = {};
  for (const key of ["layer", "operator", "accessMode", "directed", "strength"]) {
    if (!Object.hasOwn(raw, key)) continue;
    const field = raw[key];
    const value = record(field) ? field.value : field;
    check(typeof value === "string" || typeof value === "boolean", path + "." + key, "Invalid notation attribute");
    if (key === "directed") check(typeof value === "boolean", path + "." + key, "Expected boolean direction");
    if (key === "accessMode") check(["read", "write", "read-write", "unspecified"].includes(String(value)),
      path + "." + key, "Unknown access mode");
    result[key] = { kind: "enum", value: String(value) };
  }
  return result;
}

function nodeEvidence(element: Element | undefined, path: string): NodeEvidence {
  check(element?.profile === ARCHIMATE2_PROFILE_ID && isEntityRef(element.entity), path, "Expected an ArchiMate entity");
  const attrs = attributes(element.attributes, path);
  const spec = resolveNotationEntity(archimate2Notation, {
    id: element.entity, profile: ARCHIMATE2_PROFILE_ID, type: element.type, attributes: attrs,
  });
  check(spec?.shape && spec.layerToken, path, "Unknown ArchiMate concept");
  check(!attrs.operator || spec.role === "notation-junction", path + ".operator", "Unexpected junction operator");
  const layer = attrs.layer;
  check(!layer || ("value" in layer && layer.value === spec.layerToken), path + ".layer", "Inconsistent layer");
  const base = { entity: element.entity, shape: spec.shape, layer: spec.layerToken };
  if (spec.role !== "notation-junction") return base;
  const operator = attrs.operator;
  check(operator && "value" in operator && operator.value === spec.variant &&
    (spec.variant === "and" || spec.variant === "or"), path + ".operator", "Expected junction operator");
  return { ...base, variant: spec.variant };
}

function end<T extends { role: string }>(ends: readonly T[], role: string, path: string): T {
  const matches = ends.filter(e => e.role === role);
  check(ends.length === 2 && matches.length === 1, path + "." + role, "Expected one end per role");
  return matches[0]!;
}

function checkParents(view: View, nodes: ById<NodeEvidence>, relations: Map<string, Relation>): void {
  const parents = new Map<string, string>();
  for (const item of view.nodes) {
    const path = "pivot.nodes." + item.occurrence;
    const { parent, nestedBy } = item;
    check(item.collapsed === undefined, path + ".collapsed", "Folded placement");
    if (parent === undefined && nestedBy === undefined) continue;
    const rel = nestedBy && relations.get(nestedBy);
    check(parent && Object.hasOwn(nodes, parent) && rel && rel.profile === rules.profile, path, "Missing parent or nesting relation");
    const grouping = rel.type === "groupingContainment";
    check(grouping ? nodes[parent]!.layer === "grouping" :
      ["composition", "aggregation", "assignment", "realization", "access", "specialization"].includes(rel.type),
    path, "Unsupported nesting relation");
    const reverse = rel.type === "specialization";
    check(end(rel.ends, grouping ? "parent" : reverse ? "target" : "source", path).entity === nodes[parent]!.entity &&
      end(rel.ends, grouping ? "child" : reverse ? "source" : "target", path).entity === item.entity,
    path, "Nesting role disagreement");
    parents.set(item.occurrence, parent);
  }
  const done = new Set<string>();
  for (const id of parents.keys()) {
    const visited = new Set<string>();
    let next: string | undefined = id;
    while (next !== undefined && !done.has(next)) {
      check(!visited.has(next), "pivot.nodes." + id, "Parent cycle");
      visited.add(next);
      next = parents.get(next);
    }
    for (const key of visited) done.add(key);
  }
}

export function project(pivot: ShapesPivot, viewId: string) {
  check(pivot.format === rules.pivot, "pivot.format", "Expected pivot 0.2.0");
  const view = index(pivot.views, v => v.view, "pivot.views").get(viewId);
  check(view && Object.hasOwn(pivot.digests.projection, viewId), "shapes.body.placement.viewId", "Unresolved view");
  const revision = pivot.source.revision;
  check(typeof revision === "string" || Number.isSafeInteger(revision), "pivot.source.revision", "Invalid source revision");
  const source = {
    entry: pivot.source.entry, documentId: pivot.source.documentId, revision: String(revision),
    documentDigest: pivot.digests.document, projectionDigest: pivot.digests.projection[viewId]!,
  };
  const elements = index(pivot.elements, e => e.entity, "pivot.elements");
  const relations = index(pivot.relations, r => r.relation, "pivot.relations");
  const occurrences = index(view.nodes, n => n.occurrence, "pivot.nodes");
  check(occurrences.size > 0, "pivot.nodes", "Empty view");
  const nodes = Object.fromEntries([...occurrences].map(([id, node]) =>
    [id, nodeEvidence(elements.get(node.entity), "pivot.nodes." + id)]));
  checkParents(view, nodes, relations);

  const labels: string[] = [];
  const edges: ShapesBody["edges"] = Object.fromEntries([...index(view.edges, e => e.occurrence, "pivot.edges")].map(([id, edge]) => {
    const path = "pivot.edges." + id;
    const rel = relations.get(edge.relation);
    check(!occurrences.has(id) && rel?.profile === ARCHIMATE2_PROFILE_ID && isRelationRef(rel.relation),
      path, "Expected a distinct ArchiMate edge");
    const spec = resolveNotationRelation(archimate2Notation, archimate2Profile, {
      id: rel.relation, profile: ARCHIMATE2_PROFILE_ID, type: rel.type,
      attributes: attributes(rel.attributes, path), endpoints: [],
    });
    check(spec?.encoding === "arrow", path, "Expected a drawn relation");
    check(!spec.endLabel, path, "Separate end captions are unsupported");
    if (rel.name || [spec.startEnd, spec.endEnd].some(v => v && rules.compensationEnds.includes(v))) labels.push(id);
    function owner(role: string) {
      const key = end(edge.ends, role, path).occurrence;
      const semantic = end(rel!.ends, role, path);
      // ArchiMate 2 declares no ports. Other profiles require their own owner mapping.
      check(semantic.part === undefined && occurrences.has(key) && nodes[key]!.entity === semantic.entity,
        path + "." + role, "Endpoint owner mismatch");
      return key;
    }
    return [id, { relation: rel.relation, source: owner("source"), target: owner("target") }];
  }));
  const zones = index(view.zones ?? [], z => z.zone, "pivot.zones");
  for (const [id, zone] of zones) {
    check(!occurrences.has(id) && !Object.hasOwn(edges, id) && zone.members.length > 0 &&
      new Set(zone.members).size === zone.members.length && zone.members.every(key => occurrences.has(key)),
    "pivot.zones." + id, "Invalid zone or membership");
  }
  return { view, source, nodes, edges, labels, zones };
}
