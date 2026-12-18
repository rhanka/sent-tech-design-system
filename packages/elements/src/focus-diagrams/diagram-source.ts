import type { DiagramNode } from "@sentropic/focus";
import {
  validateAnyLayoutHints,
  validateSceneDocument,
  type CategoryTokenBinding,
  type DsLayoutHintsV2,
  type LegendPresentation,
  type LayoutOptions,
  type LinkLegendAnchor,
  type RelationPresentation,
  type SceneDocument,
} from "@sentropic/diagram-canvas/focus-bridge";
import { focusSceneBindings, focusSceneRegistry } from "./diagram-layout.js";
import ecosystem from "./ecosystem.json" with { type: "json" };

export class DossierDiagramError extends Error {
  constructor(
    readonly sectionId: string,
    readonly code: "diagram-source-unsupported" | "diagram-layout-refused" | "diagram-views-invalid",
    message: string,
    readonly diagnostics: readonly unknown[] = [],
  ) {
    super(`Diagram "${sectionId}": ${message}`);
    this.name = "DossierDiagramError";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function closed(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).every((key) => keys.includes(key));
}

function isClosedScalarValue(value: unknown): boolean {
  if (!isRecord(value) || typeof value.kind !== "string") return false;
  switch (value.kind) {
    case "text":
    case "date":
    case "enum":
    case "reference":
      return closed(value, ["kind", "value"]) && typeof value.value === "string";
    case "boolean":
      return closed(value, ["kind", "value"]) && typeof value.value === "boolean";
    case "quantity":
      return closed(value, ["kind", "value", "unit"]) && typeof value.value === "number" && typeof value.unit === "string";
    default:
      return false;
  }
}

function isClosedAttributeValue(value: unknown): boolean {
  if (isClosedScalarValue(value)) return true;
  return closed(value, ["kind", "items"]) && value.kind === "collection" &&
    Array.isArray(value.items) && value.items.every(isClosedScalarValue);
}

function isClosedAttributes(value: unknown): boolean {
  return isRecord(value) && Object.values(value).every(isClosedAttributeValue);
}

type Refuse = (message: string) => never;

const ALLOWED_FOCUS_PROFILES = new Set(["generic@1", "process@1", "dataflow@1", "erd@1", "sequence@1", "state@1", "generic@2", "archimate@2"]);
const ARCH_V2_PROFILES = new Set(["generic@2", "archimate@2"]);
export const PROCESS_FLOW_EXTENSION_NAMESPACE = "sentropic:process-flow";
export const PRESENTATION_EXTENSION_NAMESPACE = "sentropic:diagram-presentation";
export const LAYOUT_HINTS_EXTENSION_NAMESPACE = "sentropic:ds-layout-hints";

/**
 * Workflow family guard vocabularies (deterministic, French + English).
 *
 * A `process@1` workflow describes a real sequence of steps performed by
 * actors. A diagram that talks about components (services, applications,
 * APIs, stores, routers, databases, tools, modules...) must instead be an
 * architecture scene (`generic@2` + `diagram-presentation@2` with r7 component
 * cards and named call arrows).
 *
 * Matching is case- and accent-insensitive and whole-word only: the text is
 * NFD-decomposed, diacritics stripped, lowercased, then split on
 * non-alphanumerics. The multi-word term "base de donnees" is matched as a
 * phrase because "base" alone is too generic.
 */
export const WORKFLOW_COMPONENT_TERMS: readonly string[] = [
  "service",
  "services",
  "microservice",
  "microservices",
  "api",
  "apis",
  "application",
  "applications",
  "base de donnees",
  "bases de donnees",
  "database",
  "databases",
  "stockage",
  "storage",
  "store",
  "stores",
  "outil",
  "outils",
  "tool",
  "tools",
  "routeur",
  "routeurs",
  "router",
  "routers",
  "module",
  "modules",
  "composant",
  "composants",
  "component",
  "components",
  "serveur",
  "serveurs",
  "server",
  "servers",
  "cache",
  "caches",
  "file",
  "files",
  "queue",
  "queues",
  "journal",
  "journals",
  "registre",
  "registres",
];

export const WORKFLOW_CALL_VERBS: readonly string[] = [
  "appelle",
  "appeler",
  "call",
  "calls",
  "lit",
  "lire",
  "read",
  "reads",
  "ecrit",
  "ecrire",
  "write",
  "writes",
  "renvoie",
  "renvoyer",
  "return",
  "returns",
];

const COMPONENT_TERM_SET = new Set<string>(WORKFLOW_COMPONENT_TERMS);
const CALL_VERB_SET = new Set<string>(WORKFLOW_CALL_VERBS);

function normalizeFamilyText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function familyTokens(value: string): readonly string[] {
  const normalized = normalizeFamilyText(value);
  return normalized === "" ? [] : normalized.split(" ");
}

function matchesComponentTerm(text: string): boolean {
  const tokens = familyTokens(text);
  if (tokens.some((token) => COMPONENT_TERM_SET.has(token))) return true;
  // Phrases (e.g. "base de donnees") never match a single token.
  const joined = ` ${tokens.join(" ")} `;
  return WORKFLOW_COMPONENT_TERMS.some(
    (term) => term.includes(" ") && joined.includes(` ${normalizeFamilyText(term)} `),
  );
}

function matchesCallVerb(text: string): boolean {
  return familyTokens(text).some((token) => CALL_VERB_SET.has(token));
}

function textAttribute(record: unknown): string {
  if (!isRecord(record)) return "";
  const name = record["name"];
  const label = record["label"];
  for (const candidate of [name, label]) {
    if (isRecord(candidate) && candidate["kind"] === "text" && typeof candidate["value"] === "string") {
      if (candidate["value"] !== "") return candidate["value"];
    }
  }
  return "";
}

/**
 * Refuse a `process@1` scene whose content denotes components.
 *
 * Explicit threshold: refusal when a strict majority of the node labels
 * (`matched * 2 > total`) match the component vocabulary, or when any
 * relation label is a call verb. A single component-flavoured word inside a
 * genuine step sequence stays accepted. Untyped Mermaid flowcharts lower to
 * `process@1`, and a flowchart that declares subgraphs lowers to `generic@1`
 * while staying a workflow: both entry points share this guard, which counts
 * the nodes only — a subgraph frame may carry a component flavour.
 */
function checkWorkflowFamilyGuard(scene: Record<string, unknown>, refuse: Refuse): void {
  const allEntities = isRecord(scene["entities"]) ? Object.values(scene["entities"]) : [];
  const entities = allEntities.filter((entity) => !isRecord(entity) || entity["type"] !== "container");
  const relations = isRecord(scene["relations"]) ? Object.values(scene["relations"]) : [];
  if (entities.length === 0) return;

  let matched = 0;
  for (const entity of entities) {
    if (!isRecord(entity)) continue;
    const labelText = textAttribute(entity["attributes"]);
    const kindText = typeof entity["type"] === "string" ? entity["type"] : "";
    if (matchesComponentTerm(labelText) || matchesComponentTerm(kindText)) {
      matched += 1;
    }
  }
  const majority = matched * 2 > entities.length;
  // A call verb states a call only on a link between two nodes: the subgraph
  // frames lower to `contains`, which is not one.
  const hasCallVerb = relations.some(
    (relation) => isRecord(relation) && relation["type"] !== "contains"
      && matchesCallVerb(textAttribute(relation["attributes"])),
  );
  if (!majority && !hasCallVerb) return;

  const reason = majority
    ? `${matched}/${entities.length} nodes look like components`
    : "a relation label is a call verb";
  refuse(
    `Workflow (process@1) describes components (${reason}); ` +
      "use an architecture scene (generic@2 + diagram-presentation@2) with component cards and named call arrows",
  );
}

const ICON_KEY_PATTERN = /^[a-z][a-z0-9-]*$/;
const LEGEND_ANCHORS = new Set<LinkLegendAnchor>(["right", "bottom", "free-cell", "auto", "none"]);
const STROKE_STYLES = new Set(["solid", "dashed", "dotted"]);
const ARROWHEAD_KINDS = new Set(["arrow", "none"]);
const LINK_EMPHASIS_KINDS = new Set(["default", "emphasis"]);
/** Existing vs proposed entity status (owner 05/12: a dossier must say what exists and what is proposed). */
const ENTITY_STATUSES = new Set<"existing" | "proposed">(["existing", "proposed"]);

/**
 * The authored `status` word, projected onto the renderer-neutral `proposed`
 * card flag: `proposed` dashes the box, `existing` (or absent) stays solid.
 */
export function readEntityProposed(status: unknown): true | undefined {
  return status === "proposed" ? true : undefined;
}

/**
 * An authored relation `strokeStyle` text attribute (`"dashed"`, `"dotted"`)
 * travels to the renderer as the neutral relation style, so a lowered Mermaid
 * proposed link stays dashed instead of silently dropping its stroke.
 */
export function readRelationStrokeStyle(attributes: SceneDocument["relations"][string]["attributes"]): RelationPresentation["strokeStyle"] | undefined {
  const attr = attributes["strokeStyle"];
  if (attr?.kind !== "text") return undefined;
  return STROKE_STYLES.has(attr.value) ? (attr.value as RelationPresentation["strokeStyle"]) : undefined;
}

export interface FocusPresentationExtension {
  readonly keepStageColumns?: boolean;
  readonly archimateCardAspect?: "4:3";
  readonly anatomy?: "v1" | "v2";
  readonly align?: "left" | "center";
  readonly entities?: Readonly<Record<string, {
    readonly bandLayer?: "application" | "motivation" | "strategy" | "business";
    readonly columnCount?: number;
    readonly layerLegend?: boolean;
    readonly concept?: string;
    readonly stageShape?: "chevron";
    readonly foldSide?: "left" | "right";
    readonly groupingEdge?: "left" | "right";
    readonly joinNext?: boolean;
    readonly form?: "card" | "container" | "legend" | "legend-key";
    readonly anatomy?: "v1" | "v2";
    readonly align?: "left" | "center";
    readonly icon?: string;
    readonly categoryRef?: string;
    readonly status?: "existing" | "proposed";
    readonly text?: {
      readonly title?: string;
      readonly kicker?: string;
      readonly body?: string;
      readonly detail?: string;
      readonly subtitle?: string;
      readonly footer?: string;
    };
  }>>;
  readonly relations?: NonNullable<NonNullable<LayoutOptions["presentation"]>["relations"]>;
  readonly legends?: Readonly<Record<string, LegendPresentation>>;
  readonly categoryTokens?: readonly CategoryTokenBinding[];
  readonly legend?: LinkLegendAnchor;
  readonly legendTitle?: string;
  readonly legendLabels?: Readonly<Record<string, string>>;
  readonly palette?: Readonly<Record<string, string>>;
  readonly depthParityStart?: 0 | 1;
}

function checkPresentationExtensionPayload(raw: unknown, refuse: Refuse): FocusPresentationExtension {
  if (!closed(raw, ["keepStageColumns", "archimateCardAspect", "anatomy", "align", "entities", "relations", "legends", "categoryTokens", "legend", "legendTitle", "legendLabels", "palette", "depthParityStart"])) {
    refuse("Unsupported diagram-presentation@2 extension payload");
  }
  if (raw.archimateCardAspect !== undefined && raw.archimateCardAspect !== "4:3") refuse("Invalid ArchiMate card aspect");
  if (raw.keepStageColumns !== undefined && typeof raw.keepStageColumns !== "boolean") refuse("Invalid keepStageColumns");
  if (raw.anatomy !== undefined && raw.anatomy !== "v1" && raw.anatomy !== "v2") {
    refuse("Invalid diagram-presentation@2 anatomy");
  }
  if (raw.align !== undefined && raw.align !== "left" && raw.align !== "center") {
    refuse("Invalid diagram-presentation@2 align");
  }
  if (raw.legend !== undefined && (typeof raw.legend !== "string" || !LEGEND_ANCHORS.has(raw.legend as LinkLegendAnchor))) {
    refuse("Invalid diagram-presentation@2 legend anchor");
  }
  if (raw.legendTitle !== undefined && typeof raw.legendTitle !== "string") {
    refuse("Invalid diagram-presentation@2 legendTitle");
  }
  if (raw.depthParityStart !== undefined && raw.depthParityStart !== 0 && raw.depthParityStart !== 1) {
    refuse("Invalid diagram-presentation@2 depthParityStart");
  }
  if (raw.legendLabels !== undefined) {
    if (!isRecord(raw.legendLabels) || !Object.values(raw.legendLabels).every((v) => typeof v === "string")) {
      refuse("Invalid diagram-presentation@2 legendLabels");
    }
  }
  if (raw.palette !== undefined) {
    if (
      !isRecord(raw.palette) ||
      !Object.entries(raw.palette).every(([k, v]) => k.length > 0 && typeof v === "string" && v.length > 0)
    ) {
      refuse("Invalid diagram-presentation@2 palette");
    }
  }
  if (raw.entities !== undefined) {
    if (!isRecord(raw.entities)) refuse("Invalid diagram-presentation@2 entities");
    for (const [key, entry] of Object.entries(raw.entities)) {
      if ((!key.startsWith("occurrence:") && !key.startsWith("entity:")) ||
          !closed(entry, ["bandLayer", "columnCount", "concept", "layerLegend", "stageShape", "foldSide", "groupingEdge", "joinNext", "form", "anatomy", "align", "icon", "categoryRef", "status", "text"])) {
        refuse(`Invalid diagram-presentation@2 entity entry: ${key}`);
      }
      if (entry.bandLayer !== undefined && (typeof entry.bandLayer !== "string" || !["motivation", "strategy", "business", "application"].includes(entry.bandLayer))) refuse("Invalid layer band");
      if (entry.layerLegend !== undefined && typeof entry.layerLegend !== "boolean") refuse("Invalid layer legend");
      if (entry.columnCount !== undefined && (typeof entry.columnCount !== "number" || !Number.isInteger(entry.columnCount) || entry.columnCount < 2 || entry.columnCount > 64 || !entry.bandLayer)) refuse("Invalid band columns");
      if (entry.concept !== undefined && (typeof entry.concept !== "string" || !/^[a-zA-Z0-9._-]+$/.test(entry.concept))) refuse("Invalid shared concept");
      if (entry.foldSide !== undefined && entry.foldSide !== "left" && entry.foldSide !== "right") refuse("Invalid fold side");
      if (entry.groupingEdge !== undefined && entry.groupingEdge !== "left" && entry.groupingEdge !== "right") refuse("Invalid grouping edge");
      if (entry.joinNext !== undefined && typeof entry.joinNext !== "boolean") refuse("Invalid grouping join");
      if (entry.stageShape !== undefined && entry.stageShape !== "chevron") refuse("Invalid stage shape");
      if (entry.form !== undefined && !["card", "container", "legend", "legend-key"].includes(String(entry.form))) {
        refuse(`Invalid diagram-presentation@2 form on ${key}`);
      }
      if (entry.anatomy !== undefined && entry.anatomy !== "v1" && entry.anatomy !== "v2") {
        refuse(`Invalid diagram-presentation@2 anatomy on ${key}`);
      }
      if (entry.align !== undefined && entry.align !== "left" && entry.align !== "center") {
        refuse(`Invalid diagram-presentation@2 align on ${key}`);
      }
      if (entry.icon !== undefined && (typeof entry.icon !== "string" || !ICON_KEY_PATTERN.test(entry.icon))) {
        refuse(`Invalid diagram-presentation@2 icon on ${key}`);
      }
      if (entry.categoryRef !== undefined && (typeof entry.categoryRef !== "string" || !entry.categoryRef.startsWith("entity:"))) {
        refuse(`Invalid diagram-presentation@2 categoryRef on ${key}`);
      }
      if (entry.status !== undefined && (typeof entry.status !== "string" || !ENTITY_STATUSES.has(entry.status as "existing" | "proposed"))) {
        refuse(`Invalid diagram-presentation@2 status on ${key}`);
      }
      if (entry.text !== undefined) {
        if (!closed(entry.text, ["title", "kicker", "body", "detail", "subtitle", "footer"]) ||
            !Object.values(entry.text).every((v) => typeof v === "string")) {
          refuse(`Invalid diagram-presentation@2 text on ${key}`);
        }
      }
    }
  }
  if (raw.relations !== undefined) {
    if (!isRecord(raw.relations)) refuse("Invalid diagram-presentation@2 relations");
    for (const [key, entry] of Object.entries(raw.relations)) {
      if ((!key.startsWith("relation:") && !key.startsWith("occurrence:")) ||
          !closed(entry, ["strokeStyle", "arrowhead", "emphasis", "label", "labelPlacement"])) {
        refuse(`Invalid diagram-presentation@2 relation entry: ${key}`);
      }
      if (entry.label !== undefined && (typeof entry.label !== "string" || entry.label.length > 120)) refuse("Invalid relationship label");
      if (entry.labelPlacement !== undefined && (!entry.label ||
          (entry.labelPlacement !== "on-link" && entry.labelPlacement !== "beside" && entry.labelPlacement !== "offset"))) {
        refuse(`Invalid relationship label placement on ${key}`);
      }
      if (entry.strokeStyle !== undefined && (typeof entry.strokeStyle !== "string" || !STROKE_STYLES.has(entry.strokeStyle))) {
        refuse(`Invalid diagram-presentation@2 strokeStyle on ${key}`);
      }
      if (entry.arrowhead !== undefined && (typeof entry.arrowhead !== "string" || !ARROWHEAD_KINDS.has(entry.arrowhead))) {
        refuse(`Invalid diagram-presentation@2 arrowhead on ${key}`);
      }
      if (entry.emphasis !== undefined && (typeof entry.emphasis !== "string" || !LINK_EMPHASIS_KINDS.has(entry.emphasis))) {
        refuse(`Invalid diagram-presentation@2 emphasis on ${key}`);
      }
    }
  }
  if (raw.legends !== undefined) {
    if (!isRecord(raw.legends)) refuse("Invalid diagram-presentation@2 legends");
    for (const [key, entry] of Object.entries(raw.legends)) {
      if ((!key.startsWith("occurrence:") && !key.startsWith("entity:")) ||
          !closed(entry, ["order"]) || !Array.isArray(entry.order) ||
          !entry.order.every((item) => typeof item === "string" && item.startsWith("entity:"))) {
        refuse(`Invalid diagram-presentation@2 legend entry: ${key}`);
      }
    }
  }
  if (raw.categoryTokens !== undefined) {
    if (!Array.isArray(raw.categoryTokens)) refuse("Invalid diagram-presentation@2 categoryTokens");
    for (const entry of raw.categoryTokens) {
      if (!closed(entry, ["legendRef", "category", "token"]) ||
          typeof entry.legendRef !== "string" || !entry.legendRef.startsWith("entity:") ||
          typeof entry.category !== "string" || !ICON_KEY_PATTERN.test(entry.category) ||
          typeof entry.token !== "string" || entry.token.length === 0) {
        refuse("Invalid diagram-presentation@2 categoryTokens entry");
      }
    }
  }
  return raw as unknown as FocusPresentationExtension;
}

export function readFocusPresentationExtension(scene: SceneDocument): FocusPresentationExtension | undefined {
  const ext = scene.extensions.find(
    (entry) =>
      entry.namespace === PRESENTATION_EXTENSION_NAMESPACE &&
      entry.schemaVersion === "2" &&
      entry.scope.kind === "document" &&
      entry.validation === "validated" &&
      entry.source !== undefined,
  );
  if (ext?.source === undefined) return undefined;
  return JSON.parse(ext.source) as FocusPresentationExtension;
}

export function readFocusHintsExtension(scene: SceneDocument): DsLayoutHintsV2 | undefined {
  const ext = scene.extensions.find(
    (entry) =>
      entry.namespace === LAYOUT_HINTS_EXTENSION_NAMESPACE &&
      entry.schemaVersion === "2" &&
      entry.scope.kind === "document" &&
      entry.validation === "validated" &&
      entry.source !== undefined,
  );
  if (ext?.source === undefined) return undefined;
  return JSON.parse(ext.source) as DsLayoutHintsV2;
}

function fnv1a64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let hash = 0xcbf2_9ce4_8422_2325n;
  const prime = 0x0000_0100_0000_01b3n;
  const mask = 0xffff_ffff_ffff_ffffn;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * prime) & mask;
  }
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function createProcessDirectionExtension(direction: "LR" | "TB"): Record<string, unknown> {
  // Canonical form of the profile payload: sorted keys, no whitespace.
  const source = JSON.stringify({ direction });
  return {
    namespace: PROCESS_FLOW_EXTENSION_NAMESPACE,
    schemaVersion: "1",
    scope: { kind: "document" },
    validation: "validated",
    contentHash: fnv1a64(source),
    source,
  };
}

