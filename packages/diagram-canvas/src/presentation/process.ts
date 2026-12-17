import {
  DATAFLOW_PROFILE_ID,
  notationForProfile,
  PROCESS_PROFILE_ID,
  resolveNotationEntity,
  type Entity,
  type EntityRef,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import type { LineMeasurer } from "../layout/measure.js";
import {
  computeProcessStepNumbers,
  measureProcessCardBox,
  measureProcessStepBox,
  PROCESS_BOX_BOUNDS,
  PROCESS_CARD_BOUNDS,
  PROCESS_LAYOUT_SPACING,
} from "../layout/process.js";

export const PROCESS_BOX_GEOMETRY = {
  ...PROCESS_BOX_BOUNDS,
  ...PROCESS_CARD_BOUNDS,
  laneHeaderSize: PROCESS_LAYOUT_SPACING.laneHeaderSize,
  /**
   * Corner number size and inset (a plain number in the card corner, never a
   * pill). 12 px is the smallest size that still renders at or above the 9 px
   * readable floor once a phone column scales the drawing (0.75 x 12 = 9).
   */
  numberSize: 12,
  numberInset: 8,
} as const;

export type ProcessBoxVariant =
  | "task"
  | "start"
  | "end"
  | "decision"
  | "subprocess"
  | "lane"
  | "source"
  | "transform"
  | "store"
  | "sink"
  | "document";

export interface ProcessBoxModel {
  readonly kind: "flow-node" | "lane";
  readonly variant: ProcessBoxVariant;
  readonly title: string;
  readonly titleLines: readonly string[];
  readonly subtitle?: string;
  readonly subtitleLines: readonly string[];
  readonly stepNumber?: string;
  readonly category?: string;
  readonly categoryFill?: string;
  readonly categoryStroke?: string;
  /**
   * Card background, present only when the view declares the category palette
   * (option B). Absent means the neutral raised surface.
   */
  readonly tintFill?: string;
  readonly width: number;
  readonly height: number;
  readonly direction: "left-to-right" | "top-to-bottom";
  readonly bandIndex?: number;
}

const CATEGORY_FALLBACKS = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7"] as const;

/** Card surface every tint is mixed into; the same token the neutral card paints. */
const CARD_SURFACE = "var(--st-semantic-surface-raised, #ffffff)";

/**
 * Fill & stroke swatch for one `process@1` step category.
 *
 * `tint` is the card background the profile paints **only** when the view
 * declares a palette for the category (`categoryTokens`, or the figure
 * `palette`) — option B of the owner's decision: a role colour the view asks
 * for tints the step card, a colour the engine invents does not.
 */
export interface ProcessCategorySwatch {
  readonly fill: string;
  readonly stroke: string;
  /**
   * Card background, built from the role colour. Optional: a host that only
   * knows the frame (`{ fill, stroke }`) stays valid, and its card then keeps
   * the neutral raised surface instead of a tint.
   */
  readonly tint?: string;
  /**
   * True when `tint` comes from a palette the view declared. Optional and
   * false by default: an undeclared swatch never tints a card.
   */
  readonly declared?: boolean;
}

/** Card tint for a category accent: 14 % of the role colour over the card surface. */
export function processCardTint(accent: string): string {
  return `color-mix(in srgb, ${accent} 14%, ${CARD_SURFACE})`;
}

/**
 * Ordered fallback slot for one `process@1` category. Slots map 1:1 onto the
 * `st-semantic-data-category*` tokens while the palette lasts; beyond the
 * palette a deterministic golden-angle hue keeps every extra slot distinct.
 * A fallback slot is never `declared`: it colours the frame, never the surface.
 */
export function processCategorySlotSwatch(slot: number): ProcessCategorySwatch {
  const index = Number.isFinite(slot) ? Math.max(0, Math.floor(slot)) : 0;
  if (index < CATEGORY_FALLBACKS.length) {
    const fallback = CATEGORY_FALLBACKS[index]!;
    const stroke = `var(--st-semantic-data-category${index + 1}, ${fallback})`;
    return { fill: stroke, stroke, tint: processCardTint(stroke), declared: false };
  }
  const hue = (index * 137.508) % 360;
  const fallback = `hsl(${hue.toFixed(1)} 55% 55%)`;
  const stroke = `var(--st-semantic-data-category${index + 1}, ${fallback})`;
  return { fill: stroke, stroke, tint: processCardTint(stroke), declared: false };
}

/** Swatch of a category the view declares, through `categoryTokens` or `palette`. */
export function declaredProcessCategorySwatch(paint: {
  readonly swatchFill: string;
  readonly accent: string;
}): ProcessCategorySwatch {
  return {
    fill: paint.swatchFill,
    stroke: paint.accent,
    tint: processCardTint(paint.swatchFill),
    declared: true,
  };
}

/**
 * Deterministic per-diagram category assignment. Categories are deduplicated
 * in first-seen order and take the ordered fallback slots, so two roles of
 * one diagram never share a colour while the palette lasts. Entries of the
 * configurable category palette (`categoryTokens`) win when present.
 */
export function assignProcessCategorySwatches(
  categories: readonly string[],
  configured?: ReadonlyMap<string, ProcessCategorySwatch>,
): ReadonlyMap<string, ProcessCategorySwatch> {
  const assigned = new Map<string, ProcessCategorySwatch>();
  let slot = 0;
  for (const category of categories) {
    if (assigned.has(category)) continue;
    const override = configured?.get(category);
    if (override !== undefined) {
      assigned.set(category, override);
      continue;
    }
    assigned.set(category, processCategorySlotSwatch(slot));
    slot += 1;
  }
  return assigned;
}

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

export const escapeProcessXml = (value: string): string =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function textAttr(entityOrRel: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = entityOrRel.attributes[key];
  return attr !== undefined && attr.kind === "text" && attr.value !== "" ? attr.value : undefined;
}

function enumAttr(entityOrRel: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = entityOrRel.attributes[key];
  return attr !== undefined && attr.kind === "enum" ? attr.value : undefined;
}

/**
 * Measure a process box or swimlane using the resolved `diagram-notation@1`
 * role and variant from `@sentropic/diagram-core`.
 */
export function measureProcessBox(
  document: SemanticDocument,
  entityId: EntityRef,
  options: {
    readonly width?: number;
    readonly height?: number;
    readonly stepNumber?: string;
    /**
     * When `false`, the box carries no step number at all: neither the one the
     * caller passes nor the authored `stepNumber` attribute. Defaults to `true`,
     * so a caller that never opts out keeps the corner number it asked for.
     */
    readonly numbered?: boolean;
    readonly direction?: "left-to-right" | "top-to-bottom";
    readonly bandIndex?: number;
    readonly measureLines?: LineMeasurer;
    readonly categorySwatches?: ReadonlyMap<string, ProcessCategorySwatch>;
  } = {},
): ProcessBoxModel {
  const entity = document.entities[entityId];
  const title = (entity ? textAttr(entity, "name") : undefined) ?? entityId;
  const subtitle = entity
    ? (textAttr(entity, "subtitle") ??
      (entity.profile === DATAFLOW_PROFILE_ID ? textAttr(entity, "format") : undefined))
    : undefined;
  const direction = options.direction ?? "left-to-right";

  const notationBlock = entity ? notationForProfile(entity.profile) : notationForProfile(PROCESS_PROFILE_ID);
  const resolved = entity && notationBlock ? resolveNotationEntity(notationBlock, entity) : undefined;

  if (resolved?.role === "lane" || entity?.type === "lane") {
    return {
      kind: "lane",
      variant: "lane",
      title,
      titleLines: [title],
      subtitleLines: [],
      width: options.width ?? PROCESS_BOX_GEOMETRY.minWidth,
      height: options.height ?? PROCESS_BOX_GEOMETRY.minHeight,
      direction,
      ...(options.bandIndex === undefined ? {} : { bandIndex: options.bandIndex }),
    };
  }

  const dataflowKind = entity?.profile === DATAFLOW_PROFILE_ID ? enumAttr(entity, "kind") : undefined;
  const variant: ProcessBoxVariant =
    dataflowKind === "source" ||
    dataflowKind === "transform" ||
    dataflowKind === "store" ||
    dataflowKind === "sink" ||
    dataflowKind === "document"
      ? dataflowKind
      : entity?.profile === DATAFLOW_PROFILE_ID
        ? "transform"
        : resolved?.variant === "start" ||
            resolved?.variant === "end" ||
            resolved?.variant === "decision" ||
            resolved?.variant === "subprocess"
          ? resolved.variant
          : "task";

  // `numbered: false` is the host saying no step number at all, so the authored
  // `stepNumber` attribute is suppressed with it: a flow the author unnumbered
  // must not resurrect the numbers the extension removed.
  const stepNumber =
    options.numbered === false
      ? undefined
      : (options.stepNumber ?? (entity ? textAttr(entity, "stepNumber") : undefined));
  const category = entity ? textAttr(entity, "category") : undefined;
  const swatch =
    category === undefined ? undefined : (options.categorySwatches?.get(category) ?? processCategorySlotSwatch(0));
  const card = entity?.profile !== DATAFLOW_PROFILE_ID;
  // The card wraps its text against the width it actually gets: a caller that
  // pins a narrower rect (a scene layout rect, a saved view geometry) must not
  // inherit lines measured for the natural card, or the line paints past the
  // text column of the snapped one.
  const measured = card
    ? measureProcessCardBox(title, subtitle, options.measureLines, options.width)
    : measureProcessStepBox(title, subtitle, false, options.measureLines);
  // A `process@1` step card is 16:9 whatever the caller hands in: the width
  // decides, the height follows, and a width outside `PROCESS_CARD_BOUNDS` snaps
  // into it instead of leaving a fractional ratio. `dataflow@1` lineage nodes
  // keep their shaped, text-driven box.
  const width = card ? measured.width : (options.width ?? measured.width);
  const height = card ? measured.height : (options.height ?? measured.height);

  return {
    kind: "flow-node",
    variant,
    title,
    titleLines: measured.titleLines,
    ...(subtitle === undefined ? {} : { subtitle }),
    subtitleLines: measured.subtitleLines,
    ...(stepNumber === undefined ? {} : { stepNumber }),
    ...(category === undefined ? {} : { category }),
    ...(swatch === undefined
      ? {}
      : {
          categoryFill: swatch.fill,
          categoryStroke: swatch.stroke,
          ...(swatch.declared === true && swatch.tint !== undefined ? { tintFill: swatch.tint } : {}),
        }),
    width,
    height,
    direction,
  };
}

/**
 * Left edge of the painted step outline at a given height, in card coordinates.
 *
 * The corner number has to stay right of it or it crosses the outline: a
 * capsule (`start`/`end`) has no corner at all, a `decision` chamfers its
 * top-left away, a `source` slants its whole left side and a `store` rounds its
 * rim. Every other variant keeps the square corner at `x = 1`.
 */
function processShapeLeftEdge(variant: ProcessBoxVariant, width: number, height: number, y: number): number {
  switch (variant) {
    case "start":
    case "end": {
      // Half-disc cap: the outline is `cy - sqrt(r² - dy²)` from the midline.
      const radius = Math.max(10, (height - 2) / 2);
      const dy = Math.min(Math.abs(y - height / 2), radius);
      return height / 2 - Math.sqrt(Math.max(0, radius * radius - dy * dy));
    }
    case "decision": {
      const chamfer = Math.min(18, Math.round(height * 0.3));
      const apex = height / 2;
      return y >= apex ? 1 : 1 + ((chamfer - 1) * (apex - y)) / (apex - 1);
    }
    case "source": {
      const slant = Math.min(14, Math.round(width * 0.12));
      return 1 + (slant * (height - 1 - y)) / (height - 2);
    }
    case "store": {
      const rimRy = Math.min(7, Math.max(4, Math.round(height * 0.12)));
      const rimCy = 1 + rimRy;
      // Below the rim the body rectangle owns the left edge; only the band above
      // it is bounded by the ellipse.
      if (y >= rimCy) return 1;
      const dy = Math.abs(y - rimCy);
      return dy >= rimRy ? 1 : width / 2 - ((width - 2) / 2) * Math.sqrt(1 - (dy / rimRy) ** 2);
    }
    default:
      return 1;
  }
}

/**
 * Top-left corner of the corner-number text box, per variant.
 *
 * A square-cornered outline gets the plain `numberInset`; a shaped one pushes
 * the number right until the whole box clears its own edge, so the number can
 * never paint across a capsule cap, a decision chamfer, a source slant or a
 * store rim. The inset is measured at the top, bottom and middle of the em box,
 * so the widest intrusion of the outline over the number wins.
 */
export function processNumberInset(
  variant: ProcessBoxVariant,
  width: number,
  height: number,
): { readonly x: number; readonly y: number } {
  const g = PROCESS_BOX_GEOMETRY;
  const emTop = g.numberInset;
  const emBottom = g.numberInset + g.numberSize;
  const leftEdge = Math.max(
    processShapeLeftEdge(variant, width, height, emTop),
    processShapeLeftEdge(variant, width, height, emBottom),
    processShapeLeftEdge(variant, width, height, (emTop + emBottom) / 2),
  );
  // `numberInset - 1` keeps the clearance a square corner had (`x = 1 + 7 = 8`).
  return { x: Math.ceil(leftEdge + g.numberInset - 1), y: emTop };
}

/**
 * Render one simple-box process step or swimlane band as pure, CSP-safe SVG.
 * Zero component icons, zero accent bars, zero fold buttons.
 */
export function renderProcessBoxSvg(box: ProcessBoxModel): string {
  const g = PROCESS_BOX_GEOMETRY;
  const w = box.width;
  const h = box.height;

  if (box.kind === "lane") {
    const surface =
      (box.bandIndex ?? 0) % 2 === 1
        ? "var(--st-component-diagramZone-surface2, #f8fafc)"
        : "var(--st-component-diagramZone-surface1, #ffffff)";
    const border = "var(--st-semantic-border-subtle, #cbd5e1)";
    const textFill = "var(--st-semantic-text-secondary, #475569)";
    const header = g.laneHeaderSize;
    const divider =
      box.direction === "left-to-right"
        ? `<path d="M${header} 0V${h}" stroke="${border}" stroke-width="1"/>`
        : `<path d="M0 ${header}H${w}" stroke="${border}" stroke-width="1"/>`;
    const label =
      box.direction === "left-to-right"
        ? `<text x="${header / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ${header / 2} ${h / 2})" font-size="12" font-weight="600" fill="${textFill}">${escapeProcessXml(box.title)}</text>`
        : `<text x="${w / 2}" y="${header / 2}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="600" fill="${textFill}">${escapeProcessXml(box.title)}</text>`;
    return `<g class="st-diagramProcessLane" data-process-lane="${escapeProcessXml(box.title)}"><rect x="0.5" y="0.5" width="${Math.max(1, w - 1)}" height="${Math.max(1, h - 1)}" rx="6" fill="${surface}" stroke="${border}" stroke-width="1"/>${divider}${label}</g>`;
  }

  const tinted = box.tintFill !== undefined;
  const fill = box.tintFill ?? CARD_SURFACE;
  const stroke = box.categoryStroke ?? "var(--st-semantic-border-strong, #64748b)";
  const ink = "var(--st-semantic-text-primary, #172033)";
  const muted = "var(--st-semantic-text-secondary, #475569)";
  // The corner number borrows the role colour when there is one, and never
  // carries a pill: the card surface stays a single flat plane.
  const numberInk = box.categoryStroke ?? muted;
  const categoryAttr = box.category === undefined ? "" : ` data-process-category="${escapeProcessXml(box.category)}"`;
  const surfaceAttr = ` data-process-surface="${tinted ? "tint" : "neutral"}"`;

  let shapeSvg = "";
  if (box.variant === "start" || box.variant === "end") {
    const rx = Math.max(10, (h - 2) / 2);
    const strokeWidth = box.variant === "end" ? 2.5 : 1.5;
    shapeSvg = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
  } else if (box.variant === "decision") {
    const chamfer = Math.min(18, Math.round(h * 0.3));
    const pts = `${chamfer},1 ${w - chamfer},1 ${w - 1},${h / 2} ${w - chamfer},${h - 1} ${chamfer},${h - 1} 1,${h / 2}`;
    shapeSvg = `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>`;
  } else if (box.variant === "subprocess") {
    shapeSvg =
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${g.cornerRadius}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
      `<rect x="5" y="5" width="${Math.max(1, w - 10)}" height="${Math.max(1, h - 10)}" rx="${Math.max(4, g.cornerRadius - 3)}" fill="none" stroke="${stroke}" stroke-width="1"/>`;
  } else if (box.variant === "store") {
    const rimRy = Math.min(7, Math.max(4, Math.round(h * 0.12)));
    const rimCy = 1 + rimRy;
    shapeSvg =
      `<rect x="1" y="${rimCy}" width="${w - 2}" height="${Math.max(1, h - rimCy - 1)}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
      `<ellipse cx="${w / 2}" cy="${rimCy}" rx="${(w - 2) / 2}" ry="${rimRy}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
  } else if (box.variant === "document") {
    const fold = Math.min(14, Math.round(Math.min(w, h) * 0.25));
    shapeSvg =
      `<path d="M1 1H${w - 1 - fold}L${w - 1} ${1 + fold}V${h - 1}H1Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>` +
      `<path d="M${w - 1 - fold} 1V${1 + fold}H${w - 1}" fill="var(--st-semantic-surface-subtle, #f1f5f9)" stroke="${stroke}" stroke-width="1" stroke-linejoin="round" data-dataflow-fold=""/>`;
  } else if (box.variant === "source" || box.variant === "sink") {
    const slant = Math.min(14, Math.round(w * 0.12));
    const pts =
      box.variant === "source"
        ? `${1 + slant},1 ${w - 1},1 ${w - 1 - slant},${h - 1} 1,${h - 1}`
        : `1,1 ${w - 1 - slant},1 ${w - 1},${h - 1} ${1 + slant},${h - 1}`;
    shapeSvg = `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>`;
  } else if (box.variant === "transform") {
    shapeSvg = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${g.cornerRadius}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
  } else {
    shapeSvg = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${g.cornerRadius}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
  }

  const numberInset = processNumberInset(box.variant, w, h);
  const numberSvg =
    box.stepNumber === undefined
      ? ""
      : `<text x="${numberInset.x}" y="${numberInset.y + g.numberSize}" font-size="${g.numberSize}" font-weight="700" fill="${numberInk}" data-process-step-badge="">${escapeProcessXml(box.stepNumber)}</text>`;

  const titleLines = box.titleLines.length > 0 ? box.titleLines : [box.title];
  const subLines = box.subtitleLines;
  const totalTextHeight =
    titleLines.length * g.titleLineHeight + (subLines.length > 0 ? 2 + subLines.length * g.subtitleLineHeight : 0);
  const blockTop = (h - totalTextHeight) / 2;

  // The block is centred in the whole card: the corner number sits in the
  // corner band above it and never pushes the title sideways.
  const textX = w / 2;

  let textSvg = "";
  titleLines.forEach((line, idx) => {
    const baseline = Math.round((blockTop + idx * g.titleLineHeight + g.titleSize) * 100) / 100;
    textSvg += `<text x="${textX}" y="${baseline}" text-anchor="middle" font-size="${g.titleSize}" font-weight="600" fill="${ink}">${escapeProcessXml(line)}</text>`;
  });
  subLines.forEach((line, idx) => {
    const baseline =
      Math.round((blockTop + titleLines.length * g.titleLineHeight + 2 + idx * g.subtitleLineHeight + g.subtitleSize) * 100) / 100;
    textSvg += `<text x="${textX}" y="${baseline}" text-anchor="middle" font-size="${g.subtitleSize}" font-weight="400" fill="${muted}">${escapeProcessXml(line)}</text>`;
  });

  return `<g class="st-diagramProcessBox" data-process-variant="${escapeProcessXml(box.variant)}"${categoryAttr}${surfaceAttr}><title>${escapeProcessXml(box.title)}</title>${shapeSvg}${numberSvg}${textSvg}</g>`;
}

/**
 * The whole card, SVG element included: one painter shared by the Svelte host,
 * the Vue host and the static dossiers, so the 16:9 process card cannot drift
 * between them.
 */
export function renderProcessCardSvg(box: ProcessBoxModel): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramProcessCard" aria-hidden="true" width="100%" height="100%"` +
    ` viewBox="0 0 ${box.width} ${box.height}" style="font-family:var(--st-font-sans, Inter, system-ui, sans-serif)">${renderProcessBoxSvg(box)}</svg>`
  );
}

