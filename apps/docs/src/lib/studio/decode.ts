import type { Candidate, Citation, Graph, StudioDataset } from "@sentropic/graph/studio";

const schemas = new Set([
  "graphify_ontology_reconciliation_candidates_response_v1",
  "engram_ontology_reconciliation_candidates_response_v1",
]);
const id = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const list = (x: unknown) => x === undefined || (Array.isArray(x) && x.every(id));

// The workspace descriptor can label this artifact differently. The response owns its schema.
export function decodeQueue(input: unknown, ids?: Set<string>): StudioDataset["queue"] {
  if (!input || typeof input !== "object") return undefined;
  const q = input as Record<string, unknown>;
  if (typeof q.schema !== "string" || !schemas.has(q.schema) || !Array.isArray(q.items)
    || typeof q.total !== "number" || !Number.isSafeInteger(q.total) || q.total < q.items.length
    || (q.offset !== undefined && (typeof q.offset !== "number" || !Number.isSafeInteger(q.offset)
      || q.offset < 0 || q.offset > q.total - q.items.length))
    || (q.limit !== undefined && (typeof q.limit !== "number" || !Number.isSafeInteger(q.limit)
      || q.limit < q.items.length))
    || (q.stale !== undefined && typeof q.stale !== "boolean")) return undefined;
  const seen = new Set<string>();
  const items: Candidate[] = [];
  for (const item of q.items) {
    if (!item || typeof item !== "object") return undefined;
    const { id: rowId, candidate_id: leftId, canonical_id: rightId, score, tier, shared_terms, evidence_refs, reasons } = item;
    if (!id(rowId) || seen.has(rowId) || !id(leftId) || !id(rightId) || leftId === rightId ||
      (ids && (!ids.has(leftId) || !ids.has(rightId))) ||
      (score !== undefined && !Number.isFinite(score)) || (tier !== undefined && !id(tier)) ||
      ![shared_terms, evidence_refs, reasons].every(list)) return undefined;
    seen.add(rowId);
    items.push({ rowId, leftId, rightId, score, tier, shared_terms, evidence_refs, reasons });
  }
  return { items, total: q.total, stale: q.stale === true };
}

interface Pack {
  scene: Graph & { stats: { nodeCount: number; edgeCount: number } }
  graph: Graph
  entities: Record<string, { id: string; description?: { description: string } }>
  citations: { nodes: Record<string, { count: number; citations: {
    source_file: string; quote: string; page?: number; section?: string
  }[] }> }
  "class-hierarchies": Record<string, unknown>
  "reconciliation-candidates"?: unknown
}

function validate(graph: Graph) {
  const ids = new Set<string>();
  for (const node of graph.nodes) {
    if (!id(node.id) || ids.has(node.id)) throw new Error("Invalid node");
    ids.add(node.id);
    for (const key of ["x", "y", "fx", "fy"]) {
      if (key in node && !Number.isFinite(node[key])) throw new Error("Invalid position");
    }
  }
  for (const edge of graph.edges ?? graph.links ?? []) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) throw new Error("Invalid edge");
  }
  return ids;
}

export function decode(files: Pack, revision: string): StudioDataset {
  const { scene, graph, entities, citations } = files;
  const ids = validate(graph);
  const positions = validate(scene);
  if (positions.size !== ids.size || scene.stats.nodeCount !== ids.size ||
      scene.stats.edgeCount !== scene.edges?.length || Object.keys(entities).length !== ids.size ||
      Object.keys(citations.nodes).length !== ids.size) throw new Error("Mismatched graph counts");
  const nodes = graph.nodes.map(node => {
    const sidecar = entities[node.id];
    const entry = citations.nodes[node.id];
    if (!positions.has(node.id) || sidecar?.id !== node.id || entry?.count !== entry?.citations?.length) {
      throw new Error("Mismatched entity " + node.id);
    }
    const references: Citation[] = entry.citations.map((c, i) => {
      if (!id(c.source_file) || !id(c.quote)) throw new Error("Invalid citation");
      return { id: node.id + "/" + i, file: c.source_file, section: c.section, page: c.page, quote: c.quote };
    });
    return { ...node, description: sidecar.description?.description ?? node.description, references };
  });
  const shapes: Record<string, string> = {};
  const variants: Record<string, { fill?: string; border?: string }> = {};
  const dashes: Record<string, string> = {};
  for (const n of scene.nodes) {
    if (!n.type || typeof n.shape !== "string" || n.shape.endsWith("box")) continue;
    shapes[n.type] = n.shape;
    variants[n.type] = { fill: n.fill as string, border: n.border as string };
  }
  for (const e of scene.edges ?? []) if (e.relation && typeof e.dash === "string") dashes[e.relation] = e.dash;
  return {
    id: "mystery", label: "Mystery Sagas", revision, scene, graph: { ...graph, nodes },
    taxonomy: files["class-hierarchies"], queue: decodeQueue(files["reconciliation-candidates"], ids),
    profile: { shapes, dashes, variants, hubTypes: ["Character"], typeOrder: Object.keys(shapes) },
  };
}
