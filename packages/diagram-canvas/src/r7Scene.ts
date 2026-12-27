import {
  CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef, entityRef, foldGroupId, occurrenceRef, relationRef, viewRef,
  type CategoryTokenBinding, type Entity, type EntityOccurrence, type EntityPresentation, type EntityRef,
  type LegendPresentation, type Relation, type RelationOccurrence,
  type SemanticDocument, type ViewDocument, type VisualGroup,
} from "@sentropic/diagram-core";
import { persistableDiagramPresentation } from "./layout/persistablePresentation.js";
import { LEGEND_KEY_HEIGHT } from "./layout/measure.js";
import {
  LINK_LEGEND_GAP,
  LINK_LEGEND_PADDING,
  LINK_LEGEND_ROW_GAP,
  LINK_LEGEND_ROW_HEIGHT,
} from "./presentation/linkLegend.js";

interface R7Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w?: number;
  readonly h?: number;
  readonly zone?: string | null;
  readonly title: string;
  readonly kicker?: string;
  readonly icon?: string;
  readonly footer?: string;
  readonly proposed?: boolean;
}

type Lines = string | readonly string[];
type Anchor = string | readonly [string, string, number?];
const linkStyles = ["link", "dashed", "key", "shadow", "journal"] as const;
interface R7Link {
  readonly id: string;
  readonly from: Anchor;
  readonly to: Anchor;
  readonly label?: Lines;
  readonly style?: typeof linkStyles[number];
  readonly heads?: "none" | "end";
}

export interface R7Palette {
  readonly tints?: Readonly<Record<string, string>>;
}

export interface R7LegendKey {
  readonly color: string;
  readonly lines: Lines;
}

export interface R7Legend {
  readonly keys: readonly R7LegendKey[];
}

/** Serializable inputs of the r7 kit's zone, card and edge calls. */
export interface R7Scene {
  readonly schema: "r7-scene/1";
  readonly id: string;
  readonly zones: readonly (R7Box & { w: number; h: number; subtitle?: string })[];
  readonly cards: readonly (R7Box & { body?: Lines; tint?: string })[];
  readonly links: readonly R7Link[];
  readonly palette?: R7Palette;
  readonly legend?: R7Legend;
}

export interface R7TintTokenCandidate {
  readonly token: string;
  readonly hex: string;
  /** True for neutral surface/border tokens matched by point distance rather than tint-ramp projection. */
  readonly neutral?: boolean;
}

/**
 * Fixed DS categorical and neutral colour token candidates for deterministic
 * hex-to-token mapping in OKLab perceptual space. Order breaks exact ties.
 */
export const R7_TINT_TOKEN_CANDIDATES: readonly R7TintTokenCandidate[] = Object.freeze([
  { token: "semantic.surface.raised", hex: "#ffffff", neutral: true },
  { token: "semantic.surface.subtle", hex: "#f8fafc", neutral: true },
  { token: "semantic.border.subtle", hex: "#e2e8f0", neutral: true },
  { token: "semantic.border.strong", hex: "#94a3b8", neutral: true },
  { token: "semantic.action.primary", hex: "#2563eb" },
  { token: "semantic.feedback.success", hex: "#16a34a" },
  { token: "semantic.feedback.warning", hex: "#d97706" },
  { token: "semantic.feedback.error", hex: "#dc2626" },
  { token: "semantic.data.category1", hex: "#4e79a7" },
  { token: "semantic.data.category2", hex: "#f28e2b" },
  { token: "semantic.data.category3", hex: "#e15759" },
  { token: "semantic.data.category4", hex: "#76b7b2" },
  { token: "semantic.data.category5", hex: "#59a14f" },
  { token: "semantic.data.category6", hex: "#edc948" },
  { token: "semantic.data.category7", hex: "#b07aa1" },
  { token: "semantic.data.category8", hex: "#ff9da7" },
]);

const MAX_TINTS = 12;
const CATEGORY_KEY_RE = /^[a-z][a-z0-9-]*$/;
/** Neutral tokens equal to the resting card surface; cards on them keep the default card fill. */
const PLAIN_CARD_SURFACE_TOKENS: ReadonlySet<string> = new Set(["semantic.surface.raised", "semantic.surface.default"]);

