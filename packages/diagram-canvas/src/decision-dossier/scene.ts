/** Scene-host inputs of a diagram visual, shared by the framework wrappers. */

import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, lowerLayoutHintsV2, type DsLayoutHintsV2 } from "@sentropic/diagram-core";

import { ARCHIMATE_SCENE_METRICS, isArchimateDocument } from "../layout/archimateGeometry.js";
import {
  DEFAULT_SCENE_TARGET_WIDTH,
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneDocument,
  type SceneLayoutInput,
  type SceneOccurrenceRef,
  type ScenePresentation,
  type SceneView,
} from "../presentation/diagramSceneModel.js";
import type { DossierDiagramVisual } from "./types.js";

/** Profiles that paint their own boxes from the scene alone. */
const NOTATION_PROFILES = new Set(["dataflow@1", "erd@1", "process@1", "sequence@1", "state@1"]);
/** Column widths of the flow layouts, as in the Focus dossier mount. */
const FLOW_WIDTHS: Readonly<Record<string, number>> = { "dataflow@1": 640, "process@1": 992, "state@1": 640 };

export interface DossierSceneInput extends Pick<SceneLayoutInput, "registry" | "bindings" | "hints" | "metrics" | "legend" | "legendLabels" | "palette" | "depthParityStart"> {
  readonly document: SceneDocument;
  readonly view?: SceneView;
  readonly presentation: ScenePresentation;
  readonly targetWidth: number;
  /** Zones the reader can fold, for the fold-all command. Empty with an authored view. */
  readonly containers: readonly SceneOccurrenceRef[];
  readonly collapsed: readonly SceneOccurrenceRef[];
  /** Set when the dossier opens this drawing with folded zones. ArchiMate keeps its own paint. */
  readonly equalCards: "drawing" | "visible";
}

type EntityPresentation = ScenePresentation["entities"][string];
type PresentationExtension = Partial<ScenePresentation> & Pick<SceneLayoutInput, "legend" | "legendLabels" | "palette" | "depthParityStart"> & {
  readonly anatomy?: EntityPresentation["anatomy"];
  readonly align?: EntityPresentation["align"];
};

/** A validated presentation or layout-hints extension stored in the scene. */
function extensionOf<T>(scene: SceneDocument, namespace: string): T | undefined {
  const source = scene.extensions?.find((entry) => entry.namespace === namespace && entry.schemaVersion === "2"
    && entry.scope.kind === "document" && entry.validation === "validated")?.source;
  return source === undefined ? undefined : (JSON.parse(source) as T);
}

const localId = (ref: string): string => ref.slice(ref.indexOf(":") + 1);
const occurrenceOf = (entity: string): SceneOccurrenceRef => `occurrence:e.${localId(entity)}` as SceneOccurrenceRef;

function presentationOf(scene: SceneDocument, extension: PresentationExtension | undefined): ScenePresentation {
  const parents = new Set<string>();
  for (const relation of Object.values(scene.relations)) {
    const parent = relation.type === "groupingContainment" ? relation.endpoints.find(({ role }) => role === "parent")?.target : undefined;
    if (parent !== undefined) parents.add(parent);
  }
  const entities = Object.fromEntries(Object.values(scene.entities).map((entity) => {
    const occurrence = occurrenceOf(entity.id);
    const { status, ...authored } = (extension?.entities?.[occurrence] ?? extension?.entities?.[entity.id] ?? {}) as
      Partial<EntityPresentation> & { readonly status?: string };
    const name = entity.attributes["name"];
    const container = entity.type === "container" || entity.type === "grouping" || parents.has(entity.id);
    const form = authored.form ?? (container ? "container" : entity.type === "legend" || entity.type === "legend-key" ? entity.type : "card");
    const anatomy = authored.anatomy ?? (extension === undefined ? undefined : extension.anatomy ?? "v2");
    const align = authored.align ?? extension?.align;
    return [occurrence, {
      ...authored,
      form,
      text: {
        title: name?.kind === "text" ? name.value : entity.id,
        ...(entity.profile === "archimate@2" ? { kicker: entity.type.replace(/-/g, " ") } : {}),
        ...authored.text,
      },
      ...(anatomy === undefined ? {} : { anatomy }),
      ...(anatomy === "v2" && align !== undefined ? { align } : {}),
      ...(status === "proposed" ? { proposed: true } : {}),
      ...(form === "card" || form === "container" ? { titlePriority: true } : {}),
    }];
  }));
  return {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
    entities,
    legends: Object.fromEntries(Object.entries(extension?.legends ?? {}).map(([key, legend]) =>
      [key.startsWith("entity:") ? occurrenceOf(key) : key, legend])),
    categoryTokens: extension?.categoryTokens ?? [],
    ...(extension?.relations === undefined ? {} : { relations: extension.relations }),
  } as ScenePresentation;
}

/**
 * Default inputs use the wide scene. A host that builds a separate phone plan
 * can apply the portrait layout options before passing them to the renderer.
 */
export function dossierSceneInput(visual: DossierDiagramVisual): DossierSceneInput {
  const scene = visual.scene as unknown as SceneDocument;
  const profile = scene.profileRefs.length === 1 ? (scene.profileRefs[0] as string) : "";
  const notation = NOTATION_PROFILES.has(profile);
  const extension = notation ? undefined : extensionOf<PresentationExtension>(scene, "sentropic:diagram-presentation");
  const hintsExtension = notation ? undefined : extensionOf<DsLayoutHintsV2>(scene, "sentropic:ds-layout-hints");
  const presentation = (visual.presentation as unknown as ScenePresentation | undefined) ?? (notation
    ? { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] } as unknown as ScenePresentation
    : presentationOf(scene, extension));
  const hints = (visual.hints as SceneLayoutInput["hints"]) ?? (hintsExtension === undefined ? undefined : lowerLayoutHintsV2(hintsExtension));
  return {
    document: scene,
    registry: shippedSceneRegistry,
    bindings: shippedSceneBindings,
    presentation,
    targetWidth: FLOW_WIDTHS[profile] ?? DEFAULT_SCENE_TARGET_WIDTH,
    containers: visual.view !== undefined ? [] : Object.entries(presentation.entities)
      .filter(([, entity]) => entity.form === "container").map(([occurrence]) => occurrence as SceneOccurrenceRef),
    collapsed: (visual.collapsed ?? []) as readonly SceneOccurrenceRef[],
    // A retained view has no fold control: only the cards it shows share a box.
    equalCards: visual.view === undefined ? "drawing" : "visible",
    legend: extension?.legend ?? "none",
    ...(visual.view === undefined ? {} : { view: visual.view as unknown as SceneView }),
    ...(hints === undefined ? {} : { hints }),
    ...(isArchimateDocument(scene) ? { metrics: { ...ARCHIMATE_SCENE_METRICS } } : {}),
    ...(extension?.legendLabels === undefined ? {} : { legendLabels: extension.legendLabels }),
    ...(extension?.palette === undefined ? {} : { palette: extension.palette }),
    ...(extension?.depthParityStart === undefined ? {} : { depthParityStart: extension.depthParityStart }),
  };
}
