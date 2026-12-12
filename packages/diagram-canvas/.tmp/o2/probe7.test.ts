import { it } from "vitest";
import { appendFileSync } from "node:fs";
import {
  CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_CONTRACT_PIN, m3ProfileRegistry, shippedExecutorBindings,
  documentRef, entityRef, occurrenceRef, relationRef, type DiagramForm, type Entity, type PresentationText,
  type Relation, type SemanticDocument,
} from "@sentropic/diagram-core";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramCardModel.js";
import { layoutScene } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/renderSceneSvg.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const governanceCards = [
  { id: "h2a", kicker: "H2A", title: "h2a · Organisation IA responsable", purpose: "Workspace · humains et agents · Track · Focus" },
  { id: "surfaces", kicker: "SENTROPIC & TIERS", title: "Surfaces d'accès", purpose: "Fournisseurs IA · Cowork · CLI · applications tierces" },
  { id: "cluster-mesh", kicker: "SENTROPIC", title: "Sentropic · Plateforme agentique", purpose: "API · workflows · catalogues · sécurité et observabilité · stockage · intégration" },
  { id: "engram", kicker: "ENGRAM", title: "Engram · Connaissances qualifiées", purpose: "Enrichi par l'IA, validé par l'humain · ontologies · mémoire" },
  { id: "design-system", kicker: "DESIGN SYSTEM", title: "Design System · Vues collaboratives", purpose: "Annotations · diagrammes · dossiers de décision · composants UI prêts pour l'IA" },
];
const governanceEdges = [
  { id: "summary-h2a-surfaces", source: "h2a", target: "surfaces", label: "Harnais et collaboration" },
  { id: "summary-surfaces-cluster-mesh", source: "surfaces", target: "cluster-mesh", label: "Sessions et outils" },
  { id: "summary-h2a-cluster-mesh", source: "h2a", target: "cluster-mesh", label: "Outils h2a" },
  { id: "summary-cluster-mesh-h2a", source: "cluster-mesh", target: "h2a", label: "Messages a2a" },
  { id: "summary-cluster-mesh-surfaces", source: "cluster-mesh", target: "surfaces", label: "Déploiement des applications" },
  { id: "summary-engram-cluster-mesh", source: "engram", target: "cluster-mesh", label: "Mémoire et savoir" },
  { id: "summary-cluster-mesh-engram", source: "cluster-mesh", target: "engram", label: "Journaux et métriques" },
  { id: "summary-engram-design-system", source: "engram", target: "design-system", label: "Diagram Graphs" },
  { id: "summary-design-system-cluster-mesh", source: "design-system", target: "cluster-mesh", label: "Canvas UI" },
  { id: "summary-h2a-design-system", source: "h2a", target: "design-system", label: "Schéma et skill Focus" },
];
function governanceInput(folded: boolean) {
  const entities: Record<string, Entity> = {};
  const relations: Record<string, Relation> = {};
  const forms: Record<string, { anatomy: "v2"; form: DiagramForm; text: PresentationText }> = {};
  for (const card of governanceCards) {
    const ref = entityRef(card.id);
    entities[ref] = { id: ref, profile: "generic@2", type: "container",
      attributes: { name: { kind: "text", value: card.title } } };
    forms[occurrenceRef(`e.${card.id}`)] = { anatomy: "v2", form: "container", text: { kicker: card.kicker, title: card.title, subtitle: card.purpose } };
  }
  for (const edge of governanceEdges) {
    const id = relationRef(edge.id);
    relations[id] = { id, profile: "generic@2", type: "link",
      endpoints: [{ role: "source", target: entityRef(edge.source) }, { role: "target", target: entityRef(edge.target) }],
      attributes: { label: { kind: "text", value: edge.label } } };
  }
  const document: SemanticDocument = { documentId: documentRef("governance"), revision: 1,
    schemaVersion: CURRENT_SCHEMA_VERSION, profileRefs: ["generic@2"], typeDefinitions: {},
    entities, relations, ports: {}, resources: {}, extensions: [] };
  return { document, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
    collapsed: folded ? governanceCards.map(card => occurrenceRef(`e.${card.id}`)) : [],
    presentation: { contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN, categoryTokens: [], legends: {}, entities: forms },
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)) };
}
it("probe7", () => {
  for (const w of [390, 392]) {
    (globalThis as any).__o2s = [];
    const input = { ...governanceInput(true), targetWidth: w };
    const result: any = layoutScene(input as never);
    log(`w=${w} laidWarnings=${JSON.stringify((result.warnings ?? []).map((x: any) => x.code))} labelBoxes=${Object.keys(result.labelBoxes ?? {}).length} fit=${result.fit?.width}x${result.fit?.height} structural=${JSON.stringify((globalThis as any).__o2s)}`);
    const rendered: any = renderSceneSvg(input as never);
    log(`w=${w} sceneLabels=${rendered.scene.labels.map((l: any) => String(l.occurrence)).sort().join(",")} edges=${rendered.scene.edges.length} renderResultLabelBoxes=${Object.keys(rendered.result.labelBoxes ?? {}).sort().join(",")} renderWarnings=${JSON.stringify((rendered.result.warnings ?? []).map((x: any) => x.code))} structuralAfter=${JSON.stringify((globalThis as any).__o2s)}`);
    const ro: any = rendered.result.view.relationOccurrences;
    log(`w=${w} relOccKeys=${Object.keys(ro).sort().join(",")} engramOcc=${JSON.stringify(ro["occurrence:r.summary-cluster-mesh-engram"] ?? ro["relation:r.summary-cluster-mesh-engram"] ?? null)}`);
    log(`w=${w} sceneEdges=${rendered.scene.edges.map((e: any) => String(e.occurrence)).sort().join(",")}`);
    log(`w=${w} engramBox=${JSON.stringify(rendered.result.labelBoxes?.["occurrence:r.summary-cluster-mesh-engram"])}`);
  }
});