/** The envelope a document-scoped preserved extension must wear. */
function closedExtensionEnvelope(ext: unknown): boolean {
  return closed(ext, ["namespace", "schemaVersion", "scope", "validation", "contentHash", "source"]) &&
    typeof (ext as { schemaVersion?: unknown }).schemaVersion === "string" &&
    closed((ext as { scope?: unknown }).scope, ["kind"]) &&
    (ext as { scope: { kind?: unknown } }).scope.kind === "document" &&
    (ext as { validation?: unknown }).validation === "validated" &&
    typeof (ext as { contentHash?: unknown }).contentHash === "string" &&
    typeof (ext as { source?: unknown }).source === "string";
}

/**
 * The direction of a `flowchart TB`/`TD`, carried on a `generic@1` document
 * whose subgraphs forced the lowering away from `process@1`. The payload is
 * the same `{ direction }` the process flow extension reads.
 */
function readFlowchartDirection(scene: Record<string, unknown>): "LR" | "TB" | undefined {
  if (!Array.isArray(scene.extensions)) return undefined;
  for (const entry of scene.extensions) {
    if (!isRecord(entry) || entry.namespace !== PROCESS_FLOW_EXTENSION_NAMESPACE || typeof entry.source !== "string") continue;
    const payload: unknown = JSON.parse(entry.source);
    if (!isRecord(payload)) continue;
    if (payload.direction === "TB") return "TB";
    if (payload.direction === "LR") return "LR";
  }
  return undefined;
}