/** OKLab chroma floor below which near-neutral greys restrict matching to neutral DS tokens. */
const NEUTRAL_CHROMA_THRESHOLD = 0.01;
// Authored legend frame heuristics aligned with `linkLegend.ts` (`LINK_LEGEND_*`),
// `measure.ts` (`LEGEND_KEY_HEIGHT`), and `renderSceneSvg.ts` (24 px swatch + 8 px gap).
const LEGEND_GAP = LINK_LEGEND_GAP;
const LEGEND_HEADER_RESERVE = 120;
const LEGEND_KEY_GAP = 16;
const LEGEND_INSET = 28;
const LEGEND_MIN_WIDTH = 460;
const LEGEND_SWATCH_RESERVE = 32;
const LEGEND_CHAR_WIDTH_HEURISTIC = 12;

const textOf = (lines?: Lines) => typeof lines === "string" ? lines : lines?.join("\n");
const legendLabelOf = (lines: Lines | undefined): string =>
  (typeof lines === "string" ? lines : Array.isArray(lines) ? lines.join(" ") : "").replace(/\s+/g, " ").trim();
const endpoint = (anchor: Anchor) => typeof anchor === "string" ? anchor : anchor[0];

// Keep ordinary ids readable. Escape the prefix too, so a literal id and
// the encoding of e.g. "zone:one" cannot collide.
function local(id: string): string {
  if (typeof id !== "string" || !id.trim()) throw new Error("r7-scene: missing id");
  if (/^[a-zA-Z_][a-zA-Z0-9_.-]*$/.test(id) && !id.startsWith("encoded.")) return id;
  return "encoded." + Array.from(id, ch => ch.codePointAt(0)!.toString(16)).join(".");
}

function normalizeHex(raw: unknown, context: string): string {
  if (typeof raw !== "string") throw new Error(`r7-scene: invalid hex color for ${context}`);
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw.trim());
  if (!match) throw new Error(`r7-scene: invalid hex color ${JSON.stringify(raw)} for ${context}`);
  const digits = match[1]!.toLowerCase();
  return digits.length === 3
    ? `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`
    : `#${digits}`;
}

type Oklab = readonly [number, number, number];

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function hexToOklab(hex: string): Oklab {
  const r = srgbToLinear(parseInt(hex.slice(1, 3), 16) / 255);
  const g = srgbToLinear(parseInt(hex.slice(3, 5), 16) / 255);
  const b = srgbToLinear(parseInt(hex.slice(5, 7), 16) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

const WHITE_OKLAB = hexToOklab("#ffffff");
const CANDIDATE_OKLAB = R7_TINT_TOKEN_CANDIDATES.map((candidate) => ({
  ...candidate,
  lab: hexToOklab(candidate.hex),
}));
const NEUTRAL_CANDIDATE_OKLAB = CANDIDATE_OKLAB.filter((candidate) => candidate.neutral === true);

function oklabDistance(a: Oklab, b: Oklab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// Project chromatic inputs onto each candidate's white→accent tint ramp in OKLab
// so pale pastel card tints map to the matching DS hue rather than to the lightest slot.
function oklabTintSegmentDistance(p: Oklab, accent: Oklab): number {
  const ab0 = accent[0] - WHITE_OKLAB[0];
  const ab1 = accent[1] - WHITE_OKLAB[1];
  const ab2 = accent[2] - WHITE_OKLAB[2];
  const len2 = ab0 * ab0 + ab1 * ab1 + ab2 * ab2;
  const t = len2 === 0
    ? 0
    : Math.max(0.05, Math.min(1, ((p[0] - WHITE_OKLAB[0]) * ab0 + (p[1] - WHITE_OKLAB[1]) * ab1 + (p[2] - WHITE_OKLAB[2]) * ab2) / len2));
  return Math.hypot(
    p[0] - (WHITE_OKLAB[0] + t * ab0),
    p[1] - (WHITE_OKLAB[1] + t * ab1),
    p[2] - (WHITE_OKLAB[2] + t * ab2),
  );
}

/**
 * Map a validated hex colour to the nearest DS token in `R7_TINT_TOKEN_CANDIDATES`.
 * Low-chroma greys (OKLab chroma < 0.01) match only the neutral surface/border
 * candidates; chromatic inputs compare against both neutral point distances and
 * chromatic `#ffffff → accent` tint segments. Throws on invalid hex input.
 * Distinct inputs of similar hue can map to the same token.
 */
export function nearestTintToken(hex: string): string {
  const normalized = normalizeHex(hex, "token lookup");
  const lab = hexToOklab(normalized);
  const chroma = Math.hypot(lab[1], lab[2]);
  const candidates = chroma < NEUTRAL_CHROMA_THRESHOLD ? NEUTRAL_CANDIDATE_OKLAB : CANDIDATE_OKLAB;
  let best = candidates[0]!.token;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = candidate.neutral
      ? oklabDistance(lab, candidate.lab)
      : oklabTintSegmentDistance(lab, candidate.lab);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate.token;
    }
  }
  return best;
}

function makeCategoryKey(seed: string, used: Set<string>): string {
  let base = CATEGORY_KEY_RE.test(seed) && seed.length <= 40
    ? seed
    : seed.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!base || !/^[a-z]/.test(base)) base = `t-${base || "category"}`;
  if (base.length > 40) base = base.slice(0, 40).replace(/-+$/, "");
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, 40 - suffix.length).replace(/-+$/, "")}${suffix}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}

