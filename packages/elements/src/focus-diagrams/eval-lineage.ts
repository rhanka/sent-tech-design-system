import type { SceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import { markdownCell, renderBoundedMarkdownTable } from "../bench-charts/common.js";

export type LineageKind = "protocol" | "reference" | "route" | "prompt" | "run" | "cached-output" | "result";
export type LineageRelation = "uses" | "produces" | "reuses" | "revises" | "compared-with";

export interface LineageNode {
  readonly id: string;
  readonly kind: LineageKind;
  readonly label: string;
  readonly evidenceId: string;
  readonly modelRef?: string;
  readonly effort?: string;
  readonly promptSha256?: string;
  readonly runRef?: string;
  readonly protocolRef?: string;
  readonly sliceRef?: string;
  readonly atUtc?: string;
  readonly status?: "production" | "candidate" | "historical" | "withdrawn";
  readonly statusEvidenceId?: string;
  readonly stage?: string;
  readonly split?: string;
  readonly scorePolicy?: string;
  readonly sourceRevision?: string;
  readonly missingReason?: string;
}

export interface LineageEdge {
  /** For uses and reuses, the input is from and the consumer is to. */
  readonly from: string;
  readonly to: string;
  readonly relation: LineageRelation;
  readonly evidenceId: string;
}

export interface EvalLineage {
  readonly label: string;
  readonly nodes: readonly LineageNode[];
  readonly edges: readonly LineageEdge[];
}

type Entity = SceneDocument["entities"][string];
type Flow = SceneDocument["relations"][string];

export interface LineageNodeRow extends LineageNode {
  readonly entityId: Entity["id"];
  readonly upstreamIds: readonly string[];
  readonly downstreamIds: readonly string[];
}

export interface LineageEdgeRow extends LineageEdge {
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly label: string;
  /** Comparisons are symmetric and appear only in the table. */
  readonly sceneRelationId: Flow["id"] | null;
}

export interface EvalLineageProjection {
  readonly label: string;
  readonly scene: SceneDocument;
  readonly nodeRows: readonly LineageNodeRow[];
  readonly edgeRows: readonly LineageEdgeRow[];
}

const nodeKinds = Object.freeze({
  protocol: "document", reference: "source", route: "document", prompt: "document",
  run: "transform", "cached-output": "store", result: "sink",
});
const relationLabels = Object.freeze({
  uses: "used by", produces: "produces", reuses: "reused by", revises: "revises", "compared-with": "compared with",
});
const profile = "dataflow@1";
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const text = (value: string) => ({ kind: "text", value } as const);
const enumeration = (value: string) => ({ kind: "enum", value } as const);

// Escape UTF-16 units outside the scene ID alphabet. Dots only occur as
// escapes here, so a literal input ID cannot collide with an escaped one.
const localId = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, (char) =>
  `.${char.charCodeAt(0).toString(16).padStart(4, "0")}`);