/** Validate a Focus diagram scene against the allowlisted profiles via the diagram-canvas bridge. */
function checkScene(scene: Record<string, unknown>, refuse: Refuse): void {
  const { documentId, schemaVersion, revision, profileRefs, typeDefinitions, entities, relations, ports, resources, extensions } = scene;
  const isNewProfile =
    Array.isArray(profileRefs) &&
    profileRefs.some(
      (ref) => ref === "erd@1" || ref === "dataflow@1" || ref === "sequence@1" || ref === "state@1" || ref === "generic@2" || ref === "archimate@2",
    );
  const fail = (reason?: string): never =>
    refuse(
      reason ??
        (isNewProfile
          ? "Unsupported diagram-core document: expected generic@1, generic@2, archimate@2, process@1, dataflow@1, sequence@1, state@1 or erd@1 without views or geometry"
          : "Unsupported diagram-core document: expected generic@1, process@1 or dataflow@1 without views, geometry or layout hints"),
    );
  if (!closed(scene, ["documentId", "schemaVersion", "revision", "profileRefs", "typeDefinitions", "entities", "relations", "ports", "resources", "extensions", "flowchart"]) ||
      typeof documentId !== "string" || !documentId.startsWith("document:") ||
      !closed(schemaVersion, ["major", "minor"]) || schemaVersion.major !== 1 || schemaVersion.minor !== 1 ||
      typeof revision !== "number" || !Number.isInteger(revision) || revision < 0 ||
      !Array.isArray(profileRefs) || profileRefs.length === 0 || profileRefs.length > 2 ||
      !profileRefs.every((ref): ref is string => typeof ref === "string" && ALLOWED_FOCUS_PROFILES.has(ref)) ||
      new Set(profileRefs).size !== profileRefs.length ||
      !closed(typeDefinitions, []) || !isRecord(ports) || !closed(resources, []) ||
      !Array.isArray(extensions)) return fail();

  const isArchV2 = profileRefs.every((ref) => ARCH_V2_PROFILES.has(ref));
  if (!isArchV2 && profileRefs.length !== 1) return fail();
  const soleProfile = profileRefs.length === 1 ? profileRefs[0]! : undefined;
  // A lowered flowchart carries its direction on the `generic@1` document; only
  // the direction payload is admitted there, and only for that lowering.
  const flowchart = soleProfile === "generic@1" && readFlowchartDirection(scene) !== undefined;
  if (
    soleProfile === "generic@1" &&
    (Object.keys(ports).length !== 0 ||
      extensions.length > (flowchart ? 1 : 0) ||
      !extensions.every((entry) => (entry as { namespace?: unknown }).namespace === PROCESS_FLOW_EXTENSION_NAMESPACE) ||
      (flowchart && !closedExtensionEnvelope(extensions[0])))
  ) return fail();
  if (soleProfile === "erd@1" && extensions.length !== 0) return fail("Unsupported extension on erd@1 scene");
  if (soleProfile === "sequence@1") {
    if (Object.keys(ports).length !== 0) return fail();
    if (extensions.length !== 0) return fail("Unsupported extension on sequence@1 scene");
  }
  if (soleProfile === "dataflow@1") {
    if (Object.keys(ports).length !== 0) return fail();
    if (extensions.length !== 0) return fail("Unsupported extension on dataflow@1 scene");
  }
  // A lifecycle machine carries no ports and no extension: its states and
  // guarded transitions are entirely typed by the profile itself.
  if (soleProfile === "state@1") {
    if (Object.keys(ports).length !== 0) return fail();
    if (extensions.length !== 0) return fail("Unsupported extension on state@1 scene");
  }
  if (soleProfile === "process@1") {
    if (Object.keys(ports).length !== 0) return fail();
    if (extensions.length > 1) return fail("Unsupported extension on process@1 scene");
    for (const ext of extensions) {
      if (!closed(ext, ["namespace", "schemaVersion", "scope", "validation", "contentHash", "source"]) ||
          ext.namespace !== PROCESS_FLOW_EXTENSION_NAMESPACE ||
          typeof ext.schemaVersion !== "string" ||
          !closed(ext.scope, ["kind"]) || ext.scope.kind !== "document" ||
          typeof ext.validation !== "string" ||
          typeof ext.contentHash !== "string" ||
          (ext.source !== undefined && typeof ext.source !== "string")) {
        return fail("Unsupported extension on process@1 scene");
      }
    }
  }
  if (isArchV2) {
    if (profileRefs.length === 1 && soleProfile === "archimate@2" && Object.keys(ports).length !== 0) {
      return fail("archimate@2 scenes do not carry ports");
    }
    if (extensions.length > 2) return fail("Unsupported extension on architecture scene");
    const seenNamespaces = new Set<string>();
    for (const ext of extensions) {
      if (!closed(ext, ["namespace", "schemaVersion", "scope", "validation", "contentHash", "source"]) ||
          typeof ext.namespace !== "string" ||
          ext.schemaVersion !== "2" ||
          !closed(ext.scope, ["kind"]) || ext.scope.kind !== "document" ||
          ext.validation !== "validated" ||
          typeof ext.contentHash !== "string" ||
          typeof ext.source !== "string" ||
          seenNamespaces.has(ext.namespace)) {
        return fail("Unsupported extension on architecture scene");
      }
      seenNamespaces.add(ext.namespace);
      let parsed: unknown;
      try {
        parsed = JSON.parse(ext.source);
      } catch {
        return fail(`Invalid JSON in extension ${ext.namespace}`);
      }
      if (ext.namespace === PRESENTATION_EXTENSION_NAMESPACE) {
        const presentation = checkPresentationExtensionPayload(parsed, refuse);
        for (const [key, entry] of Object.entries(presentation.entities ?? {})) {
          const stage = isRecord(entities) && entities[key.replace(/^occurrence:e\./, "entity:")];
          const archimate = isRecord(stage) && stage.profile === "archimate@2";
          if ((entry.bandLayer || entry.layerLegend) && (!archimate || stage.type !== "grouping")) return fail("Bands and keys require an ArchiMate grouping");
          if (entry.joinNext && (!archimate || stage.type !== "grouping")) return fail("Joining requires an ArchiMate grouping");
          if ((entry.foldSide || entry.groupingEdge) && !archimate) return fail("Fold side and grouping edge require ArchiMate");
          if (entry.concept && !archimate) return fail("Shared concepts require ArchiMate");
          if (entry.stageShape && (!archimate || stage.type !== "value-stream")) return fail("Chevrons require a value stream stage");
        }
      } else if (ext.namespace === LAYOUT_HINTS_EXTENSION_NAMESPACE) {
        if (!isRecord(parsed) || parsed.vocabulary !== "ds-layout-hints@2") {
          return fail("Unsupported layout hints vocabulary: expected ds-layout-hints@2");
        }
        const hintDiagnostics = validateAnyLayoutHints(parsed).filter((item) => item.severity === "error");
        if (hintDiagnostics.length > 0) {
          throw new DossierDiagramError("", "diagram-source-unsupported", hintDiagnostics.map((d) => d.message).join("; "), hintDiagnostics);
        }
      } else {
        return fail(`Unsupported extension namespace ${ext.namespace}`);
      }
    }
  }
  if (!isRecord(entities) || !isRecord(relations)) return fail();
  const nodes = Object.entries(entities);
  const edges = Object.entries(relations);
  const portEntries = Object.entries(ports);
  if (nodes.length === 0 || nodes.length > 80 || edges.length > 240 || portEntries.length > 1500) return fail();
  for (const [id, entity] of nodes) {
    if (!id.startsWith("entity:") || !closed(entity, ["id", "profile", "type", "attributes"]) ||
        typeof entity.id !== "string" || typeof entity.profile !== "string" || typeof entity.type !== "string" ||
        !isClosedAttributes(entity.attributes)) {
      return fail();
    }
  }
  for (const [id, port] of portEntries) {
    if (!id.startsWith("port:") || !closed(port, ["id", "profile", "type", "owner", "name", "direction", "attributes"]) ||
        typeof port.id !== "string" || typeof port.profile !== "string" || typeof port.type !== "string" ||
        typeof port.owner !== "string" || typeof port.name !== "string" || typeof port.direction !== "string" ||
        !isClosedAttributes(port.attributes)) {
      return fail();
    }
  }
  for (const [id, relation] of edges) {
    if (!id.startsWith("relation:") || !closed(relation, ["id", "profile", "type", "endpoints", "attributes"]) ||
        typeof relation.id !== "string" || typeof relation.profile !== "string" || typeof relation.type !== "string" ||
        !Array.isArray(relation.endpoints) ||
        !relation.endpoints.every((endpoint: unknown) =>
          closed(endpoint, ["role", "target"]) && typeof endpoint.role === "string" && typeof endpoint.target === "string") ||
        !isClosedAttributes(relation.attributes)) {
      return fail();
    }
  }

  // `flowchart` is a lowering marker read by the family guard below; it is not
  // part of the semantic document, so the profile never sees it.
  const { flowchart: _flowchartMarker, ...validated } = scene;
  const diagnostics = validateSceneDocument(validated as unknown as SceneDocument, {
    registry: focusSceneRegistry,
    bindings: focusSceneBindings,
  });
  const errors = diagnostics.filter((item) => item.severity === "error");
  if (errors.length > 0) {
    throw new DossierDiagramError("", "diagram-source-unsupported", errors.map((d) => d.message).join("; "), errors);
  }
  // A flowchart that declares subgraphs lowers to `generic@1` but stays a
  // workflow: the family guard and the labelled-edge grammar are the same for
  // both profiles (owner 05/12). The guard counts nodes and links only, never
  // the subgraph frames it must not mistake for components.
  if (soleProfile === "process@1" || scene.flowchart === true) {
    checkWorkflowFamilyGuard(scene, refuse);
  }
}