/** Accessible HTML step table fallback shared by static SVG dossiers and framework hosts. */
export function renderProcessTable(document: SemanticDocument): string {
  const e = escapeProcessXml;
  const entities = Object.values(document.entities).sort((a, b) => byCodeUnit(a.id, b.id));
  const steps = entities.filter((entity) => entity.type === "step");
  const stepNumbers = computeProcessStepNumbers(document, steps);

  const laneByStep = new Map<string, string>();
  const transitionsBySource = new Map<string, { readonly targetName: string; readonly label?: string; readonly kind?: string }[]>();

  for (const relation of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (relation.type === "inLane") {
      const laneId = relation.endpoints.find((ep) => ep.role === "lane")?.target;
      const stepId = relation.endpoints.find((ep) => ep.role === "step")?.target;
      if (laneId !== undefined && stepId !== undefined) {
        const lane = document.entities[laneId];
        laneByStep.set(stepId, (lane ? textAttr(lane, "name") : undefined) ?? laneId);
      }
      continue;
    }
    if (relation.type === "transition") {
      const sourceId = relation.endpoints.find((ep) => ep.role === "source")?.target;
      const targetId = relation.endpoints.find((ep) => ep.role === "target")?.target;
      if (sourceId !== undefined && targetId !== undefined) {
        const target = document.entities[targetId];
        const targetName = (target ? textAttr(target, "name") : undefined) ?? targetId;
        const label = textAttr(relation, "label");
        const kindAttr = relation.attributes["kind"];
        const kind = kindAttr?.kind === "enum" && kindAttr.value !== "normal" ? kindAttr.value : undefined;
        const list = transitionsBySource.get(sourceId) ?? [];
        list.push({ targetName, ...(label === undefined ? {} : { label }), ...(kind === undefined ? {} : { kind }) });
        transitionsBySource.set(sourceId, list);
      }
    }
  }

  const orderedSteps = [...steps].sort((a, b) => {
    const na = stepNumbers.get(a.id) ?? "";
    const nb = stepNumbers.get(b.id) ?? "";
    const pa = Number.parseInt(na, 10);
    const pb = Number.parseInt(nb, 10);
    if (Number.isFinite(pa) && Number.isFinite(pb) && pa !== pb) return pa - pb;
    return byCodeUnit(na, nb) || byCodeUnit(a.id, b.id);
  });

  let rows = "";
  for (const step of orderedSteps) {
    const num = stepNumbers.get(step.id) ?? "—";
    const laneName = laneByStep.get(step.id) ?? "—";
    const name = textAttr(step, "name") ?? step.id;
    const subtitle = textAttr(step, "subtitle");
    const action = subtitle ? `${name} (${subtitle})` : name;
    const outgoing = transitionsBySource.get(step.id) ?? [];
    const nextText =
      outgoing.length === 0
        ? "—"
        : outgoing
            .map((t) => {
              const cond = [t.label, t.kind].filter(Boolean).join(", ");
              return cond ? `${t.targetName} [${cond}]` : t.targetName;
            })
            .join("; ");
    rows += `<tr data-process-table-step="${e(step.id)}"><td>${e(num)}</td><td>${e(laneName)}</td><th scope="row">${e(action)}</th><td>${e(nextText)}</td></tr>`;
  }

  return (
    `<details class="st-diagramProcessTable"><summary>Process steps and transitions</summary>` +
    `<table><caption>Process flow</caption><thead><tr><th scope="col">Step</th><th scope="col">Lane</th><th scope="col">Action</th><th scope="col">Next / Condition</th></tr></thead><tbody>${rows}</tbody></table>` +
    `</details>`
  );
}