function requireText(value: unknown, path: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${path} must be a nonempty string`);
}

/**
 * Project aggregate provenance into the closed dataflow scene and complete,
 * keyed tables. Layout, DOM and source resolution belong to the host.
 */
export function buildEvalLineage(
  input: EvalLineage, { documentKey = "eval-lineage" }: { readonly documentKey?: string } = {},
): EvalLineageProjection {
  requireText(input.label, "label");
  requireText(documentKey, "documentKey");
  // These are the shipped profile limits, including isolated nodes.
  if (input.nodes.length > 1000) throw new Error("nodes exceeds the dataflow@1 limit of 1000");
  const nodes = new Map<string, LineageNode>();
  const incoming = new Map<string, Set<string>>();
  const outgoing = new Map<string, Set<string>>();

  input.nodes.forEach((node, index) => {
    const path = `nodes[${index}]`;
    requireText(node.id, `${path}.id`);
    if (nodes.has(node.id)) throw new Error(`${path}.id duplicates "${node.id}"`);
    requireText(node.evidenceId, `${path}.evidenceId`);
    requireText(node.label, `${path}.label`);
    if ([...node.label].length > 200) throw new Error(`${path}.label exceeds the dataflow@1 name limit of 200`);
    if (!Object.hasOwn(nodeKinds, node.kind)) throw new Error(`${path}.kind is unknown`);
    if (node.promptSha256 !== undefined && !/^[a-f0-9]{64}$/i.test(node.promptSha256)) {
      throw new Error(`${path}.promptSha256 must contain 64 hex characters`);
    }
    if (node.status === "production") {
      requireText(node.statusEvidenceId, `${path}.statusEvidenceId`);
      if (node.statusEvidenceId === node.evidenceId) {
        throw new Error(`${path}.statusEvidenceId must identify separate evidence of promotion`);
      }
    }
    nodes.set(node.id, node);
    incoming.set(node.id, new Set());
    outgoing.set(node.id, new Set());
  });

  const edges = input.edges.map((edge, index) => {
    const path = `edges[${index}]`;
    for (const endpoint of ["from", "to"] as const) {
      if (!nodes.has(edge[endpoint])) throw new Error(`${path}.${endpoint} does not resolve: "${edge[endpoint]}"`);
    }
    requireText(edge.evidenceId, `${path}.evidenceId`);
    if (!Object.hasOwn(relationLabels, edge.relation)) throw new Error(`${path}.relation is unknown`);
    if (edge.relation === "compared-with") {
      if (edge.from === edge.to) throw new Error(`${path} compares a node with itself`);
      return compare(edge.from, edge.to) <= 0 ? edge : { ...edge, from: edge.to, to: edge.from };
    }
    incoming.get(edge.to)!.add(edge.from);
    outgoing.get(edge.from)!.add(edge.to);
    return edge;
  }).sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to) ||
    compare(a.relation, b.relation) || compare(a.evidenceId, b.evidenceId));

  // Process the least available ID first for a stable topological order.
  const remaining = new Map([...incoming].map(([id, parents]) => [id, parents.size]));
  const ready = [...nodes.keys()].filter((id) => remaining.get(id) === 0).sort().reverse();
  const entityId = (id: string) => `entity:n-${localId(id)}` as Entity["id"];
  const nodeRows: LineageNodeRow[] = [];
  while (ready.length > 0) {
    const id = ready.pop()!;
    const downstreamIds = [...outgoing.get(id)!].sort();
    nodeRows.push({ ...nodes.get(id)!, entityId: entityId(id), upstreamIds: [...incoming.get(id)!].sort(), downstreamIds });
    for (const child of downstreamIds) {
      const count = remaining.get(child)! - 1;
      remaining.set(child, count);
      if (count === 0) ready.push(child);
    }
    ready.sort((a, b) => compare(b, a));
  }
  if (nodeRows.length !== nodes.size) throw new Error("edges contain a derivation cycle");

  const entities: Record<string, Entity> = {};
  for (const row of nodeRows) {
    entities[row.entityId] = {
      id: row.entityId, profile, type: "node",
      attributes: { name: text(row.label), kind: enumeration(nodeKinds[row.kind]) },
    };
  }
  const relations: Record<string, Flow> = {};
  const relationshipKeys = new Set<string>();
  const edgeRows = edges.map((edge): LineageEdgeRow => {
    const label = relationLabels[edge.relation];
    // A length prefix keeps the key stable and unambiguous with arbitrary IDs.
    const key = [edge.from, edge.to, edge.relation, edge.evidenceId]
      .map((part) => `${part.length}-${localId(part)}`).join("-");
    if (relationshipKeys.has(key)) throw new Error(`Duplicate relationship "${edge.from}" — "${edge.to}" (${edge.evidenceId})`);
    relationshipKeys.add(key);
    const sceneRelationId = edge.relation === "compared-with" ? null : `relation:r-${key}` as Flow["id"];
    if (sceneRelationId !== null) {
      relations[sceneRelationId] = {
        id: sceneRelationId, profile, type: "flow",
        endpoints: [{ role: "source", target: entityId(edge.from) }, { role: "target", target: entityId(edge.to) }],
        attributes: { label: text(label), kind: enumeration("batch") },
      };
    }
    return { ...edge, fromLabel: nodes.get(edge.from)!.label, toLabel: nodes.get(edge.to)!.label, label, sceneRelationId };
  });
  if (Object.keys(relations).length > 5000) throw new Error("edges exceeds the dataflow@1 flow limit of 5000");
  return {
    label: input.label, nodeRows, edgeRows,
    scene: {
      documentId: `document:d-${localId(documentKey)}` as SceneDocument["documentId"],
      schemaVersion: { major: 1, minor: 1 }, revision: 0, profileRefs: [profile],
      typeDefinitions: {}, ports: {}, resources: {}, extensions: [], entities, relations,
    },
  };
}

/** Bounded text preview. Keep the complete tables in the provenance annex. */
export function formatEvalLineageMarkdown({ nodeRows, edgeRows }: EvalLineageProjection): string {
  return renderBoundedMarkdownTable({
    summary: "Evaluation lineage. See the full provenance annex for every node, relationship and source.",
    headers: ["Record", "Name or relationship", "Evidence"],
    rows: [
      ...nodeRows.map((row) => [row.id, row.label, row.evidenceId].map(markdownCell)),
      ...edgeRows.map((row) => [row.relation, `${row.from} — ${row.label} — ${row.to}`, row.evidenceId].map(markdownCell)),
    ],
  });
}