/** Accept the same declaration and labelled-edge grammar as the portable h2a builder, plus nested subgraphs. */
function parseFlowchart(source: string, id: string, refuse: Refuse): Record<string, unknown> {
  const lines = source.trim().split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("%%"));
  const header = /^flowchart (LR|TB|TD)$/.exec(lines.shift() ?? "");
  if (header === null) {
    refuse("Unsupported diagram: use ecosystem:<scene> or the documented Mermaid flowchart profile");
  }
  const direction = header[1];
  const parsedNodes: { readonly id: string; readonly name: string; readonly parentSubgraph?: string }[] = [];
  const parsedSubgraphs: { readonly id: string; readonly name: string; readonly parentSubgraph?: string }[] = [];
  const parsedEdges: { readonly from: string; readonly to: string; readonly label?: string; readonly proposed: boolean; readonly bareSolid: boolean }[] = [];
  const seenIds = new Set<string>();
  const subgraphStack: string[] = [];

  for (const line of lines) {
    const subgraphStart = /^subgraph\s+([a-z][a-z0-9_-]*)(?:\s*\["([^"<>\n]+)"\]|\s*\[([^\]"<>\n]+)\])?$/.exec(line);
    const node = /^([a-z][a-z0-9_-]*)\["([^"<>\n]+)"\]$/.exec(line);
    // Solid `a -->|label| b` and the Mermaid dotted links that state a
    // proposal: `a -.->|label| b`, `a -.- b` and `a -. label .-> b`.
    const arrow = /^([a-z][a-z0-9_-]*)\s*(-->|-\.-+>|-\.-)\s*(?:\|([^|<>\n]+)\|)?\s*([a-z][a-z0-9_-]*)$/.exec(line);
    const middle = /^([a-z][a-z0-9_-]*) -\. (.+?) \.(?:-+)?>(?: )?([a-z][a-z0-9_-]*)$/.exec(line);
    if (subgraphStart !== null) {
      const subId = subgraphStart[1]!;
      const label = subgraphStart[2] ?? subgraphStart[3] ?? subId;
      if (seenIds.has(subId)) refuse(`Duplicate diagram node: ${subId}`);
      seenIds.add(subId);
      const parentSubgraph = subgraphStack.at(-1);
      parsedSubgraphs.push({ id: subId, name: label, ...(parentSubgraph === undefined ? {} : { parentSubgraph }) });
      subgraphStack.push(subId);
    } else if (line === "end") {
      if (subgraphStack.length === 0) refuse("Unexpected end outside subgraph");
      subgraphStack.pop();
    } else if (node !== null) {
      const nodeId = node[1]!;
      if (seenIds.has(nodeId)) refuse(`Duplicate diagram node: ${nodeId}`);
      seenIds.add(nodeId);
      const parentSubgraph = subgraphStack.at(-1);
      parsedNodes.push({ id: nodeId, name: node[2]!, ...(parentSubgraph === undefined ? {} : { parentSubgraph }) });
    } else if (arrow !== null || middle !== null) {
      const from = arrow !== null ? arrow[1]! : middle![1]!;
      const to = arrow !== null ? arrow[4]! : middle![3]!;
      const label = arrow !== null ? arrow[3] : middle![2];
      const bareSolid = arrow !== null && arrow[2] === "-->" && arrow[3] === undefined;
      const proposed = arrow === null || arrow[2] !== "-->";
      parsedEdges.push({ from, to, ...(label === undefined ? {} : { label }), proposed, bareSolid });
    } else {
      refuse(`Unsupported flowchart line: ${line}`);
    }
  }
  if (subgraphStack.length > 0) {
    refuse(`Unclosed subgraph in flowchart: ${subgraphStack.at(-1)}`);
  }

  const hasSubgraphs = parsedSubgraphs.length > 0;
  // One grammar for both lowerings: a solid edge states nothing without its
  // label, with or without subgraphs around it.
  const bare = parsedEdges.find((edge) => edge.bareSolid);
  if (bare !== undefined) {
    refuse(`Unsupported flowchart line: ${bare.from} --> ${bare.to}`);
  }

  const totalEntities = parsedNodes.length + parsedSubgraphs.length;
  if (totalEntities === 0 || totalEntities > 80 || parsedEdges.length > 160) {
    refuse("Diagram needs 1–80 nodes and at most 160 edges");
  }

  const profile = hasSubgraphs ? "generic@1" : "process@1";
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};

  for (const sub of parsedSubgraphs) {
    const entityId = `entity:${sub.id}`;
    entities[entityId] = { id: entityId, profile, type: "container", attributes: { name: { kind: "text", value: sub.name } } };
    if (sub.parentSubgraph !== undefined) {
      const relId = `relation:contains.${sub.parentSubgraph}.${sub.id}`;
      relations[relId] = {
        id: relId,
        profile,
        type: "contains",
        endpoints: [{ role: "parent", target: `entity:${sub.parentSubgraph}` }, { role: "child", target: entityId }],
        attributes: {},
      };
    }
  }
  for (const item of parsedNodes) {
    const entityId = `entity:${item.id}`;
    entities[entityId] = {
      id: entityId,
      profile,
      type: hasSubgraphs ? "node" : "step",
      attributes: { name: { kind: "text", value: item.name } },
    };
    if (item.parentSubgraph !== undefined) {
      const relId = `relation:contains.${item.parentSubgraph}.${item.id}`;
      relations[relId] = {
        id: relId,
        profile,
        type: "contains",
        endpoints: [{ role: "parent", target: `entity:${item.parentSubgraph}` }, { role: "child", target: entityId }],
        attributes: {},
      };
    }
  }

  const pairCounts = new Map<string, number>();
  for (const edge of parsedEdges) {
    const pairKey = `${edge.from}.${edge.to}`;
    const ordinal = (pairCounts.get(pairKey) ?? 0) + 1;
    pairCounts.set(pairKey, ordinal);
    const relationId = ordinal === 1 ? `relation:${pairKey}` : `relation:${pairKey}.${ordinal}`;
    // A dotted link states a proposal (owner 05/12) in both lowerings: the
    // process transition paints it through `kind: exception`, the generic link
    // through its authored `strokeStyle`.
    relations[relationId] = {
      id: relationId,
      profile,
      type: hasSubgraphs ? "link" : "transition",
      endpoints: [{ role: "source", target: `entity:${edge.from}` }, { role: "target", target: `entity:${edge.to}` }],
      attributes: {
        ...(edge.label === undefined ? {} : { label: { kind: "text", value: edge.label } }),
        ...(!edge.proposed
          ? {}
          : hasSubgraphs
            ? { strokeStyle: { kind: "text", value: "dashed" } }
            : { kind: { kind: "enum", value: "exception" } }),
      },
    };
  }

  // The workflow direction belongs to the flowchart, not to one profile: a
  // subgraph lowering keeps the `TB`/`TD` axis on its `generic@1` document.
  const topToBottom = direction === "TB" || direction === "TD";
  return {
    documentId: `document:${id}`,
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    // `generic@1` is the only profile that carries containers here; the
    // document stays a flowchart for the workflow guard and the direction.
    ...(hasSubgraphs ? { flowchart: true } : {}),
    profileRefs: [profile],
    typeDefinitions: {},
    entities,
    relations,
    ports: {},
    resources: {},
    extensions: topToBottom
      ? [createProcessDirectionExtension("TB")]
      : hasSubgraphs
        ? [createProcessDirectionExtension("LR")]
        : [],
  };
}

