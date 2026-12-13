/**
 * Shared scenes for the PR #441 L6a safety-floor browser witness.
 * Both Svelte and Vue hosts mount byte-identical documents, presentations and hints.
 */
import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type DsLayoutHintsV2,
} from "@sentropic/diagram-core";
import rawWebsite from "../layout/fixtures/hf-narrow-sentropic-tools.json";
import { archimateDocument, archimatePresentation } from "../../../../apps/docs/src/lib/diagram-scenes/archimateScene";
import { governanceFlowDocument, governancePresentation } from "../../../../apps/docs/src/lib/diagram-scenes/governance";
import { processDocument } from "../../../../apps/docs/src/lib/diagram-scenes/processScene";
import { emptyScenePresentation } from "../../../../apps/docs/src/lib/diagram-scenes/scenePresentation";
import { sceneLabels } from "../../../../apps/docs/src/lib/diagram-scenes/sceneLabels";

type Raw = {
  entities: Record<string, { id: string; type: string; attributes: Record<string, { value?: string }> }>;
  extensions: { namespace: string; source: string }[];
};

function websiteProps(): Record<string, unknown> {
  const raw = rawWebsite as unknown as Raw;
  const presExt = JSON.parse(raw.extensions.find((e) => e.namespace === "sentropic:diagram-presentation")!.source) as {
    entities: Record<string, { anatomy?: string; icon?: string; text?: { kicker?: string; body?: string; footer?: string } }>;
  };
  const hintsV2 = JSON.parse(raw.extensions.find((e) => e.namespace === "sentropic:ds-layout-hints")!.source) as DsLayoutHintsV2;
  const entities: Record<string, unknown> = {};
  for (const entity of Object.values(raw.entities)) {
    const local = entity.id.replace(/^entity:/, "");
    const occ = occurrenceRef(`e.${local}` as never);
    const title = entity.attributes["name"]?.value ?? local;
    entities[occ] =
      entity.type === "container"
        ? { form: "container", anatomy: "v1", text: { title } }
        : {
            form: "card",
            anatomy: presExt.entities[entity.id]?.anatomy ?? "v1",
            icon: presExt.entities[entity.id]?.icon ?? "none",
            text: {
              title,
              kicker: presExt.entities[entity.id]?.text?.kicker ?? "",
              body: presExt.entities[entity.id]?.text?.body ?? "",
              footer: presExt.entities[entity.id]?.text?.footer ?? "",
            },
          };
  }
  return {
    document: rawWebsite,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: { contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN }, entities, legends: {}, categoryTokens: [] },
    hints: lowerLayoutHintsV2(hintsV2),
    strictIcons: false,
    labels: sceneLabels,
    title: "Vue d'ensemble de la gouvernance de l'IA, des outils et du design system",
    collapsed: [],
  };
}

const SCENES: Record<string, () => Record<string, unknown>> = {
  "sentropic-tools": websiteProps,
  "archimate@2": () => ({
    document: archimateDocument,
    presentation: archimatePresentation,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    labels: sceneLabels,
    collapsed: [],
    title: "Traitement d'une demande",
  }),
  "cluster-mesh": () => ({
    document: governanceFlowDocument,
    presentation: governancePresentation,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    labels: sceneLabels,
    collapsed: [],
    legend: "none",
    title: "Gouvernance de l'IA",
  }),
  "process@1": () => ({
    document: processDocument,
    presentation: emptyScenePresentation,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    labels: sceneLabels,
    collapsed: [],
    title: "Traitement d'une demande",
  }),
};

export const sceneName = new URLSearchParams(location.search).get("scene") ?? "sentropic-tools";

export function buildSafetyFloorScene(): Record<string, unknown> {
  return (SCENES[sceneName] ?? websiteProps)();
}
