import { createHash } from "node:crypto";
import { buildEvalLineage } from "@sentropic/design-system-elements";

const date = "2026-01-15T00:00:00Z";
export const lineageInput = {
  label: "Provenance du score de vérification",
  nodes: [
    { id: "extract-prompt", kind: "prompt", label: "Consigne d’extraction", evidenceId: "extract-config", promptSha256: "a1".repeat(32) },
    { id: "extract", kind: "run", label: "Extraction A", evidenceId: "extract-log", runRef: "run-01", stage: "Extraction", atUtc: date },
    { id: "cache", kind: "cached-output", label: "Sorties en cache", evidenceId: "cache-manifest" },
    { id: "verify-prompt", kind: "prompt", label: "Consigne de vérification", evidenceId: "verify-config", promptSha256: "b2".repeat(32) },
    { id: "verify", kind: "run", label: "Vérification B", evidenceId: "verify-log", modelRef: "route-b", effort: "standard", runRef: "run-02" },
    { id: "reference", kind: "reference", label: "Référence v2", evidenceId: "reference-manifest" },
    { id: "result", kind: "result", label: "Score vérifié", evidenceId: "scores", protocolRef: "protocol-v2", sliceRef: "synthetic-pilot", split: "pilot", scorePolicy: "exact-match", status: "candidate" },
    { id: "replay", kind: "run", label: "Relecture des sorties", evidenceId: "replay-log", runRef: "run-03" },
    { id: "replay-result", kind: "result", label: "Score de relecture", evidenceId: "replay-scores" },
    { id: "baseline", kind: "result", label: "Score de référence", evidenceId: "baseline-scores", status: "production", statusEvidenceId: "promotion-log", sourceRevision: "revision-01", missingReason: "Ascendance historique non documentée." },
  ],
  edges: [
    { from: "extract-prompt", to: "extract", relation: "uses", evidenceId: "extract-log" },
    { from: "extract", to: "cache", relation: "produces", evidenceId: "cache-manifest" },
    { from: "cache", to: "verify", relation: "reuses", evidenceId: "verify-log" },
    { from: "verify-prompt", to: "verify", relation: "uses", evidenceId: "verify-log" },
    { from: "reference", to: "verify", relation: "uses", evidenceId: "verify-log" },
    { from: "verify", to: "result", relation: "produces", evidenceId: "scores" },
    { from: "cache", to: "replay", relation: "reuses", evidenceId: "replay-log" },
    { from: "replay", to: "replay-result", relation: "produces", evidenceId: "replay-scores" },
    { from: "baseline", to: "result", relation: "compared-with", evidenceId: "comparison" },
  ],
};

export const projection = buildEvalLineage(lineageInput, { documentKey: "synthetic-score" });

const runs = [
  { label: "Vérification B", counted: 18, eligible: 20, missed: 1, positives: 17 },
  { label: "Relecture", counted: 20, eligible: 20, missed: 0, positives: 18 },
  { label: "Pilote sans sortie", counted: 0, eligible: 0, missed: null, positives: null },
  { label: "Dénominateur absent", counted: 0, eligible: null, missed: null, positives: null },
];

export const barEnvelope = {
  contract: "1.0",
  root: {
    id: "root",
    component: "BarChart",
    label: "Couverture des sorties admissibles, en pourcentage",
    orientation: "horizontal",
    domain: [0, 100],
    dataLabels: true,
    keyboardNav: true,
    data: runs.filter(({ eligible }) => eligible > 0)
      .map(({ label, counted, eligible }) => ({ label, value: 100 * counted / eligible })),
  },
};

const coverageRows = runs.map(({ label, counted, eligible, missed, positives }) => {
  const coverage = eligible === null ? "Dénominateur manquant" : eligible === 0 ? "Aucune sortie admissible"
    : `${100 * counted / eligible} %`;
  const gate = !positives || missed === null ? "Non évalué" : missed === 0 ? "Réussi" : "Échec";
  return [label, String(counted), eligible === null ? "—" : String(eligible), coverage,
    missed === null ? "—" : String(missed), positives === null ? "—" : String(positives), gate];
});

const metadataColumns = [
  ["modelRef", "Alias"], ["effort", "Effort"], ["promptSha256", "Empreinte de la consigne"],
  ["runRef", "Exécution"], ["protocolRef", "Protocole"], ["sliceRef", "Cohorte"], ["stage", "Étape"],
  ["split", "Partition"], ["scorePolicy", "Règle de score"], ["atUtc", "Date"],
  ["status", "Statut"], ["statusEvidenceId", "Preuve de promotion"], ["sourceRevision", "Révision"],
  ["missingReason", "Donnée manquante"],
];