/** Accessible lineage table fallback for `dataflow@1` documents. */
export function renderDataFlowTable(document: SemanticDocument): string {
  const e = escapeProcessXml;
  const nameOf = (id: string): string => {
    const entity = document.entities[id];
    return (entity ? textAttr(entity, "name") : undefined) ?? id;
  };

  const stageByNode = new Map<string, string>();
  for (const relation of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (relation.type !== "inStage") continue;
    const stageEnd = relation.endpoints.find((ep) => ep.role === "stage" || ep.role === "lane")?.target;
    const nodeEnd = relation.endpoints.find((ep) => ep.role === "node" || ep.role === "step")?.target;
    if (stageEnd !== undefined && nodeEnd !== undefined) {
      stageByNode.set(nodeEnd, nameOf(stageEnd));
    }
  }

  let rows = "";
  for (const relation of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (relation.type !== "flow") continue;
    const sourceId = relation.endpoints.find((ep) => ep.role === "source")?.target;
    const targetId = relation.endpoints.find((ep) => ep.role === "target")?.target;
    if (sourceId === undefined || targetId === undefined) continue;
    const label = textAttr(relation, "label");
    const payload = textAttr(relation, "payload");
    const frequency = textAttr(relation, "frequency");
    const kind = enumAttr(relation, "kind");
    const main = label ?? payload ?? "—";
    const detail = label !== undefined && payload !== undefined && payload !== label ? ` — ${payload}` : "";
    const freq = frequency !== undefined ? ` (${frequency})` : "";
    const kindMark = kind !== undefined && kind !== "stream" ? ` [${kind}]` : "";
    const flowText = `${main}${detail}${freq}${kindMark}`;
    const stageName = stageByNode.get(sourceId) ?? "—";
    rows +=
      `<tr data-dataflow-table-node="${e(sourceId)}"><td>${e(stageName)}</td>` +
      `<th scope="row">${e(nameOf(sourceId))}</th><td>${e(flowText)}</td><td>${e(nameOf(targetId))}</td></tr>`;
  }

  return (
    `<details class="st-diagramDataFlowTable"><summary>Data flows and lineage</summary>` +
    `<table><caption>Data flow</caption><thead><tr><th scope="col">Stage</th><th scope="col">Source</th><th scope="col">Flow / Payload</th><th scope="col">Target</th></tr></thead><tbody>${rows}</tbody></table>` +
    `</details>`
  );
}
