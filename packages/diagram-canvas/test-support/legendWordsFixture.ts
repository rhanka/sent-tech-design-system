import { m3ProfileRegistry, shippedExecutorBindings, type SemanticDocument } from "@sentropic/diagram-core";
import type { ScenePresentation } from "@sentropic/diagram-canvas/diagramSceneModel";
import { flowMeasure } from "./flowFixture.js";
import { r7AuthoredLegendFixture } from "./r7AuthoredLegendFixture.js";

export const legendWordLocales = ["en", "fr"] as const;

export function legendWordsCases(locale: (typeof legendWordLocales)[number]) {
  const source = r7AuthoredLegendFixture();
  const proposedLink = locale === "fr" ? "Lien proposé" : "Proposed link";
  const proposedElement = locale === "fr" ? "Élément proposé" : "Proposed element";
  const audit = locale === "fr" ? "Vérification" : "Audit";
  const authoredRow = locale === "fr" ? "Pointillés de vérification" : "Dotted audit";
  const isLegendEntity = (id: string) => id.startsWith("entity:legend") || id.startsWith("entity:key-");

  function input({ proposed = false, labels, authored = false, override = false }: {
    proposed?: boolean;
    labels: readonly (string | undefined)[];
    authored?: boolean;
    override?: boolean;
  }) {
    const document: SemanticDocument = {
      ...source.document,
      entities: Object.fromEntries(Object.entries(source.document.entities).filter(([id]) => authored || !isLegendEntity(id))),
      relations: Object.fromEntries(Object.entries(source.document.relations)
        .filter(([, relation]) => authored || relation.endpoints.every((end) => !isLegendEntity(end.target)))
        .map(([id, relation]) => {
          const index = ["relation:r-solid", "relation:r-dashed", "relation:r-emph", "relation:r-forward"].indexOf(id);
          if (index < 0) return [id, relation];
          const label = labels[index];
          return [id, { ...relation, attributes: label === undefined ? {} : { label: { kind: "text", value: label } } }];
        })),
    };
    const presentation: ScenePresentation = {
      ...source.presentation,
      entities: Object.fromEntries(Object.entries(source.presentation.entities)
        .filter(([, entry]) => authored || entry.form !== "legend" && entry.form !== "legend-key")
        .map(([id, { categoryRef, ...entry }]) => [id, {
          ...entry,
          ...(authored && categoryRef !== undefined ? { categoryRef } : {}),
          ...(proposed && id === "occurrence:e.gamma" ? { status: "proposed" as const } : {}),
        }])),
      relations: Object.fromEntries(Object.keys(source.presentation.relations ?? {}).map((id) => [
        id, { strokeStyle: proposed && id === "relation:r-dashed" ? "dashed" : "dotted" },
      ])),
      legends: authored ? source.presentation.legends : {},
      categoryTokens: authored ? source.presentation.categoryTokens : [],
    };
    return {
      document, presentation, locale, legend: "right" as const, collapsed: [],
      registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureLines: flowMeasure,
      ...(override ? { legendLabels: { "dotted:arrow:default": authoredRow } } : {}),
    };
  }

  return [
    { name: "meaning and unanimous labels", props: input({ proposed: true, labels: [audit, "Draft", audit, audit] }),
      rows: [proposedLink, audit, proposedElement], authored: false },
    { name: "conflicting labels", props: input({ labels: [audit, "Other", audit, audit] }),
      rows: [], authored: false },
    { name: "missing labels", props: input({ labels: [audit, undefined, audit, audit] }),
      rows: [], authored: false },
    { name: "one meaningful row", props: input({ labels: [audit, audit, audit, audit] }),
      rows: [audit], authored: false },
    { name: "style words in connector labels", props: input({ labels: [authoredRow, authoredRow, authoredRow, authoredRow] }),
      rows: [], authored: false },
    { name: "authored legend row", props: input({ authored: true, override: true, labels: [audit, audit, audit, audit] }),
      rows: [authoredRow], authored: true },
  ];
}