export const tables = [
  {
    id: "nodes", title: "Nœuds et provenance",
    columns: ["Identifiant", "Nœud", "Type", "Preuve", "Métadonnées"],
    rows: projection.nodeRows.map((row) => [
      row.id, row.label, row.kind, row.evidenceId,
      metadataColumns.flatMap(([key, label]) => {
        const value = row[key];
        if (value === undefined) return [];
        return [`${label} · ${key === "promptSha256" ? value.match(/.{4}/g).join(" ") : value}`];
      }).join(" / ") || "—",
    ]),
  },
  {
    id: "relationships", title: "Relations et preuves",
    columns: ["Source", "Relation", "Destination", "Preuve"],
    rows: projection.edgeRows.map(({ from, fromLabel, label, to, toLabel, evidenceId }) =>
      [`${fromLabel} (${from})`, label, `${toLabel} (${to})`, evidenceId]),
  },
  {
    id: "measurements", title: "Couverture et contrôle D4",
    columns: ["Exécution", "Sorties évaluées", "Sorties admissibles", "Couverture", "Positifs manqués", "Positifs de référence", "D4"],
    rows: coverageRows,
  },
];

const sample = {
  ref: "synthetic-score",
  subject: "Traçabilité d’une évaluation",
  title: projection.label,
  hash: "synthetic-score-v1",
  cursor: date,
  interactions: [],
  provenance: { source: "track", readAt: date },
  readability: {
    ownerRequestQuote: "Retrouver les entrées du score de vérification.",
    stakes: "Le dossier documente les conditions de réutilisation des sorties.",
    stakesLevel: "low",
    readingBudgetMinutes: 2,
    glossary: [{ term: "D4", definition: "Contrôle exigeant zéro positif manqué parmi les positifs de référence." }],
  },
  amendmentTrace: [],
};

const diagram = {
  kind: "diagram", id: "lineage", targetRef: sample.ref,
  alt: "Pilote synthétique · une extraction alimente la vérification et la relecture. La référence de production figure dans les relations.",
  syntax: "mermaid",
  source: 'flowchart LR\n  E["Extraction A"] --> O["Sorties en cache"]\n  O --> V["Vérification B"]\n  P["Consigne de vérification"] --> V\n  V --> R["Score vérifié"]',
  scene: projection.scene,
};
const paragraph = {
  kind: "prose", id: "reading", targetRef: sample.ref,
  markdown: "En bref : La vérification réutilise les sorties de l’extraction. Le pilote synthétique couvre la plupart des sorties admissibles. D4 exige zéro positif manqué.",
};
const question = {
  kind: "question", id: "decision", targetRef: sample.ref, state: "open",
  question: "Faut-il archiver la vérification avec la provenance du score ?",
  context: "En bref : La vérification utilise un cache partagé. Les références de provenance permettent de retrouver les entrées du score.",
  readingTimeMinutes: 1,
  recommendedAnswer: "Archiver le score avec les références de l’extraction et de la vérification.",
  recommendedOptionId: "archive",
};
const choices = {
  kind: "optionSet", id: "options", targetRef: sample.ref, questionId: question.id, title: "Choix",
  options: [
    { kind: "option", id: "archive", targetRef: question.id, label: "Archiver avec provenance", consequence: "Les entrées du score demeurent consultables.", annotation: "none" },
    { kind: "option", id: "defer", targetRef: question.id, label: "Reporter", consequence: "Le score reste dans le dossier du pilote.", annotation: "none" },
  ],
};

const evidence = new Map([
  ...lineageInput.nodes.map(({ evidenceId, label }) => [evidenceId, label]),
  ...lineageInput.edges.filter(({ evidenceId }) => evidenceId === "comparison")
    .map(({ evidenceId }) => [evidenceId, "Comparaison avec la référence"]),
  ["promotion-log", "Promotion de la référence de production"],
]);
const sources = [...evidence].map(([id, title]) => {
  const bytes = Buffer.from(JSON.stringify({
    id, synthetic: true, title,
    ...(id === "scores" ? { runs } : {}),
  }));
  return {
    id, title, origin: { uri: `https://example.invalid/evaluation/${id}` }, mediaType: "application/json",
    encoding: "base64", data: bytes.toString("base64"), sha256: createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
  };
});
const citation = {
  id: "scores-citation", sourceId: "scores", label: "Mesures agrégées du pilote",
  locator: { kind: "lines", start: 1, end: 1 },
};
const annexes = tables.map(({ id, title, columns, rows }) => ({
  id: `annex:${id}`, title, summary: title, backRefs: [diagram.id],
  blocks: [
    { kind: "table", columns, rows },
    ...(id === "nodes" ? [{
      kind: "code", language: "text",
      text: projection.nodeRows.flatMap(({ id, promptSha256 }) => promptSha256 === undefined ? [] : [`${id}  ${promptSha256}`]).join("\n"),
    }] : []),
  ],
}));
const common = {
  ...sample, schemaVersion: 2, sources, citations: [citation],
  evidenceGroups: [{ id: "pilot-evidence", summary: "Mesures synthétiques", sourceRefs: ["scores"], citationRefs: [citation.id] }],
  annexes,
};
const citedParagraph = { ...paragraph, citationRefs: [citation.id] };
export const decisionDocument = { ...common, sections: [citedParagraph, diagram, question, choices] };
export const reportDocument = { ...common, kind: "report", sections: [citedParagraph, diagram] };
export const tableReportDocument = {
  ...reportDocument, sections: [citedParagraph],
  annexes: annexes.map((annex) => ({ ...annex, backRefs: [paragraph.id] })),
};