type ErdCardinality = "1" | "0..1" | "1..n" | "0..n";

function parseErdLeftCardinality(marker: string): ErdCardinality | undefined {
  switch (marker) {
    case "||": return "1";
    case "|o":
    case "o|": return "0..1";
    case "}|":
    case "|{": return "1..n";
    case "}o":
    case "o{": return "0..n";
    default: return undefined;
  }
}

function parseErdRightCardinality(marker: string): ErdCardinality | undefined {
  switch (marker) {
    case "||": return "1";
    case "o|":
    case "|o": return "0..1";
    case "|{":
    case "}|": return "1..n";
    case "o{":
    case "{o": return "0..n";
    default: return undefined;
  }
}

interface ParsedErdField {
  readonly name: string;
  readonly dataType: string;
  readonly pk: boolean;
  readonly hasFk: boolean;
  readonly explicitFk?: { readonly entity: string; readonly field: string };
  readonly nullable: boolean;
  readonly ordinal: number;
}

interface ParsedErdRelation {
  readonly from: string;
  readonly to: string;
  readonly fromCardinality: ErdCardinality;
  readonly toCardinality: ErdCardinality;
  readonly label: string;
}

function parseErdFieldLine(line: string, entityName: string, ordinal: number, refuse: Refuse): ParsedErdField {
  const commentMatch = /^(.*?)(?:\s+"([^"\n]*)")?\s*$/.exec(line);
  const head = (commentMatch?.[1] ?? line).trim();
  const comment = commentMatch?.[2] ?? "";
  const match = /^([A-Za-z][A-Za-z0-9_(),.<>-]*\??)\s+([A-Za-z0-9][A-Za-z0-9_-]*)(?:\s+(.*))?$/.exec(head);
  if (match === null) refuse(`Unsupported erDiagram field in ${entityName}: ${line}`);
  const rawType = match[1]!;
  const name = match[2]!;
  const rest = (match[3] ?? "").trim();
  const dataType = rawType.endsWith("?") ? rawType.slice(0, -1) : rawType;
  let pk = false;
  let hasFk = false;
  let nullable = rawType.endsWith("?");
  let sawNot = false;
  if (rest.length > 0) {
    for (const rawToken of rest.split(/[\s,]+/).filter(Boolean)) {
      const token = rawToken.toUpperCase();
      if (token === "PK") { pk = true; sawNot = false; }
      else if (token === "FK") { hasFk = true; sawNot = false; }
      else if (token === "UK") { sawNot = false; }
      else if (token === "NOT") { sawNot = true; }
      else if (token === "NULL") { nullable = !sawNot; sawNot = false; }
      else if (token === "NULLABLE") { nullable = true; sawNot = false; }
      else refuse(`Unsupported erDiagram field attribute "${rawToken}" in ${entityName}.${name}`);
    }
    if (sawNot) refuse(`Unsupported erDiagram field attribute "NOT" in ${entityName}.${name}`);
  }
  const fkTargetMatch = /(?:->|references\s+)([A-Za-z][A-Za-z0-9_-]*)\.([A-Za-z0-9][A-Za-z0-9_-]*)/i.exec(comment);
  const explicitFk = fkTargetMatch !== null ? { entity: fkTargetMatch[1]!, field: fkTargetMatch[2]! } : undefined;
  return { name, dataType, pk, hasFk, ...(explicitFk === undefined ? {} : { explicitFk }), nullable, ordinal };
}

