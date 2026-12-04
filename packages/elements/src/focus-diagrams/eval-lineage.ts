import type { SceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import type { EvidenceCitation, EvidenceSource } from "@sentropic/focus";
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

const documentedLabels = Object.freeze({
  "used-by": ["uses", "used by"],
  "used-for-measurement": ["uses", "used for measurement"],
  produces: ["produces", "produces"],
  "reused-by": ["reuses", "reused by"],
  "rewritten-as": ["revises", "rewritten as"],
  "relabelled-as": ["revises", "relabelled as"],
  "compared-with": ["compared-with", "compared with"],
} as const);
const documentedStatuses = ["documented", "archived", "observed", "planned"] as const;

export type LineageRelationshipLabel = keyof typeof documentedLabels;
export type LineageRelationshipStatus = typeof documentedStatuses[number];
export type LineageSourceLocator = Pick<EvidenceCitation, "sourceId"> & {
  readonly locator: Extract<EvidenceCitation["locator"], { kind: "lines" }>;
};

export interface LineageDocumentation {
  readonly revision: string;
  readonly relationshipLabel: LineageRelationshipLabel;
  readonly status: LineageRelationshipStatus;
  readonly sourceLocator: LineageSourceLocator;
}

export interface DocumentedLineageEdge extends LineageEdge, LineageDocumentation {}

export interface DocumentedEvalLineage extends EvalLineage {
  readonly edges: readonly DocumentedLineageEdge[];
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
  readonly documentation?: LineageDocumentation;
  /** Comparisons and planned relationships appear only in the table. */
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
  return projectEvalLineage(input, documentKey);
}

function sourceLineCount(source: EvidenceSource, path: string): number {
  if (!/^text\/[a-z0-9.+-]+$/.test(source.mediaType)
    && !["application/json", "application/yaml", "application/x-yaml", "application/x-ndjson"].includes(source.mediaType)) {
    throw new Error(`${path} must cite a text source: "${source.id}"`);
  }
  try {
    const bytes = Uint8Array.from(atob(source.data), (character) => character.charCodeAt(0));
    const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    // Match Focus line locators: CRLF is one separator and trailing empty lines count.
    return content.split(/\r\n|\n|\r/).length;
  } catch {
    throw new Error(`${path} cannot decode frozen source "${source.id}" as UTF-8`);
  }
}

/** Project a recipe backed by the frozen sources embedded in its Focus dossier. */
export function buildDocumentedEvalLineage(
  input: DocumentedEvalLineage,
  { documentKey = "eval-lineage", sources }: {
    readonly documentKey?: string;
    readonly sources: readonly EvidenceSource[];
  },
): EvalLineageProjection {
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const lineCounts = new Map<string, number>();
  return projectEvalLineage(input, documentKey, (edge, path) => {
    const { revision, relationshipLabel, status, sourceLocator } = edge;
    requireText(revision, `${path}.revision`);
    if (!Object.hasOwn(documentedLabels, relationshipLabel) || documentedLabels[relationshipLabel][0] !== edge.relation) {
      throw new Error(`${path}.relationshipLabel must match ${edge.relation}`);
    }
    if (!documentedStatuses.includes(status)) throw new Error(`${path}.status is unknown`);
    const sourceId = sourceLocator?.sourceId;
    requireText(sourceId, `${path}.sourceLocator.sourceId`);
    const locator = sourceLocator.locator;
    if (locator?.kind !== "lines" || !Number.isSafeInteger(locator.start) || !Number.isSafeInteger(locator.end)
      || locator.start < 1 || locator.end < locator.start) {
      throw new Error(`${path}.sourceLocator must identify a positive inclusive line range`);
    }
    const { kind, start, end } = locator;
    const source = sourcesById.get(sourceId);
    if (source === undefined) {
      throw new Error(`${path}.sourceLocator: source "${sourceId}" not found in the dossier`);
    }
    let lineCount = lineCounts.get(sourceId);
    if (lineCount === undefined) {
      lineCount = sourceLineCount(source, `${path}.sourceLocator`);
      lineCounts.set(sourceId, lineCount);
    }
    if (end > lineCount) {
      throw new Error(`${path}.sourceLocator ends at line ${end}, beyond source "${sourceId}" (${lineCount} lines)`);
    }
    return { revision, relationshipLabel, status, sourceLocator: { sourceId, locator: { kind, start, end } } };
  });
}

function projectEvalLineage<Edge extends LineageEdge>(
  input: Omit<EvalLineage, "edges"> & { readonly edges: readonly Edge[] },
  documentKey: string,
  readDocumentation?: (edge: Edge, path: string) => LineageDocumentation,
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
    const documentation = readDocumentation?.(edge, path);
    const drawn = edge.relation !== "compared-with" && documentation?.status !== "planned";
    let { from, to } = edge;
    if (edge.relation === "compared-with") {
      if (from === to) throw new Error(`${path} compares a node with itself`);
      if (compare(from, to) > 0) [from, to] = [to, from];
    } else if (drawn) {
      incoming.get(to)!.add(from);
      outgoing.get(from)!.add(to);
    }
    return { edge: { ...edge, from, to }, documentation, drawn };
  }).sort(({ edge: a }, { edge: b }) => compare(a.from, b.from) || compare(a.to, b.to)
    || compare(a.relation, b.relation) || compare(a.evidenceId, b.evidenceId));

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
  const edgeRows = edges.map(({ edge, documentation, drawn }): LineageEdgeRow => {
    const { from, to, relation, evidenceId } = edge;
    const label = documentation
      ? `${documentedLabels[documentation.relationshipLabel][1]} · ${documentation.status}`
      : relationLabels[relation];
    // A length prefix keeps the key stable and unambiguous with arbitrary IDs.
    const key = [from, to, relation, evidenceId]
      .map((part) => `${part.length}-${localId(part)}`).join("-");
    if (relationshipKeys.has(key)) throw new Error(`Duplicate relationship "${from}" — "${to}" (${evidenceId})`);
    relationshipKeys.add(key);
    const sceneRelationId = drawn ? `relation:r-${key}` as Flow["id"] : null;
    if (sceneRelationId !== null) {
      relations[sceneRelationId] = {
        id: sceneRelationId, profile, type: "flow",
        endpoints: [{ role: "source", target: entityId(from) }, { role: "target", target: entityId(to) }],
        attributes: { label: text(label), kind: enumeration("batch") },
      };
    }
    return {
      ...(documentation ? { from, to, relation, evidenceId, documentation } : edge),
      fromLabel: nodes.get(from)!.label, toLabel: nodes.get(to)!.label, label, sceneRelationId,
    };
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

function formatSourceLocator({ sourceId, locator: { start, end } }: LineageSourceLocator): string {
  return `${sourceId}#L${start}${end !== start ? `-L${end}` : ""}`;
}

/** Complete relationships table for a Focus dossier or report annex. */
export function evalLineageRelationTable({ edgeRows }: EvalLineageProjection) {
  const documented = edgeRows.some(({ documentation }) => documentation);
  return {
    kind: "table" as const,
    columns: ["Source", "Relationship", "Destination", "Evidence",
      ...(documented ? ["Revision", "Type", "Status", "Source locator"] : [])],
    rows: edgeRows.map(({ from, fromLabel, label, to, toLabel, evidenceId, documentation }) => [
      `${fromLabel} (${from})`, label, `${toLabel} (${to})`, evidenceId,
      ...(documented ? [
        documentation?.revision ?? "", documentation?.relationshipLabel ?? "", documentation?.status ?? "",
        documentation ? formatSourceLocator(documentation.sourceLocator) : "",
      ] : []),
    ]),
  };
}

/** Bounded text preview. Keep the complete tables in the provenance annex. */
export function formatEvalLineageMarkdown({ nodeRows, edgeRows }: EvalLineageProjection): string {
  return renderBoundedMarkdownTable({
    summary: "Evaluation lineage. See the full provenance annex for every node, relationship and source.",
    headers: ["Record", "Name or relationship", "Evidence"],
    rows: [
      ...nodeRows.map((row) => [row.id, row.label, row.evidenceId].map(markdownCell)),
      ...edgeRows.map(({ relation, from, to, label, evidenceId, documentation }) => [
        relation, `${from} — ${label} — ${to}`,
        documentation ? `${evidenceId} · ${documentation.revision} · ${formatSourceLocator(documentation.sourceLocator)}` : evidenceId,
      ].map(markdownCell)),
    ],
  });
}
