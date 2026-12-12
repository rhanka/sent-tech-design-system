import {
  ARCHIMATE2_PROFILE_ID,
  archimate2Profile,
  createTypeResolver,
  notationForProfile,
  resolveNotationEntity,
  type Entity,
  type EntityRef,
  type NotationV2LayerToken,
  type NotationV2Shape,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import type { LineMeasurer } from "../layout/measure.js";
import { ARCHIMATE_MARK_VIEWBOX, archimateTypeIconPath } from "./archimate-symbols.js";
import { CARD_GEOMETRY, cardLineMeasurer } from "./diagramCardModel.js";
import { escapeErdXml as escapeXml } from "./erd.js";

const geometry = {
  width: 260, minWidth: 220, minHeight: 96, collapsedMinHeight: 84,
  inset: 10, iconSize: 24, foldSize: 32, foldGap: 8,
  titleSize: 22, titleLineHeight: 27.5, detailSize: 16, detailLineHeight: 20,
  headerHeight: 44, tabHeight: 34, tabMinWidth: 120,
  containerPadding: 24, band: 16, dogear: 16, bevel: 10, chamfer: 10, junctionRadius: 10,
  strokeWidth: 2, activeStrokeWidth: 2.5,
} as const;
const g = geometry;

// Base light values from the AN-L3 palette for SVGs without theme CSS.
const colors = {
  business: ["#fef3b5", "#a1840e", "#1e1a05", "#6b5500"],
  application: ["#cfe9fc", "#2b7cb3", "#0b2239", "#165a8a"],
  technology: ["#c9f2c9", "#3d8b40", "#0d2912", "#236126"],
  physical: ["#d6ebd4", "#4a7c59", "#102818", "#2f5d3e"],
  motivation: ["#e5d8fc", "#7050b8", "#201242", "#523694"],
  strategy: ["#f5dec4", "#ac6e2a", "#2b1905", "#825017"],
  implementation: ["#fde0e0", "#b85258", "#331013", "#8a3339"],
  grouping: ["#f8fafc", "#64748b", "#1e293b", "#475569"],
  location: ["#f5e6d8", "#a6632a", "#291708", "#7c471b"],
} as const satisfies Record<Exclude<NotationV2LayerToken, "junction">, readonly string[]>;

const token = (key: string, fallback: string) => `var(--st-component-diagramArchimate-${key}, ${fallback})`;
const notation = notationForProfile(ARCHIMATE2_PROFILE_ID);
const typeResolvers = new WeakMap<SemanticDocument, ReturnType<typeof createTypeResolver>>();
const defaultMeasure = cardLineMeasurer();
const textAttribute = (item: Pick<Entity, "attributes"> | undefined, key: string) => {
  const attribute = item?.attributes[key];
  return attribute?.kind === "text" && attribute.value !== "" ? attribute.value : undefined;
};

function notationForEntity(document: SemanticDocument, entity: Entity) {
  if (entity.profile !== ARCHIMATE2_PROFILE_ID) return undefined;
  const direct = resolveNotationEntity(notation, entity);
  if (direct !== undefined) return direct;
  let resolver = typeResolvers.get(document);
  if (resolver === undefined) {
    resolver = createTypeResolver(document);
    typeResolvers.set(document, resolver);
  }
  const refinement = resolver.resolve(archimate2Profile, entity.type);
  return refinement.ok ? resolveNotationEntity(notation, entity, refinement.resolved.familyType) : undefined;
}

const titleFor = (entity: Entity, operator?: "and" | "or") =>
  operator ? `${operator.toUpperCase()} junction` : textAttribute(entity, "name") ?? entity.id;

export interface ArchimateBoxOptions {
  readonly width?: number;
  /** Minimum outer height for an expanded box, including any space allocated for children. */
  readonly height?: number;
  readonly container?: boolean;
  readonly collapsed?: boolean;
  readonly selected?: boolean;
  readonly childCount?: number;
  readonly subtitle?: string;
  readonly detail?: string;
  readonly measureLines?: LineMeasurer;
}

export interface ArchimateBox {
  readonly shape: NotationV2Shape;
  readonly layer: NotationV2LayerToken;
  readonly icon?: string;
  readonly operator?: "and" | "or";
  readonly title: string;
  readonly titleLines: readonly string[];
  readonly detailLines: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly headerHeight: number;
  readonly tabWidth: number;
  readonly top: number;
  readonly container: boolean;
  readonly collapsed: boolean;
  readonly selected: boolean;
  readonly childCount: number;
}

const topBand = (shape: NotationV2Shape) =>
  shape === "rect-top-band" || shape === "rect-double-band" || shape === "rect-split-band" ? g.band : 0;

const bottomInset = (shape: NotationV2Shape) =>
  shape === "rect-double-band" ? g.band : shape === "rect-wave" ? 12 : 0;

const rightInset = (shape: NotationV2Shape) => shape === "box-3d" ? g.bevel : shape === "rect-dogear" ? g.dogear : 0;

/** Measure notation paint in world units. The host supplies an expanded container's allotted size. */
export function measureArchimateBox(
  document: SemanticDocument,
  id: EntityRef,
  options: ArchimateBoxOptions = {},
): ArchimateBox | undefined {
  const entity = document.entities[id];
  const visual = entity && notationForEntity(document, entity);
  if (!entity || !visual?.shape || !visual.layerToken) return undefined;
  // The drawing specification gives Gap a square dashed box. The notation pin describes a wave.
  const shape = visual.icon === "gap" ? "rect-square" : visual.shape;
  const grouping = shape === "frame-dashed-tab";
  const collapsed = options.collapsed ?? false;
  const container = grouping || collapsed || options.container === true;
  const selected = options.selected ?? false;
  const childCount = options.childCount ?? 0;
  const operator = shape === "circle-junction" ? (visual.variant === "or" ? "or" : "and") : undefined;
  const title = titleFor(entity, operator);
  const base = { shape, layer: visual.layerToken, title, container, collapsed, selected, childCount };
  if (operator) {
    const diameter = 2 * g.junctionRadius;
    return {
      ...base, operator, width: diameter, height: diameter, titleLines: [], detailLines: [],
      headerHeight: 0, tabWidth: 0, top: 0, container: false,
    };
  }

  const expanded = container && !collapsed;
  const header = grouping || expanded;
  const width = Math.max(g.minWidth, options.width ?? g.width);
  const left = expanded && !grouping ? g.containerPadding : g.inset;
  const icon = visual.icon;
  const iconSpace = icon ? g.iconSize + g.foldGap : 0;
  const foldSpace = container ? g.foldSize + g.foldGap : 0;
  const chromeSpace = header ? iconSpace + foldSpace : 0;
  const textWidth = width - left - g.inset - rightInset(shape) - chromeSpace;
  const measure = options.measureLines ?? defaultMeasure;
  const measureText = (text: string, role: "title" | "subtitle" | "detail", fontSize: number) => {
    const baseSize = role === "title" ? CARD_GEOMETRY.title.size : CARD_GEOMETRY.body.size;
    return measure({
      text, role, availableWidth: textWidth * baseSize / fontSize,
      allocatedLines: Number.MAX_SAFE_INTEGER, folded: collapsed,
    });
  };
  const titleMeasure = measureText(title, "title", g.titleSize);
  const detailLines = (["subtitle", "detail"] as const).flatMap(role => {
    const value = options[role] ?? textAttribute(entity, role);
    return value ? measureText(value, role, g.detailSize).lines : [];
  });
  const textHeight = titleMeasure.lines.length * g.titleLineHeight + detailLines.length * g.detailLineHeight;
  const minHeight = collapsed ? g.collapsedMinHeight : g.minHeight;
  const band = topBand(shape);
  const bottom = bottomInset(shape);
  const headPadding = grouping ? 3 : 8;
  const headerHeight = header ? band + Math.max(
    grouping ? g.tabHeight : g.headerHeight,
    textHeight + 2 * headPadding,
  ) : 0;
  const chromeBottom = Math.max(g.inset, band + 4) + (container ? g.foldSize : g.iconSize);
  const minTop = chromeBottom + 4;
  const naturalHeight = grouping
    ? headerHeight + (collapsed ? g.collapsedMinHeight - g.tabHeight : g.containerPadding)
    : expanded
      ? headerHeight + 2 * g.containerPadding + bottom
      : minTop + textHeight + g.inset + bottom;
  const height = Math.max(minHeight, naturalHeight, collapsed ? 0 : options.height ?? 0);
  const top = header
    ? band + Math.max(headPadding, (headerHeight - band - textHeight) / 2)
    : Math.max(minTop, (height - bottom - textHeight) / 2);
  const textWidthUsed = Math.max(titleMeasure.width * g.titleSize / CARD_GEOMETRY.title.size,
    detailLines.length ? textWidth : 0);
  const tabWidth = grouping
    ? Math.min(width, Math.max(g.tabMinWidth, Math.ceil(textWidthUsed + left + chromeSpace + g.inset)))
    : 0;
  return {
    ...base, ...(icon === undefined ? {} : { icon }), width, height,
    titleLines: titleMeasure.lines, detailLines, headerHeight, tabWidth, top,
  };
}

function renderSilhouette(box: ArchimateBox, fill: string, border: string): string {
  const { width: w, height: h, shape, icon, tabWidth, headerHeight } = box;
  const strokeWidth = box.selected ? g.activeStrokeWidth : g.strokeWidth;
  const edge = `stroke="${border}" stroke-width="${strokeWidth}"`;
  const face = `fill="${fill}" ${edge}`;
  const path = (d: string) => `<path d="${d}" ${face}/>`;
  const rule = (d: string) => `<path d="${d}" fill="none" ${edge}/>`;
  const rect = (attrs = "") => `<rect width="${w}" height="${h}" ${face}${attrs}/>`;
  const { band, dogear, bevel: b, chamfer: c } = g;
  switch (shape) {
    case "rect-rounded": return rect(` rx="${icon === "service" ? 18 : 14}"`);
    case "rect-top-band": return rect() + rule(`M0 ${band}H${w}`);
    case "rect-double-band": return rect() + rule(`M0 ${band}H${w}M0 ${h - band}H${w}`);
    case "rect-split-band": return rect() + rule(`M0 ${band}H${w / 2}V0`);
    case "rect-wave": return path(`M0 0H${w}V${h - 8}C${w * 0.75} ${h + 12} ${w * 0.25} ${h - 28} 0 ${h - 8}Z`);
    case "rect-dogear":
      return path(`M0 0H${w - dogear}L${w} ${dogear}V${h}H0Z`) + rule(`M${w - dogear} 0V${dogear}H${w}`);
    case "rect-chamfered":
      return path(`M${c} 0H${w - c}L${w} ${c}V${h - c}L${w - c} ${h}H${c}L0 ${h - c}V${c}Z`);
    case "box-3d":
      return path(`M0 ${b}L${b} 0H${w}V${h - b}L${w - b} ${h}H0Z`) + rule(`M0 ${b}H${w - b}L${w} 0M${w - b} ${b}V${h}`);
    case "frame-dashed-tab": {
      const tabStroke = box.collapsed ? strokeWidth : g.activeStrokeWidth;
      return rect(' stroke-dasharray="8 5"') +
        `<rect width="${tabWidth}" height="${headerHeight}" fill="${token("groupingTabFill", "#e2e8f0")}" stroke="${border}" stroke-width="${tabStroke}"/>`;
    }
    case "rect-square": return rect(icon === "gap" ? ' stroke-dasharray="6 4"' : "");
    case "circle-junction": return "";
  }
}

/** Render a translate-ready SVG group, with theme fallbacks in presentation attributes. */
export function renderArchimateNodeSvg(box: ArchimateBox): string {
  const { shape, layer, width, title, headerHeight, tabWidth, collapsed } = box;
  const root = `<g class="st-diagramArchimateNode" data-archimate-shape="${shape}" data-archimate-layer="${layer}" data-archimate-state="${collapsed ? "collapsed" : "expanded"}">`;
  const accessibleTitle = `<title>${escapeXml(title)}</title>`;
  if (layer === "junction") {
    const r = g.junctionRadius;
    const ink = token("junctionBorder", "#0f172a");
    const circle = box.operator === "or"
      ? `fill="${token("junctionFill", "#ffffff")}" stroke="${ink}" stroke-width="2.5"`
      : `fill="${ink}"`;
    return `${root}${accessibleTitle}<circle cx="${r}" cy="${r}" r="${r}" ${circle}/></g>`;
  }

  const [fill, border, ink, iconInk] = colors[layer];
  const paint = token(`${layer}Fill`, fill);
  const outline = token(`${layer}Border`, border);
  const foreground = token(`${layer}Text`, ink);
  const grouping = shape === "frame-dashed-tab";
  const mainWidth = width - (shape === "box-3d" ? g.bevel : 0);
  let svg = renderSilhouette(box, paint, outline);
  if (headerHeight > 0 && !grouping) {
    svg += `<path d="M0 ${headerHeight}H${mainWidth}" fill="none" stroke="${outline}" stroke-width="${g.activeStrokeWidth}"/>`;
  }

  const markRight = (grouping ? tabWidth : width - rightInset(shape)) - g.inset;
  const markTop = Math.max(g.inset, topBand(shape) + 4);
  const path = box.icon ? archimateTypeIconPath(box.icon) : undefined;
  if (path && box.icon) {
    svg += `<svg data-archimate-icon="${escapeXml(box.icon)}" x="${markRight - g.iconSize}" y="${markTop}" width="${g.iconSize}" height="${g.iconSize}" viewBox="${ARCHIMATE_MARK_VIEWBOX}" aria-hidden="true"><path d="${path}" fill="none" stroke="${token(`${layer}Icon`, iconInk)}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (box.container) {
    const x = markRight - (path ? g.iconSize + g.foldGap : 0) - g.foldSize / 2;
    const y = grouping ? headerHeight / 2 : markTop + g.foldSize / 2;
    const d = `M${x - 6} ${y}h12${collapsed ? `M${x} ${y - 6}v12` : ""}`;
    svg += `<path data-archimate-fold-indicator="${collapsed ? "expand" : "collapse"}" d="${d}" fill="none" stroke="${foreground}" stroke-width="2" aria-hidden="true"/>`;
  }

  const textX = headerHeight > 0 ? (grouping ? g.inset : g.containerPadding) : mainWidth / 2;
  const anchor = headerHeight > 0 ? "start" : "middle";
  const label = (line: string, y: number, size: number, weight: number, opacity = 1) =>
    `<text x="${textX}" y="${y}" font-size="${size}" font-weight="${weight}" fill-opacity="${opacity}">${escapeXml(line)}</text>`;
  const titles = box.titleLines.map((line, index) => label(line, box.top + g.titleSize + index * g.titleLineHeight, g.titleSize, 600));
  const detailTop = box.top + box.titleLines.length * g.titleLineHeight;
  const details = box.detailLines.map((line, index) => label(line, detailTop + g.detailSize + index * g.detailLineHeight, g.detailSize, 400, 0.8));
  let count = "";
  if (grouping && collapsed && box.childCount > 0) {
    const badge = `+${box.childCount}`;
    const badgeWidth = Math.max(32, badge.length * 10 + 12);
    const badgeX = g.inset;
    const badgeY = headerHeight + 12;
    count = `<rect x="${badgeX}" y="${badgeY}" width="${badgeWidth}" height="24" rx="12" fill="${token("groupingTabFill", "#e2e8f0")}"/>` +
      `<text x="${badgeX + badgeWidth / 2}" y="${badgeY + 18}" text-anchor="middle" font-size="${g.detailSize}" font-weight="600">${badge}</text>`;
  }
  return `${root}${accessibleTitle}${svg}<g text-anchor="${anchor}" font-family="${token("fontFamily", "var(--st-font-sans, sans-serif)")}" fill="${foreground}">${titles.join("")}${details.join("")}${count}</g></g>`;
}

const byId = (left: { id: string }, right: { id: string }) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0;

/** Accessible semantic fallback, including elements and relationships inside folded containers. */
export function renderArchimateTable(document: SemanticDocument): string {
  const e = escapeXml;
  const endpointName = (target: string) => {
    const entity = document.entities[target];
    if (entity) {
      const visual = notationForEntity(document, entity);
      const operator = visual?.variant === "and" || visual?.variant === "or" ? visual.variant : undefined;
      return titleFor(entity, operator);
    }
    const relation = document.relations[target];
    return textAttribute(relation, "name") ?? textAttribute(relation, "label") ?? target;
  };
  const elements = Object.values(document.entities).sort(byId).flatMap(entity => {
    const visual = notationForEntity(document, entity);
    if (!visual?.shape || !visual.layerToken) return [];
    return `<tr><th scope="row">${e(endpointName(entity.id))}</th><td>${e(entity.type)}</td><td>${e(visual.layerToken)}</td></tr>`;
  }).join("");
  const relationships = Object.values(document.relations).filter(relation => relation.profile === ARCHIMATE2_PROFILE_ID)
    .sort(byId).map(relation => {
      const endpoint = (role: string, alternate: string) =>
        endpointName((relation.endpoints.find(end => end.role === role || end.role === alternate))?.target ?? "");
      const note = [textAttribute(relation, "label") ?? textAttribute(relation, "name"), textAttribute(relation, "strength")]
        .filter(Boolean).join(" · ");
      return `<tr><th scope="row">${e(relation.type)}</th><td>${e(endpoint("source", "parent"))}</td><td>${e(endpoint("target", "child"))}</td><td>${e(note)}</td></tr>`;
    }).join("");
  return '<details class="st-diagramArchimateTable"><summary>ArchiMate elements and relationships</summary>' +
    '<table><caption>Elements</caption><thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Layer</th></tr></thead>' +
    `<tbody>${elements}</tbody></table>` +
    '<table><caption>Relationships</caption><thead><tr><th scope="col">Type</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Label</th></tr></thead>' +
    `<tbody>${relationships}</tbody></table></details>`;
}

/** What the notation says about one archimate@2 entity: silhouette, layer and corner icon. */
export interface ArchimateVisual {
  readonly shape: NotationV2Shape;
  readonly layer: Exclude<NotationV2LayerToken, "junction">;
  readonly icon?: string;
  readonly grouping: boolean;
  readonly operator?: "and" | "or";
}

/** Notation lookup shared by the legacy box and the Sparx-faithful scene painter. */
export function archimateVisualOf(document: SemanticDocument, entity: Entity): ArchimateVisual | undefined {
  const visual = notationForEntity(document, entity);
  if (!visual?.shape || !visual.layerToken) return undefined;
  // The drawing specification gives Gap a square dashed box. The notation pin describes a wave.
  const shape = visual.icon === "gap" ? "rect-square" : visual.shape;
  const operator = shape === "circle-junction" ? (visual.variant === "or" ? "or" : "and") : undefined;
  return {
    shape,
    layer: visual.layerToken as Exclude<NotationV2LayerToken, "junction">,
    ...(visual.icon === undefined ? {} : { icon: visual.icon }),
    grouping: shape === "frame-dashed-tab",
    ...(operator === undefined ? {} : { operator }),
  };
}

/** The four layer paints (fill, border, ink, icon ink) as theme tokens with the base hues as fallback. */
export function archimateLayerPaint(layer: Exclude<NotationV2LayerToken, "junction">) {
  const [fill, border, ink, iconInk] = colors[layer];
  return {
    fill: token(`${layer}Fill`, fill),
    border: token(`${layer}Border`, border),
    ink: token(`${layer}Text`, ink),
    icon: token(`${layer}Icon`, iconInk),
  };
}

/** A diagramArchimate token reference with its fallback, for painters outside this module. */
export const archimateToken = token;