/**
 * Parse a Mermaid `erDiagram` subset into an `erd@1` scene with `relation:<from>.<to>` IDs.
 *
 * Subset limits:
 * - Canonical `erDiagram` without attribute blocks (`CUSTOMER ||--o{ ORDER : places` or bare entity lines)
 *   is accepted by synthesising a single `id` PK port per attribute-less entity.
 * - Entities with an attribute block must declare exactly one `PK` field; `erd@1` does not support
 *   composite primary keys (multiple `PK` fields on one entity are refused with `erd-multiple-pk`).
 */
function parseErDiagram(lines: readonly string[], id: string, refuse: Refuse): Record<string, unknown> {
  const entitiesMeta = new Map<string, { readonly displayName: string; readonly fields: ParsedErdField[] }>();
  const parsedRelations: ParsedErdRelation[] = [];
  let currentEntity: string | undefined;
  let hasAttributeBlock = false;

  for (const line of lines) {
    if (currentEntity !== undefined) {
      if (line === "}") {
        currentEntity = undefined;
        continue;
      }
      const entry = entitiesMeta.get(currentEntity)!;
      entry.fields.push(parseErdFieldLine(line, currentEntity, entry.fields.length, refuse));
      continue;
    }

    const emptyBlock = /^([A-Za-z][A-Za-z0-9_-]*)(?:\["([^"<>\n]+)"\])?\s*\{\s*\}$/.exec(line);
    if (emptyBlock !== null) {
      hasAttributeBlock = true;
      const name = emptyBlock[1]!;
      if (entitiesMeta.has(name)) refuse(`Duplicate diagram entity: ${name}`);
      entitiesMeta.set(name, { displayName: emptyBlock[2] ?? name, fields: [] });
      continue;
    }

    const blockStart = /^([A-Za-z][A-Za-z0-9_-]*)(?:\["([^"<>\n]+)"\])?\s*\{$/.exec(line);
    if (blockStart !== null) {
      hasAttributeBlock = true;
      const name = blockStart[1]!;
      if (entitiesMeta.has(name)) refuse(`Duplicate diagram entity: ${name}`);
      entitiesMeta.set(name, { displayName: blockStart[2] ?? name, fields: [] });
      currentEntity = name;
      continue;
    }

    const rel = /^([A-Za-z][A-Za-z0-9_-]*)\s+(\|\||\|o|o\||\}\||\|\{|\}o|o\{)(?:--|\.\.)(\|\||\|o|o\||\}\||\|\{|\}o|o\{)\s+([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(?:"([^"\n]+)"|([^\n]+))$/.exec(line);
    if (rel !== null) {
      const fromCardinality = parseErdLeftCardinality(rel[2]!);
      const toCardinality = parseErdRightCardinality(rel[3]!);
      const label = (rel[5] ?? rel[6] ?? "").trim();
      if (fromCardinality === undefined || toCardinality === undefined || label.length === 0) {
        refuse(`Unsupported erDiagram relation: ${line}`);
      }
      parsedRelations.push({ from: rel[1]!, to: rel[4]!, fromCardinality, toCardinality, label });
      continue;
    }

    const bareEntity = /^([A-Za-z][A-Za-z0-9_-]*)(?:\["([^"<>\n]+)"\])?$/.exec(line);
    if (bareEntity !== null) {
      const name = bareEntity[1]!;
      if (entitiesMeta.has(name)) refuse(`Duplicate diagram entity: ${name}`);
      entitiesMeta.set(name, { displayName: bareEntity[2] ?? name, fields: [] });
      continue;
    }

    refuse(`Unsupported erDiagram line: ${line}`);
  }

  if (currentEntity !== undefined) refuse(`Unclosed erDiagram entity block: ${currentEntity}`);
  if (!hasAttributeBlock) {
    for (const rel of parsedRelations) {
      if (!entitiesMeta.has(rel.from)) entitiesMeta.set(rel.from, { displayName: rel.from, fields: [] });
      if (!entitiesMeta.has(rel.to)) entitiesMeta.set(rel.to, { displayName: rel.to, fields: [] });
    }
  }
  if (entitiesMeta.size === 0 || entitiesMeta.size > 80 || parsedRelations.length > 240) {
    refuse("Diagram needs 1–80 entities and at most 240 relationships");
  }

  const pkPortByEntity = new Map<string, string>();
  const entities: Record<string, unknown> = {};
  for (const [name, meta] of entitiesMeta) {
    const entityId = `entity:${name}`;
    entities[entityId] = {
      id: entityId,
      profile: "erd@1",
      type: "entity",
      attributes: { name: { kind: "text", value: meta.displayName } },
    };
    const effectiveFields = meta.fields.length === 0
      ? [{ name: "id", dataType: "id", pk: true, hasFk: false, nullable: false, ordinal: 0 }]
      : meta.fields;
    if (meta.fields.length === 0) meta.fields.push(effectiveFields[0]!);
    const pkField = effectiveFields.find((field) => field.pk);
    if (pkField !== undefined) pkPortByEntity.set(name, `port:${name}.${pkField.name}`);
  }

  const inferFkTarget = (owner: string, field: ParsedErdField): string | undefined => {
    if (field.explicitFk !== undefined) {
      return `port:${field.explicitFk.entity}.${field.explicitFk.field}`;
    }
    const candidates = parsedRelations
      .flatMap((rel) => (rel.from === owner ? [rel.to] : rel.to === owner ? [rel.from] : []))
      .filter((other, index, list) => list.indexOf(other) === index && pkPortByEntity.has(other));
    if (candidates.length === 0) return undefined;
    const normField = field.name.toLowerCase();
    const byName = candidates.find((other) => {
      const lower = other.toLowerCase();
      return normField === `${lower}_id` || normField === `${lower}id` || normField.startsWith(`${lower}_`);
    });
    if (byName !== undefined) return pkPortByEntity.get(byName);
    const parentTarget = parsedRelations
      .flatMap((rel) => {
        if (rel.to === owner && (rel.fromCardinality === "1" || rel.fromCardinality === "0..1")) return [rel.from];
        if (rel.from === owner && (rel.toCardinality === "1" || rel.toCardinality === "0..1")) return [rel.to];
        return [];
      })
      .find((target) => pkPortByEntity.has(target));
    if (parentTarget !== undefined) return pkPortByEntity.get(parentTarget);
    return candidates.length === 1 ? pkPortByEntity.get(candidates[0]!) : undefined;
  };

  const ports: Record<string, unknown> = {};
  const fkTargetByPort = new Map<string, { readonly targetEntity: string; readonly targetPort: string }>();
  for (const [owner, meta] of entitiesMeta) {
    const ownerId = `entity:${owner}`;
    for (const field of meta.fields) {
      const portId = `port:${owner}.${field.name}`;
      if (Object.hasOwn(ports, portId)) {
        refuse(`Duplicate erDiagram field: ${owner}.${field.name}`);
      }
      const fkPort = field.hasFk ? inferFkTarget(owner, field) : undefined;
      if (fkPort !== undefined) {
        const targetEntity = fkPort.slice("port:".length, fkPort.indexOf("."));
        fkTargetByPort.set(portId, { targetEntity, targetPort: fkPort });
      }
      ports[portId] = {
        id: portId,
        profile: "erd@1",
        type: "field",
        owner: ownerId,
        name: field.name,
        direction: "inout",
        attributes: {
          dataType: { kind: "text", value: field.dataType },
          pk: { kind: "boolean", value: field.pk },
          nullable: { kind: "boolean", value: field.nullable },
          ordinal: { kind: "quantity", unit: "index", value: field.ordinal },
          ...(fkPort === undefined ? {} : { fk: { kind: "reference", value: fkPort } }),
        },
      };
    }
  }

  const usedFkPorts = new Set<string>();
  const pickFkPort = (owner: string, target: string): { readonly fkPort: string; readonly pkPort: string } | undefined => {
    const matches = [...fkTargetByPort.entries()]
      .filter(([portId, info]) => portId.startsWith(`port:${owner}.`) && info.targetEntity === target && !usedFkPorts.has(portId));
    if (matches.length === 0) return undefined;
    const [fkPort, info] = matches[0]!;
    usedFkPorts.add(fkPort);
    return { fkPort, pkPort: info.targetPort };
  };

  const relations: Record<string, unknown> = {};
  const pairCounts = new Map<string, number>();
  for (const rel of parsedRelations) {
    const pairKey = `${rel.from}.${rel.to}`;
    const ordinal = (pairCounts.get(pairKey) ?? 0) + 1;
    pairCounts.set(pairKey, ordinal);
    const relationId = ordinal === 1 ? `relation:${pairKey}` : `relation:${pairKey}.${ordinal}`;
    const selfReverse = rel.from === rel.to && (rel.fromCardinality === "1" || rel.fromCardinality === "0..1");
    const forward = selfReverse ? undefined : pickFkPort(rel.from, rel.to);
    const reverse = forward === undefined ? pickFkPort(rel.to, rel.from) : undefined;
    const fromTarget = forward?.fkPort ?? reverse?.pkPort ?? `entity:${rel.from}`;
    const toTarget = forward?.pkPort ?? reverse?.fkPort ?? `entity:${rel.to}`;
    relations[relationId] = {
      id: relationId,
      profile: "erd@1",
      type: "relationship",
      endpoints: [
        { role: "from", target: fromTarget },
        { role: "to", target: toTarget },
      ],
      attributes: {
        name: { kind: "text", value: rel.label },
        label: { kind: "text", value: rel.label },
        fromCardinality: { kind: "enum", value: rel.fromCardinality },
        toCardinality: { kind: "enum", value: rel.toCardinality },
        fromRole: { kind: "text", value: "" },
        toRole: { kind: "text", value: rel.label },
      },
    };
  }

  return {
    documentId: `document:${id}`,
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["erd@1"],
    typeDefinitions: {},
    entities,
    relations,
    ports,
    resources: {},
    extensions: [],
  };
}

export function lowerErDiagram(source: string, id: string): Record<string, unknown> {
  const refuse: Refuse = (message) => {
    throw new DossierDiagramError(id, "diagram-source-unsupported", message);
  };
  const lines = source.trim().split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("%%"));
  if (lines[0] !== "erDiagram") {
    return refuse("Unsupported erDiagram header");
  }
  return parseErDiagram(lines.slice(1), id, refuse);
}

