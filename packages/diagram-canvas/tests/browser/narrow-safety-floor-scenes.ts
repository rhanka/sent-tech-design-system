/**
 * Shared scenes for the PR #441 L6a safety-floor browser witness.
 * Both Svelte and Vue hosts mount byte-identical documents, presentations and hints.
 */
import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type DsLayoutHintsV2,
} from "@sentropic/diagram-core";
import rawWebsite from "../layout/fixtures/hf-narrow-sentropic-tools.json";
import rawFederation from "../layout/fixtures/pr441-cluster-mesh-federation.fr.json";
import rawDsArchimate from "../layout/fixtures/pr441-ds-archimate.fr.json";
import rawH2aWorkflow from "../layout/fixtures/pr441-h2a-workflow.fr.json";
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
  /*
   * L6d: the DS fixture this witness has always called `cluster-mesh` is the
   * docs app's governance flow (16 rows), not the website's `cluster-mesh`
   * scene. The name now says what it is; the scene, its presentation and its
   * `legend: "none"` are untouched.
   */
  "governance-flow": () => ({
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

/**
 * PR #441 L6d: the website's own assembly, reproduced from the forge's
 * `src/lib/diagrams.ts` (`assembleScene`) so the `site:` rows paint what the
 * website paints: the V2 presentation pin, one entry per entity keyed by
 * occurrence ref (containers included, so zones fold), the form falling back to
 * the entity type, the title falling back to the entity name, the presentation
 * extension's own keys read both ways, and the scene's lowered
 * `sentropic:ds-layout-hints`. `process@1` paints its own boxes, so the site
 * hands it an empty presentation; the figure's preset is the dossier one
 * (`fitToWindow`, legend on the right, parity from 0).
 */
function siteScene(raw: unknown, title: string): Record<string, unknown> {
  const source = raw as unknown as Raw & { profileRefs?: string[] };
  const extension = (namespace: string): Record<string, any> => {
    const found = source.extensions.find((candidate) => candidate.namespace === namespace);
    return found === undefined ? {} : (JSON.parse(found.source) as Record<string, any>);
  };
  const presented = extension("sentropic:diagram-presentation");
  const occurrenceKey = (id: string): string => occurrenceRef(`e.${id.slice(id.indexOf(":") + 1)}` as never);
  const formOf = (entity: Raw["entities"][string]): string => {
    if (entity.type === "container" || entity.type === "grouping") return "container";
    if (entity.type === "legend") return "legend";
    if (entity.type === "legend-key") return "legend-key";
    return "card";
  };
  const titleOf = (entity: Raw["entities"][string]): string =>
    typeof entity.attributes["name"]?.value === "string" ? String(entity.attributes["name"]?.value) : entity.id;
  const paintsOwnBoxes = (source.profileRefs ?? []).includes("process@1");
  const entities: Record<string, unknown> = paintsOwnBoxes
    ? {}
    : Object.fromEntries(
        Object.values(source.entities).map((entity) => {
          const override = presented["entities"]?.[occurrenceKey(entity.id)] ?? presented["entities"]?.[entity.id];
          const anatomy = override?.anatomy ?? presented["anatomy"];
          const text = override?.text === undefined ? { title: titleOf(entity) } : { title: override.text.title ?? titleOf(entity), ...override.text };
          return [
            occurrenceKey(entity.id),
            {
              form: override?.form ?? formOf(entity),
              text,
              ...(anatomy === undefined ? {} : { anatomy }),
              ...(override?.icon === undefined ? {} : { icon: override.icon }),
              ...(override?.categoryRef === undefined ? {} : { categoryRef: override.categoryRef }),
            },
          ];
        }),
      );
  return {
    document: source,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities,
      legends: {},
      categoryTokens: [],
    },
    hints: lowerLayoutHintsV2(extension("sentropic:ds-layout-hints") as unknown as DsLayoutHintsV2),
    labels: sceneLabels,
    collapsed: [],
    title,
    fitToWindow: true,
    legend: "right",
    depthParityStart: 0,
    strictIcons: false,
  };
}

const websiteTitle = "Vue d'ensemble de la gouvernance de l'IA, des outils et du design system";

/** The four scenes the website ships, assembled the way it assembles them. */
const SITE_SCENES: Record<string, () => Record<string, unknown>> = {
  "site:cluster-mesh-federation": () => siteScene(rawFederation, "Cluster mesh fédéré"),
  "site:ds-archimate": () => siteScene(rawDsArchimate, "Architecture du design system"),
  "site:h2a-workflow": () => siteScene(rawH2aWorkflow, "Workflow h2a"),
  // The website and the DS ship the same `sentropic-tools.json` bytes (checked
  // L6d); only the assembly differs, so this row reuses the fixture.
  "site:sentropic-tools": () => siteScene(rawWebsite, websiteTitle),
};

export const sceneName = new URLSearchParams(location.search).get("scene") ?? "sentropic-tools";

export function buildSafetyFloorScene(): Record<string, unknown> {
  const site = SITE_SCENES[sceneName];
  if (site !== undefined) return site();
  return (SCENES[sceneName] ?? websiteProps)();
}

/**
 * PR #441 L6c (design §2): the words each node must paint, as authored — the
 * reference the witness compares every rendered line against. A card title or a
 * zone header that breaks inside one of these words is a defect the 10 px floor
 * cannot see; the witness needs the source to tell a whole word from a fragment.
 */
export function safetyFloorSourceTitles(scene: Record<string, unknown>): Record<string, string> {
  const presentation = scene["presentation"] as { entities?: Record<string, { text?: { title?: string } }> } | undefined;
  const titles: Record<string, string> = {};
  for (const [occurrence, entry] of Object.entries(presentation?.entities ?? {})) {
    const title = entry.text?.title;
    if (typeof title === "string" && title.trim() !== "") titles[occurrence] = title;
  }
  return titles;
}
