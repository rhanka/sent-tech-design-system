import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { renderDataFlowTable, shippedSceneBindings, shippedSceneRegistry, validateSceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import {
  buildDocumentedEvalLineage, buildEvalLineage, evalLineageRelationTable, formatEvalLineageMarkdown,
  type DocumentedEvalLineage, type DocumentedLineageEdge, type EvalLineage,
} from "../src/focus-diagrams/eval-lineage.js";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";

const input = {
  label: "Provenance synthétique",
  nodes: [
    { id: "result", kind: "result", label: "Score", evidenceId: "score" },
    { id: "replay", kind: "run", label: "Vérification", evidenceId: "run-b", runRef: "run-b" },
    { id: "cache", kind: "cached-output", label: "Cache", evidenceId: "artifact" },
    { id: "extract", kind: "run", label: "Extraction", evidenceId: "run-a" },
    { id: "verify", kind: "run", label: "Vérification", evidenceId: "run-c", runRef: "run-c" },
    { id: "prompt", kind: "prompt", label: "Consigne", evidenceId: "prompt-ref", promptSha256: "a1".repeat(32) },
    { id: "baseline", kind: "result", label: "Score", evidenceId: "prior-score", sourceRevision: "r1", missingReason: "Ascendance inconnue" },
  ],
  edges: [
    { from: "extract", to: "cache", relation: "produces", evidenceId: "artifact" },
    { from: "cache", to: "verify", relation: "reuses", evidenceId: "run-c" },
    { from: "cache", to: "replay", relation: "reuses", evidenceId: "run-b" },
    { from: "prompt", to: "verify", relation: "uses", evidenceId: "run-c" },
    { from: "verify", to: "result", relation: "produces", evidenceId: "score" },
    { from: "result", to: "baseline", relation: "compared-with", evidenceId: "comparison" },
  ],
} as const satisfies EvalLineage;

describe("evaluation provenance", () => {
  it("keeps every named node, keyed relationship, and independent comparison", () => {
    const projection = buildEvalLineage(input);
    expect(validateSceneDocument(projection.scene, { registry: shippedSceneRegistry, bindings: shippedSceneBindings })).toEqual([]);
    expect(projection.nodeRows.map((row) => row.id)).toEqual(["baseline", "extract", "cache", "prompt", "replay", "verify", "result"]);
    expect(Object.keys(projection.scene.entities)).toHaveLength(input.nodes.length);
    expect(projection.nodeRows.find((row) => row.id === "verify")).toMatchObject({
      runRef: "run-c", upstreamIds: ["cache", "prompt"], downstreamIds: ["result"],
    });
    expect(projection.nodeRows.find((row) => row.id === "replay")?.runRef).toBe("run-b");
    expect(projection.nodeRows.find((row) => row.id === "prompt")?.promptSha256).toBe("a1".repeat(32));
    expect(projection.nodeRows[0]).toMatchObject({ upstreamIds: [], missingReason: "Ascendance inconnue", sourceRevision: "r1" });
    expect(projection.edgeRows.find((row) => row.relation === "compared-with")).toMatchObject({
      from: "baseline", to: "result", label: "compared with", sceneRelationId: null,
    });
    expect(projection.edgeRows).toHaveLength(input.edges.length);

    const layout = prepareDossierDiagram("score", input.label, projection.scene).expanded;
    const view = layout.result.view;
    const occurrences = Object.values(view.relationOccurrences);
    expect(occurrences).toHaveLength(input.edges.length - 1);
    for (const edge of projection.edgeRows) {
      if (edge.sceneRelationId === null) continue;
      const occurrence = occurrences.find(({ relation }) => relation === edge.sceneRelationId)!;
      const end = (role: string) => view.entityOccurrences[occurrence.endpoints.find((item) => item.role === role)!.occurrence]!;
      expect(end("source").entity).toBe(projection.nodeRows.find(({ id }) => id === edge.from)?.entityId);
      expect(end("target").entity).toBe(projection.nodeRows.find(({ id }) => id === edge.to)?.entityId);
      expect(end("source").geometry.y + end("source").geometry.height).toBeLessThan(end("target").geometry.y);
      const shaft = layout.svg.match(/<path data-scene-edge="[^"]+"[^>]+>/g)
        ?.find((mark) => mark.includes(`data-scene-edge="${occurrence.id}"`));
      const [, startX, startY] = shaft?.match(/d="M([\d.]+) ([\d.]+)/) ?? [];
      const [, tipX, tipY] = shaft?.match(/data-edge-tip="([\d.]+),([\d.]+)"/) ?? [];
      const source = end("source").geometry;
      const target = end("target").geometry;
      expect(Number(startY)).toBeCloseTo(source.y + source.height, 2);
      expect(Number(startX)).toBeGreaterThan(source.x);
      expect(Number(startX)).toBeLessThan(source.x + source.width);
      expect(Number(tipY)).toBeCloseTo(target.y, 2);
      expect(Number(tipX)).toBeGreaterThan(target.x);
      expect(Number(tipX)).toBeLessThan(target.x + target.width);
      expect(layout.svg).toContain(`data-head-for="${occurrence.id}"`);
    }
    expect(layout.svg).not.toContain("compared with");
    const shuffled = buildEvalLineage({ ...input, nodes: [...input.nodes].reverse(), edges: [...input.edges].reverse() });
    expect(JSON.stringify(shuffled)).toBe(JSON.stringify(projection));
    expect(prepareDossierDiagram("score", input.label, shuffled.scene).expanded.svg).toEqual(layout.svg);
  });

  it("rejects duplicate IDs, unresolved relationships, missing evidence, bad digests and derivation cycles", () => {
    expect(() => buildEvalLineage({ ...input, nodes: [...input.nodes, input.nodes[0]] })).toThrow(/nodes\[7\]\.id/);
    expect(() => buildEvalLineage({ ...input, edges: [{ ...input.edges[0], to: "absent" }] })).toThrow(/edges\[0\]\.to/);
    expect(() => buildEvalLineage({ ...input, edges: [{ ...input.edges[0], evidenceId: "" }] })).toThrow(/edges\[0\]\.evidenceId/);
    expect(() => buildEvalLineage({ ...input, nodes: [{ ...input.nodes[0], promptSha256: "abc" }], edges: [] })).toThrow(/64 hex/);
    expect(() => buildEvalLineage({ ...input, nodes: [{ ...input.nodes[0], status: "production" }], edges: [] })).toThrow(/statusEvidenceId/);
    expect(() => buildEvalLineage({ ...input, edges: [...input.edges, { from: "result", to: "extract", relation: "revises", evidenceId: "revision" }] })).toThrow(/derivation cycle/);
    expect(() => buildEvalLineage({ ...input, edges: [...input.edges, { ...input.edges[5], from: "baseline", to: "result" }] })).toThrow(/Duplicate relationship/);
  });

  it("keeps escaped IDs distinct and caps only the text preview", () => {
    const nodes = Array.from({ length: 80 }, (_, index) => ({
      id: `${index}🙂`, label: "É".repeat(150), kind: "result" as const, evidenceId: `aggregate-${index}`,
    }));
    const projection = buildEvalLineage({ label: "Synthèse", nodes, edges: [] });
    const markdown = formatEvalLineageMarkdown(projection);
    const shown = markdown.match(/^\| \d+🙂/gm)?.length ?? 0;
    expect(Buffer.byteLength(markdown, "utf8")).toBeLessThanOrEqual(4096);
    expect(markdown).toContain(`${nodes.length - shown} rows omitted`);
    expect(markdown).toContain("full provenance annex");
    expect(projection.nodeRows).toHaveLength(nodes.length);
    expect(new Set(projection.nodeRows.map(({ entityId }) => entityId)).size).toBe(nodes.length);
  });
});

const documentedEdge = {
  ...input.edges[3],
  revision: "record-r2",
  relationshipLabel: "used-for-measurement",
  status: "observed",
  sourceLocator: { sourceId: "frozen-manifest", locator: { kind: "lines", start: 2, end: 4 } },
} as const satisfies DocumentedLineageEdge;
const documentedInput = { ...input, edges: [documentedEdge] } satisfies DocumentedEvalLineage;
const sourceBytes = Buffer.from("Header\r\nEvidence starts here\r\nMore evidence\r\nFinal line");
const dossier = {
  sources: [{
    id: "frozen-manifest",
    title: "Frozen manifest",
    origin: { uri: "https://example.invalid/frozen-manifest" },
    mediaType: "text/plain",
    encoding: "base64",
    data: sourceBytes.toString("base64"),
    size: sourceBytes.length,
    sha256: createHash("sha256").update(sourceBytes).digest("hex"),
  }],
} as const;

describe("documented filiation", () => {
  it("rejects an observed relationship whose source is missing from the dossier", () => {
    expect(() => buildDocumentedEvalLineage(documentedInput, { sources: [] }))
      .toThrow(/edges\[0\]\.sourceLocator.*frozen-manifest.*not found/);
  });

  it("rejects an observed relationship whose citation extends beyond the frozen source", () => {
    const edge = {
      ...documentedEdge,
      sourceLocator: { ...documentedEdge.sourceLocator, locator: { kind: "lines", start: 2, end: 5 } },
    } as const;
    expect(() => buildDocumentedEvalLineage({ ...documentedInput, edges: [edge] }, dossier))
      .toThrow(/edges\[0\]\.sourceLocator.*beyond.*4 lines/);
  });

  it("keeps the compatible relationship key and displays the proof and status", () => {
    const legacy = buildEvalLineage({ ...input, edges: [input.edges[3]] });
    const projection = buildDocumentedEvalLineage(documentedInput, dossier);
    const sceneRelationId = projection.edgeRows[0]?.sceneRelationId ?? "";
    expect(sceneRelationId).toBe(legacy.edgeRows[0]?.sceneRelationId);
    expect(legacy.edgeRows[0]?.documentation).toBeUndefined();
    expect(evalLineageRelationTable(legacy).rows[0]).toEqual(["Consigne (prompt)", "used by", "Vérification (verify)", "run-c"]);
    expect(projection.scene.relations[sceneRelationId]?.attributes.label).toEqual({
      kind: "text", value: "used for measurement · observed",
    });
    expect(renderDataFlowTable(projection.scene)).toContain("used for measurement · observed");
    expect(evalLineageRelationTable(projection).rows).toEqual([[
      "Consigne (prompt)", "used for measurement · observed", "Vérification (verify)", "run-c",
      "record-r2", "used-for-measurement", "observed", "frozen-manifest#L2-L4",
    ]]);
  });

  it("preserves planned and symmetric relations as rows without adding ancestry", () => {
    const comparison = { ...documentedEdge, ...input.edges[5], relationshipLabel: "compared-with" } as const;
    const planned = {
      ...documentedEdge, from: "verify", to: "prompt", relation: "revises",
      relationshipLabel: "rewritten-as", status: "planned",
    } as const;
    const projection = buildDocumentedEvalLineage({ ...documentedInput, edges: [planned, comparison, documentedEdge] }, dossier);
    expect(Object.keys(projection.scene.relations)).toHaveLength(1);
    expect(projection.edgeRows.filter(({ sceneRelationId }) => sceneRelationId === null)).toMatchObject([
      { from: "baseline", to: "result", documentation: { relationshipLabel: "compared-with" } },
      { from: "verify", to: "prompt", documentation: { status: "planned" } },
    ]);
    expect(projection.nodeRows.find(({ id }) => id === "prompt")?.upstreamIds).toEqual([]);
    expect(projection.nodeRows.find(({ id }) => id === "verify")?.upstreamIds).toEqual(["prompt"]);
    expect(() => buildDocumentedEvalLineage({ ...documentedInput, edges: [documentedEdge, { ...planned, status: "documented" }] }, dossier))
      .toThrow(/derivation cycle/);
  });

  it.each([
    [{ from: "absent" }, "from"],
    [{ evidenceId: "" }, "evidenceId"],
    [{ revision: " " }, "revision"],
    [{ relationshipLabel: undefined }, "relationshipLabel"],
    [{ relationshipLabel: "relabelled-as" }, "relationshipLabel"],
    [{ status: undefined }, "status"],
    [{ sourceLocator: undefined }, "sourceLocator"],
    [{ sourceLocator: { ...documentedEdge.sourceLocator, locator: { kind: "lines", start: 3, end: 2 } } }, "sourceLocator"],
  ])("rejects invalid relation metadata %j", (override, field) => {
    const edge = { ...documentedEdge, ...override } as DocumentedLineageEdge;
    expect(() => buildDocumentedEvalLineage({ ...documentedInput, edges: [edge] }, dossier)).toThrow(`edges[0].${field}`);
  });
});