function parseMermaidSource(source: string, id: string, refuse: Refuse): Record<string, unknown> {
  const lines = source.trim().split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("%%"));
  if (lines[0] === "erDiagram") {
    return parseErDiagram(lines.slice(1), id, refuse);
  }
  return parseFlowchart(source, id, refuse);
}

function validateCheckedScene(sectionId: string, scene: Record<string, unknown>, refuse: Refuse): void {
  try {
    checkScene(scene, refuse);
  } catch (error) {
    if (error instanceof DossierDiagramError && error.sectionId === "") {
      throw new DossierDiagramError(sectionId, error.code, error.message.replace(/^Diagram "": /, ""), error.diagnostics);
    }
    throw error;
  }
}

export function resolveDossierScene(section: DiagramNode): Record<string, unknown> {
  const refuse: Refuse = (message) => { throw new DossierDiagramError(section.id, "diagram-source-unsupported", message); };
  if (section.sourceRef !== undefined) {
    return refuse(`Reference ${section.renderComponent} -> ${section.sourceRef} requires a host diagram resolver`);
  }
  let scene = section.scene;
  if (scene === undefined) {
    if (section.syntax !== "mermaid") return refuse("Unsupported diagram syntax: use Mermaid flowcharts or ecosystem references");
    if (section.source.startsWith("ecosystem:")) {
      const name = section.source.slice("ecosystem:".length);
      if (!Object.hasOwn(ecosystem.scenes, name)) return refuse(`Unknown ecosystem scene: ${name}`);
      scene = ecosystem.scenes[name as keyof typeof ecosystem.scenes].document;
    } else {
      scene = parseMermaidSource(section.source, section.id, refuse);
    }
  }
  validateCheckedScene(section.id, scene, refuse);
  return scene;
}

export function readDossierScene(sectionId: string, scene: unknown): SceneDocument {
  const refuse: Refuse = (message) => { throw new DossierDiagramError(sectionId, "diagram-source-unsupported", message); };
  if (!isRecord(scene)) return refuse("Expected a semantic scene object");
  validateCheckedScene(sectionId, scene, refuse);
  return scene as unknown as SceneDocument;
}