interface ResolvedCategory {
  readonly category: string;
  readonly entity: EntityRef;
  readonly label: string;
  readonly token: string;
}

/** Geometry stays entirely in the retained view. Links are routed afresh. */
export function convertR7Scene(scene: R7Scene) {
  if (scene.schema !== "r7-scene/1") throw new Error("r7-scene: unsupported schema");
  const profile = "generic@2";
  const entities: Record<string, Entity> = {};
  const relations: Record<string, Relation> = {};
  const entityOccurrences: Record<string, EntityOccurrence> = {};
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  const groups: Record<string, VisualGroup> = {};
  const entries: Record<string, EntityPresentation & { proposed?: boolean; surfaceTint?: boolean }> = {};
  const legends: Record<string, LegendPresentation> = {};
  const categoryTokens: CategoryTokenBinding[] = [];

  const rawTintEntries = scene.palette?.tints ? Object.entries(scene.palette.tints) : [];
  if (rawTintEntries.length > MAX_TINTS) {
    throw new Error(`r7-scene: too many tints (${rawTintEntries.length}, maximum is ${MAX_TINTS})`);
  }
  const tints = new Map<string, string>();
  for (const [name, hex] of rawTintEntries) {
    if (!name.trim()) throw new Error("r7-scene: invalid tint name");
    tints.set(name, normalizeHex(hex, `tint ${name}`));
  }
  const hasDeclaredTints = tints.size > 0;

  const usedTints = new Set<string>();
  for (const card of scene.cards) {
    if (card.tint !== undefined) {
      if (!tints.has(card.tint)) {
        throw new Error(`r7-scene: unknown tint ${JSON.stringify(card.tint)} on card ${card.id}`);
      }
      usedTints.add(card.tint);
    }
  }

  const rawLegendKeys = scene.legend?.keys ?? [];
  const usedCategories = new Set<string>();
  const categories: ResolvedCategory[] = [];
  const tintCategoryEntity = new Map<string, EntityRef>();
  const seenLegendKeyHexes = new Set<string>();
  let untintedEntity: EntityRef | undefined;
  // Categories whose token is the plain card surface: those cards keep the
  // default fill so a theme override of --st-component-diagramCard-surface applies.
  const plainSurfaceEntities = new Set<EntityRef>();

  const addCategory = (seed: string, label: string, hex: string): ResolvedCategory => {
    if (!label || [...label].length > 120) {
      throw new Error(`r7-scene: invalid legend key label ${JSON.stringify(label)}`);
    }
    const category = makeCategoryKey(seed, usedCategories);
    const entity = entityRef("key." + category);
    const resolved: ResolvedCategory = { category, entity, label, token: nearestTintToken(hex) };
    categories.push(resolved);
    if (PLAIN_CARD_SURFACE_TOKENS.has(resolved.token)) plainSurfaceEntities.add(entity);
    return resolved;
  };

  for (let i = 0; i < rawLegendKeys.length; i += 1) {
    const key = rawLegendKeys[i]!;
    const keyHex = normalizeHex(key.color, `legend key ${i}`);
    if (seenLegendKeyHexes.has(keyHex)) {
      throw new Error(`r7-scene: duplicate legend key color ${keyHex}`);
    }
    seenLegendKeyHexes.add(keyHex);
    const label = legendLabelOf(key.lines);
    const matchingTints = [...tints.entries()].filter(([, hex]) => hex === keyHex);
    if (matchingTints.length > 0) {
      const resolved = addCategory(matchingTints[0]![0], label, keyHex);
      for (const [tintName] of matchingTints) {
        tintCategoryEntity.set(tintName, resolved.entity);
      }
    } else {
      if (untintedEntity !== undefined) {
        throw new Error(`r7-scene: multiple legend keys match no palette tint (${keyHex})`);
      }
      const resolved = addCategory("untinted", label, keyHex);
      untintedEntity = resolved.entity;
    }
  }
  for (const [tintName, tintHex] of tints) {
    if (tintCategoryEntity.has(tintName) || !usedTints.has(tintName)) continue;
    const resolved = addCategory(tintName, tintName.trim(), tintHex);
    tintCategoryEntity.set(tintName, resolved.entity);
  }

  const zones = new Map(scene.zones.map(zone => [zone.id, zone]));
  const occ = (id: string) => occurrenceRef("e." + local(id));
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let hasProposed = false;

  function add(
    box: R7Box,
    form: "card" | "container",
    content: { body?: string } | { subtitle?: string },
    categoryRef?: EntityRef,
    surfaceTint?: boolean,
  ) {
    const { id, x, y, title, kicker, footer, icon, proposed } = box;
    const w = box.w ?? (form === "card" ? 460 : NaN);
    const h = box.h ?? (form === "card" ? 200 : NaN);
    const entity = entityRef("box." + local(id));
    if (entities[entity]) throw new Error(`r7-scene: duplicate box ${id}`);
    if (!title?.trim() || title.length > 200 || ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
      throw new Error(`r7-scene: invalid box ${id}`);
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (proposed) hasProposed = true;
    const occurrence = occ(id);
    entities[entity] = { id: entity, profile, type: form === "container" ? "container" : "node",
      attributes: { name: { kind: "text", value: title } } };
    entries[occurrence] = { form, text: { title, ...(kicker && { kicker }), ...(footer && { footer }), ...content },
      ...(icon && { icon }), ...(categoryRef && { categoryRef }), ...(surfaceTint && { surfaceTint }), ...(proposed && { proposed }) };
    if (form === "container") {
      const group = foldGroupId(occurrence);
      groups[group] = { id: group, occurrence };
    }
    if (box.zone != null) {
      const seen = new Set([id]);
      for (let parent: string | null | undefined = box.zone; parent != null; parent = zones.get(parent)?.zone) {
        if (!zones.has(parent) || seen.has(parent)) throw new Error(`r7-scene: invalid parent ${parent}`);
        seen.add(parent);
      }
      const containment = relationRef("contains." + local(id));
      relations[containment] = { id: containment, profile, type: "contains", attributes: {}, endpoints: [
        { role: "parent", target: entityRef("box." + local(box.zone)) }, { role: "child", target: entity },
      ] };
    }
    entityOccurrences[occurrence] = { id: occurrence, entity, geometry: { x, y, width: w, height: h },
      ...(box.zone == null ? {} : { group: foldGroupId(occ(box.zone)) }) };
  }
  for (const zone of scene.zones) add(zone, "container", zone.subtitle ? { subtitle: zone.subtitle } : {});
  for (const card of scene.cards) {
    let categoryRef: EntityRef | undefined;
    if (card.tint !== undefined) {
      categoryRef = tintCategoryEntity.get(card.tint);
      if (categoryRef === undefined) {
        throw new Error(`r7-scene: unknown tint ${JSON.stringify(card.tint)} on card ${card.id}`);
      }
    } else if (untintedEntity !== undefined) {
      categoryRef = untintedEntity;
    }
    const body = textOf(card.body);
    // Opt into pale DS card-surface tint only when the scene declares palette.tints.
    // A category on the plain raised surface keeps the default card fill.
    const surfaceTint =
      hasDeclaredTints && categoryRef !== undefined && !plainSurfaceEntities.has(categoryRef) ? true : undefined;
    add(card, "card", body ? { body } : {}, categoryRef, surfaceTint);
  }
  const linkStyleKeys = new Set<string>();
  for (const { id, from, to, label, heads, style } of scene.links) {
    if (style !== undefined && !linkStyles.includes(style)) throw new Error(`r7-scene: unsupported style on ${id}`);
    if (heads !== undefined && heads !== "none" && heads !== "end") throw new Error(`r7-scene: unsupported heads on ${id}`);
    const relation = relationRef("link." + local(id));
    if (relations[relation]) throw new Error(`r7-scene: duplicate link ${id}`);
    const ends = [{ role: "source", occurrence: occ(endpoint(from)) }, { role: "target", occurrence: occ(endpoint(to)) }];
    const value = textOf(label);
    if (value && value.length > 200) throw new Error(`r7-scene: label too long on ${id}`);
    relations[relation] = { id: relation, profile, type: "link",
      attributes: value ? { label: { kind: "text", value } } : {},
      endpoints: ends.map(({ role, occurrence }) => {
        const target = entityOccurrences[occurrence]?.entity;
        if (!target) throw new Error(`r7-scene: unknown endpoint on ${id}`);
        return { role, target };
      }) };
    const strokeStyle = style === "shadow" || style === "dashed" ? "dashed" : "solid";
    const arrowhead = heads === "none" ? "none" : "arrow";
    const emphasis = style === "shadow" || style === "key" || style === "journal" ? ("emphasis" as const) : undefined;
    linkStyleKeys.add(`${strokeStyle}:${arrowhead}:${emphasis ?? "default"}`);
    const occurrence = occurrenceRef("r." + local(id));
    relationOccurrences[occurrence] = { id: occurrence, relation, endpoints: ends,
      strokeStyle, arrowhead, ...(emphasis ? { emphasis } : {}) };
  }

  if (categories.length > 0) {
    const legendEntity = entityRef("legend");
    const legendOcc = occurrenceRef("legend");
    const legendX = Number.isFinite(maxX) ? maxX + LEGEND_GAP : 0;
    const legendY = Number.isFinite(minY) ? minY : 0;
    const maxLabelChars = Math.max(...categories.map(c => [...c.label].length));
    const legendWidth = Math.max(
      LEGEND_MIN_WIDTH,
      Math.ceil(maxLabelChars * LEGEND_CHAR_WIDTH_HEURISTIC + LEGEND_SWATCH_RESERVE + 2 * LEGEND_INSET),
    );
    const keysHeight = categories.length * LEGEND_KEY_HEIGHT + Math.max(0, categories.length - 1) * LEGEND_KEY_GAP;
    // This format maps its connectors to solid and proposed styles. A lone
    // standard style needs no row, while proposed elements get their own row.
    const linkRows = linkStyleKeys.size === 1 && linkStyleKeys.has("solid:arrow:default") ? 0 : linkStyleKeys.size;
    const combinedRowCount = linkRows + Number(hasProposed);
    const combinedExtra = combinedRowCount > 0
      ? LINK_LEGEND_PADDING + combinedRowCount * LINK_LEGEND_ROW_HEIGHT + Math.max(0, combinedRowCount - 1) * LINK_LEGEND_ROW_GAP
      : 0;
    const legendHeight = LEGEND_HEADER_RESERVE + keysHeight + combinedExtra + LEGEND_INSET;

    entities[legendEntity] = {
      id: legendEntity, profile, type: "legend",
      attributes: { name: { kind: "text", value: "Legend" } },
    };
    entries[legendOcc] = { form: "legend", text: { title: "Legend" } };
    entityOccurrences[legendOcc] = {
      id: legendOcc, entity: legendEntity,
      geometry: { x: legendX, y: legendY, width: legendWidth, height: legendHeight },
    };
    legends[legendOcc] = { order: categories.map(c => c.entity) };

    categories.forEach((cat, index) => {
      const keyOcc = occurrenceRef("key." + cat.category);
      entities[cat.entity] = {
        id: cat.entity, profile, type: "legend-key",
        attributes: {
          name: { kind: "text", value: cat.label },
          category: { kind: "text", value: cat.category },
        },
      };
      entries[keyOcc] = { form: "legend-key", text: { title: cat.label } };
      const containment = relationRef("contains-key." + cat.category);
      relations[containment] = {
        id: containment, profile, type: "contains", attributes: {},
        endpoints: [
          { role: "parent", target: legendEntity },
          { role: "child", target: cat.entity },
        ],
      };
      entityOccurrences[keyOcc] = {
        id: keyOcc, entity: cat.entity,
        geometry: {
          x: legendX + LEGEND_INSET,
          y: legendY + LEGEND_HEADER_RESERVE + index * (LEGEND_KEY_HEIGHT + LEGEND_KEY_GAP),
          width: legendWidth - 2 * LEGEND_INSET,
          height: LEGEND_KEY_HEIGHT,
        },
      };
      categoryTokens.push({ legendRef: legendEntity, category: cat.category, token: cat.token });
    });
  }

  const document: SemanticDocument = {
    documentId: documentRef("doc." + local(scene.id)), schemaVersion: CURRENT_SCHEMA_VERSION, revision: 1,
    profileRefs: [profile], entities, relations, ports: {}, resources: {}, extensions: [], typeDefinitions: {},
  };
  const presentation = { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: entries, legends, categoryTokens };
  const view: ViewDocument = {
    viewId: viewRef("view." + local(scene.id)), semanticDocumentId: document.documentId, revision: document.revision,
    entityOccurrences, relationOccurrences, portOccurrences: {}, groups, filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 }, diagram: persistableDiagramPresentation(presentation, true) },
  };
  return { document, view, presentation, authoredGeometry: true as const };
}
