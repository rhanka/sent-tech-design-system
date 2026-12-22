import {
  formatStateTransitionLabel,
  notationForProfile,
  resolveNotationEntity,
  STATE_PROFILE_ID,
  type Entity,
  type EntityRef,
  type Relation,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import type { LineMeasurer } from "../layout/measure.js";
import { LIFECYCLE_GEOMETRY, measureStateBox } from "../layout/lifecycle.js";

/** Painted geometry of the lifecycle primitives, shared with the hosts. */
export const STATE_BOX_GEOMETRY = {
  initialSize: LIFECYCLE_GEOMETRY.initialSize,
  finalOuterSize: LIFECYCLE_GEOMETRY.finalOuterSize,
  finalInnerSize: LIFECYCLE_GEOMETRY.finalInnerSize,
  cornerRadius: LIFECYCLE_GEOMETRY.cornerRadius,
  compositeCornerRadius: LIFECYCLE_GEOMETRY.compositeCornerRadius,
  compositeHeader: LIFECYCLE_GEOMETRY.compositeHeader,
  titleSize: LIFECYCLE_GEOMETRY.titleSize,
  titleLineHeight: LIFECYCLE_GEOMETRY.titleLineHeight,
  descriptionSize: LIFECYCLE_GEOMETRY.descriptionSize,
  descriptionLineHeight: LIFECYCLE_GEOMETRY.descriptionLineHeight,
} as const;

export type StateBoxVariant = "initial" | "normal" | "final" | "composite";

/** One measured lifecycle state, ready for `renderStateBoxSvg`. */
export interface StateBoxModel {
  readonly variant: StateBoxVariant;
  readonly title: string;
  readonly titleLines: readonly string[];
  readonly description?: string;
  readonly descriptionLines: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly direction: "left-to-right" | "top-to-bottom";
}

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const escape = (value: string): string =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function textAttr(owner: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = owner.attributes[key];
  return attr !== undefined && attr.kind === "text" && attr.value !== "" ? attr.value : undefined;
}

function variantOf(entity: Entity): StateBoxVariant {
  const block = notationForProfile(STATE_PROFILE_ID);
  const resolved = block === undefined ? undefined : resolveNotationEntity(block, entity);
  switch (resolved?.variant) {
    case "start":
      return "initial";
    case "end":
      return "final";
    case "subprocess":
      return "composite";
    default:
      return "normal";
  }
}

/** Measure one `state@1` state from its declared `kind`. */
export function measureState(
  document: SemanticDocument,
  entityId: EntityRef,
  options: {
    readonly width?: number;
    readonly height?: number;
    readonly direction?: "left-to-right" | "top-to-bottom";
    readonly measureLines?: LineMeasurer;
  } = {},
): StateBoxModel {
  const entity = document.entities[entityId];
  const variant: StateBoxVariant = entity === undefined ? "normal" : variantOf(entity);
  const title = (entity === undefined ? undefined : textAttr(entity, "name")) ?? entityId;
  const description = entity === undefined ? undefined : textAttr(entity, "description");
  const measured = measureStateBox(title, variant === "initial" ? "start" : variant === "final" ? "end" : variant === "composite" ? "subprocess" : "task", description, options.measureLines);
  return {
    variant,
    title,
    titleLines: measured.titleLines,
    ...(description === undefined ? {} : { description }),
    descriptionLines: measured.descriptionLines,
    width: options.width ?? measured.width,
    height: options.height ?? measured.height,
    direction: options.direction ?? "left-to-right",
  };
}

/**
 * The three lifecycle primitives, as pure CSP-safe SVG: a solid `16 px` disc
 * for `initial`, a `20 px` bullseye for `final`, a pill for `normal` states
 * and a titled frame with a dashed header rule for `composite` regions.
 * A live host asks for the whole `<svg>`, with the font it inherits.
 */
export function renderStateBoxSvg(box: StateBoxModel, options?: { readonly live?: boolean }): string {
  if (options?.live) return `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramStateCard" aria-hidden="true" width="100%" height="100%" viewBox="0 0 ${box.width} ${box.height}" style="font-family:var(--st-font-sans, Inter, system-ui, sans-serif)">${renderStateBoxSvg(box)}</svg>`;
  const g = STATE_BOX_GEOMETRY;
  const w = box.width;
  const h = box.height;
  const ink = "var(--st-semantic-text-primary, #172033)";
  const muted = "var(--st-semantic-text-secondary, #475569)";
  const surface = "var(--st-semantic-surface-raised, #ffffff)";
  const stroke = "var(--st-semantic-border-strong, #64748b)";
  const subtle = "var(--st-semantic-border-subtle, #cbd5e1)";

  if (box.variant === "initial") {
    const r = Math.min(w, h) / 2 - 1;
    return `<g class="st-diagramStatePseudo" data-state-variant="initial"><title>${escape(box.title)}</title><circle cx="${w / 2}" cy="${h / 2}" r="${Math.max(1, r)}" fill="${ink}"/></g>`;
  }

  if (box.variant === "final") {
    const outer = Math.min(w, h) / 2 - 1;
    return (
      `<g class="st-diagramStatePseudo" data-state-variant="final"><title>${escape(box.title)}</title>` +
      `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.max(1, outer)}" fill="${surface}" stroke="${ink}" stroke-width="1.5"/>` +
      `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.max(1, g.finalInnerSize / 2)}" fill="${ink}"/></g>`
    );
  }

  const composite = box.variant === "composite";
  const radius = composite ? g.compositeCornerRadius : Math.max(8, (h - 2) / 2);
  const shape =
    `<rect x="1" y="1" width="${Math.max(1, w - 2)}" height="${Math.max(1, h - 2)}" rx="${radius}" ` +
    `fill="${surface}" stroke="${composite ? subtle : stroke}" stroke-width="${composite ? 1 : 1.5}"` +
    `${composite ? ' stroke-dasharray="6 4"' : ""}/>`;
  const rule = composite
    ? `<path d="M1 ${g.compositeHeader}H${Math.max(1, w - 1)}" stroke="${subtle}" stroke-width="1" stroke-dasharray="6 4"/>`
    : "";

  const titleLines = box.titleLines.length > 0 ? box.titleLines : [box.title];
  const descriptionLines = box.descriptionLines;
  const blockHeight =
    titleLines.length * g.titleLineHeight +
    (descriptionLines.length > 0 ? 2 + descriptionLines.length * g.descriptionLineHeight : 0);
  const blockTop = composite ? g.compositeHeader / 2 - g.titleSize / 2 : (h - blockHeight) / 2;
  let text = "";
  titleLines.forEach((line, index) => {
    const baseline = Math.round((blockTop + index * g.titleLineHeight + g.titleSize) * 100) / 100;
    text += `<text x="${w / 2}" y="${baseline}" text-anchor="middle" font-size="${g.titleSize}" font-weight="600" fill="${ink}">${escape(line)}</text>`;
  });
  descriptionLines.forEach((line, index) => {
    const baseline = Math.round(
      (blockTop + titleLines.length * g.titleLineHeight + 2 + index * g.descriptionLineHeight + g.descriptionSize) * 100,
    ) / 100;
    text += `<text x="${w / 2}" y="${baseline}" text-anchor="middle" font-size="${g.descriptionSize}" fill="${muted}">${escape(line)}</text>`;
  });

  return `<g class="st-diagramStateBox" data-state-variant="${box.variant}"><title>${escape(box.title)}</title>${shape}${rule}${text}</g>`;
}

/**
 * Accessible transition table fallback: `From state | Event / Guard | Action |
 * To state`, one row per declared transition in id order.
 */
export function renderStateTable(document: SemanticDocument): string {
  const nameOf = (id: string): string => {
    const entity = document.entities[id];
    return (entity === undefined ? undefined : textAttr(entity, "name")) ?? id;
  };
  const rows = Object.values(document.relations)
    .filter((relation) => relation.type === "transition")
    .sort((left, right) => byCodeUnit(left.id, right.id))
    .flatMap((relation) => {
      const from = relation.endpoints.find((endpoint) => endpoint.role === "source")?.target;
      const to = relation.endpoints.find((endpoint) => endpoint.role === "target")?.target;
      if (from === undefined || to === undefined) return [];
      const event = textAttr(relation, "event");
      const guard = textAttr(relation, "guard");
      const action = textAttr(relation, "action");
      const kind = relation.attributes["kind"];
      const kindText = kind !== undefined && kind.kind === "enum" && kind.value !== "normal" ? kind.value : undefined;
      const trigger = [
        event ?? "—",
        guard === undefined ? undefined : `[${guard}]`,
        kindText === undefined ? undefined : `(${kindText})`,
      ]
        .filter((part): part is string => part !== undefined)
        .join(" ");
      return [
        `<tr data-state-table-transition="${escape(relation.id)}"><th scope="row">${escape(nameOf(from))}</th>` +
          `<td>${escape(trigger)}</td><td>${escape(action ?? "—")}</td><td>${escape(nameOf(to))}</td></tr>`,
      ];
    });
  return (
    `<details class="st-diagramStateTable"><summary>States and transitions</summary>` +
    `<table><caption>Lifecycle states</caption><thead><tr><th scope="col">From state</th>` +
    `<th scope="col">Event / Guard</th><th scope="col">Action</th><th scope="col">To state</th></tr></thead>` +
    `<tbody>${rows.join("")}</tbody></table></details>`
  );
}

/** Canonical label of one transition, shared with the layout and the table. */
export function stateTransitionLabel(relation: Relation): string | undefined {
  return formatStateTransitionLabel({
    event: textAttr(relation, "event"),
    guard: textAttr(relation, "guard"),
    action: textAttr(relation, "action"),
  });
}
