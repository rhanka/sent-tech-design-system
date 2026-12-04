import { SEQUENCE_PROFILE_ID, type Entity, type SemanticDocument } from "@sentropic/diagram-core";
import {
  SEQUENCE_GEOMETRY as T,
  SEQUENCE_TEXT,
  selfLoopDrop,
  sequenceGeometry,
  type SequenceFrame,
  type SequenceGeometry,
  type SequenceMessageRow,
} from "../layout/sequence.js";
import type { Rect } from "../transform.js";

export type { SequenceGeometry, SequenceFrame, SequenceMessageRow };
export { sequenceGeometry, sequenceMessagePoints } from "../layout/sequence.js";

export const escapeSequenceXml = (value: string): string =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const textOf = (entity: { readonly attributes: Entity["attributes"] }, key: string): string => {
  const attribute = entity.attributes[key];
  return attribute?.kind === "text" ? attribute.value : "";
};

/** `fragment` is authored as a reference to a `fragment` entity, not as text. */
const refOf = (entity: { readonly attributes: Entity["attributes"] }, key: string): string => {
  const attribute = entity.attributes[key];
  return attribute?.kind === "reference" ? attribute.value : "";
};

/** CSS custom properties a host theme may override; the fallbacks keep strict-CSP SVG self-sufficient. */
const INK = "var(--st-component-diagramSequence-text, var(--st-semantic-text-primary, #172033))";
const SUBTLE = "var(--st-semantic-surface-subtle, #f8fafc)";
const BORDER = "var(--st-semantic-border-strong, #64748b)";
const FRAME_STROKE = "var(--st-component-diagramSequence-frameStroke, #475569)";
const LIFELINE_STROKE = "var(--st-component-diagramSequence-lifelineStroke, #94a3b8)";
const ACTIVATION_FILL = "var(--st-component-diagramSequence-activationFill, #e2e8f0)";
const HEADER_FONT = `var(--st-component-diagramSequence-headerFontSize, ${SEQUENCE_TEXT.headerFontSize}px)`;
const LABEL_FONT = `var(--st-component-diagramSequence-labelFontSize, ${SEQUENCE_TEXT.labelFontSize}px)`;
const FRAME_FONT = "var(--st-component-diagramSequence-frameFontSize, 12px)";
const STROKE = `var(--st-component-diagramSequence-strokeWidth, ${T.strokeWidth}px)`;
const LINE_HEIGHT = SEQUENCE_TEXT.lineHeight;

/**
 * Contract `docs/diagram-library/SEQUENCE.md` § Painting rules, mirrored from
 * the r7 connector registry: a solid stroke for both calls and long dashes for
 * a return. Dots are not a third family here.
 */
const CALL_DASH = "stroke-dasharray";

/**
 * Stroke pattern per message kind. Kept as one table so the renderer and the
 * tests read the same three decisions: solid sync, solid async, dashed return.
 */
export const sequenceStroke = (kind: SequenceMessageRow["kind"]): {
  readonly dash: string;
  readonly open: boolean;
} => {
  switch (kind) {
    case "return":
      return { dash: "6 4", open: true };
    case "async":
      return { dash: "", open: true };
    case "sync":
    case "self":
    default:
      return { dash: "", open: false };
  }
};

const dashAttribute = (kind: SequenceMessageRow["kind"]): string => {
  const { dash } = sequenceStroke(kind);
  return dash === "" ? "" : ` ${CALL_DASH}="${dash}"`;
};

/** Open head for async/return, filled head for sync: the r7 registry's two families. */
function headPath(x: number, y: number, direction: 1 | -1, kind: SequenceMessageRow["kind"]): string {
  const base = x - direction * T.markerLength;
  if (sequenceStroke(kind).open) {
    const chevron = `M${x} ${y}L${base} ${y - T.markerHalfWidth}M${x} ${y}L${base} ${y + T.markerHalfWidth}`;
    return `<path d="${chevron}" fill="none" stroke="${INK}" stroke-width="${STROKE}" stroke-linecap="round"/>`;
  }
  // A filled head is one closed triangle: tip, upper base corner, lower base corner.
  const triangle = `M${x} ${y}L${base} ${y - T.markerHalfWidth}L${base} ${y + T.markerHalfWidth}Z`;
  return `<path d="${triangle}" fill="${INK}"/>`;
}

/** Self-message loop, drawn to the east of its lifeline and back to its own row. */
function selfPath(row: SequenceMessageRow): string {
  const reach = T.columnGap / 2;
  return `M${row.fromX} ${row.y}h${reach}v${selfLoopDrop(row)}h${-reach}`;
}

function renderHeader(geometry: SequenceGeometry): string {
  return geometry.columns
    .map((column) => {
      const box = column.header;
      const lines = column.lines;
      // Baselines centred in the measured box: no line can leave the viewBox or
      // spill onto the first message row, whatever the name length.
      const first =
        box.height / 2 - ((lines.length - 1) * LINE_HEIGHT) / 2 + SEQUENCE_TEXT.headerFontSize / 3;
      const text = lines.map(
        (line, index) =>
          `<text x="${box.width / 2}" y="${first + index * LINE_HEIGHT}" text-anchor="middle" font-size="${HEADER_FONT}" font-weight="600" fill="${INK}">${escapeSequenceXml(line)}</text>`,
      );
      return `<g transform="translate(${box.x} ${box.y})"><rect data-sequence-header="${escapeSequenceXml(column.entity)}" width="${box.width}" height="${box.height}" rx="6" fill="${SUBTLE}" stroke="${BORDER}" stroke-width="${STROKE}"/>${text.join("")}</g>`;
    })
    .join("");
}

function renderLifelines(geometry: SequenceGeometry): string {
  return geometry.columns
    .map(
      (column) =>
        `<path data-sequence-lifeline="${escapeSequenceXml(column.entity)}" d="M${column.axisX} ${column.header.height}V${geometry.bottomY}" fill="none" stroke="${LIFELINE_STROKE}" stroke-width="${STROKE}" stroke-dasharray="6 6"/>`,
    )
    .join("");
}

function renderMessage(row: SequenceMessageRow): string {
  const line = row.self ? selfPath(row) : `M${row.fromX} ${row.y}H${row.toX}`;
  // A self call comes back to its own lifeline: the head points west.
  const arrow = row.self
    ? headPath(row.fromX, row.y + selfLoopDrop(row), -1, row.kind)
    : headPath(row.toX, row.y, row.toX >= row.fromX ? 1 : -1, row.kind);
  const anchorX = row.self ? row.fromX + T.columnGap / 2 : (row.fromX + row.toX) / 2;
  const anchor = row.self ? "start" : "middle";
  // The last line sits one gap above the stroke; the row is sized for all of them.
  const text = row.lines
    .map(
      (entry, index) =>
        `<text x="${anchorX}" y="${row.y - SEQUENCE_TEXT.labelGap - (row.lines.length - index - 1) * LINE_HEIGHT}" text-anchor="${anchor}" font-size="${LABEL_FONT}" fill="${INK}">${escapeSequenceXml(entry)}</text>`,
    )
    .join("");
  return `<g data-sequence-message="${escapeSequenceXml(row.relation)}" data-sequence-kind="${row.kind}"><path d="${line}" fill="none" stroke="${INK}" stroke-width="${STROKE}"${dashAttribute(row.kind)} stroke-linecap="round"/>${arrow}${text}</g>`;
}

/** Activation bars sit under the strokes, so an arrow head stays visible on its bar. */
function renderActivation(row: SequenceMessageRow): string {
  return row.activation === undefined
    ? ""
    : `<rect data-sequence-activation="${escapeSequenceXml(row.relation)}" x="${row.activation.x}" y="${row.activation.y}" width="${T.activationWidth}" height="${row.activation.height}" fill="${ACTIVATION_FILL}" stroke="${INK}" stroke-width="${STROKE}"/>`;
}

/** Frame outline and the rule under its header band. */
function renderFrame(frame: SequenceFrame): string {
  const box: Rect = frame.rect;
  return `<g data-sequence-fragment="${escapeSequenceXml(frame.key)}" data-sequence-fragment-kind="${escapeSequenceXml(frame.kind)}"><rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="4" fill="none" stroke="${FRAME_STROKE}" stroke-width="${STROKE}"/><path d="M${box.x} ${box.y + T.fragmentHeaderHeight}h${box.width}" fill="none" stroke="${FRAME_STROKE}" stroke-width="${STROKE}"/></g>`;
}

/** Frame tag, painted last so no lifeline, bar or stroke crosses over it. */
function renderFrameTag(frame: SequenceFrame): string {
  const box: Rect = frame.rect;
  const tag = `${frame.kind.toUpperCase()}${frame.label === "" ? "" : ` [${frame.label}]`}`;
  return `<text data-sequence-fragment-tag="${escapeSequenceXml(frame.key)}" x="${box.x + 8}" y="${box.y + T.fragmentHeaderHeight - 8}" font-size="${FRAME_FONT}" font-weight="600" fill="${INK}" stroke="${SUBTLE}" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${escapeSequenceXml(tag)}</text>`;
}

/**
 * Standalone, zero-DOM `sequence@1` SVG over the geometry only: no `<style>`
 * element, no external reference and no `<defs>` — presentation attributes
 * and CSS custom-property fallbacks survive strict CSP and `file://`.
 *
 * `width`/`height` are the drawing size, not `100%`: the host's world layer
 * is absolutely positioned and auto-sized, so a percentage would resolve
 * against nothing.
 */
export function renderSequenceSvg(document: SemanticDocument, geometry: SequenceGeometry): string {
  const width = Math.ceil(geometry.width);
  const height = Math.ceil(geometry.height);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramSequence" data-sequence-width="${geometry.width}" data-sequence-height="${geometry.height}" aria-hidden="true" width="${width}" height="${height}" viewBox="0 0 ${geometry.width} ${geometry.height}" style="font-family:var(--st-component-diagramSequence-fontFamily, var(--st-font-sans, sans-serif));color:${INK};fill:currentColor">${renderHeader(geometry)}${renderLifelines(geometry)}${geometry.frames.map(renderFrame).join("")}${geometry.rows.map(renderActivation).join("")}${geometry.rows.map(renderMessage).join("")}${geometry.frames.map(renderFrameTag).join("")}</svg>`;
}

/**
 * Inline CSS of the layer a host mounts the sequence SVG in. The layer sits in
 * the host's absolutely positioned world, so it must carry the drawing's own
 * size: an `inset: 0` layer without dimensions renders a 0 × 0 drawing surface.
 */
export function sequenceSceneStyle(geometry: SequenceGeometry): string {
  return `width:${geometry.width}px;height:${geometry.height}px`;
}

const MESSAGE_LABELS: Readonly<Record<SequenceMessageRow["kind"], string>> = {
  sync: "Appel",
  async: "Async",
  return: "Retour",
  self: "Auto-appel",
};

/** Accessible chronological fallback: `# | From | To | Kind | Message | Fragment`. */
export function renderSequenceTable(document: SemanticDocument, geometry: SequenceGeometry): string {
  const nameOf = (id: string): string => textOf(document.entities[id] ?? { attributes: {} }, "name") || id;
  const frameOf = (key: string | undefined): string => {
    if (key === undefined) return "";
    const frame = geometry.frames.find((entry) => entry.key === key);
    return frame === undefined ? "" : frame.label;
  };
  const rows = geometry.rows
    .map((row) => {
      const frame = frameOf(refOf(document.relations[row.relation] ?? { attributes: {} }, "fragment") || undefined);
      return `<tr><td>${row.step + 1}</td><td>${escapeSequenceXml(nameOf(row.from))}</td><td>${escapeSequenceXml(nameOf(row.to))}</td><td>${MESSAGE_LABELS[row.kind]}</td><td>${escapeSequenceXml(row.label)}</td><td>${escapeSequenceXml(frame)}</td></tr>`;
    })
    .join("");
  return `<details class="st-diagramSequenceTable"><summary>Sequence (${geometry.rows.length} messages)</summary><table><thead><tr><th scope="col">#</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Kind</th><th scope="col">Message</th><th scope="col">Fragment</th></tr></thead><tbody>${rows}</tbody></table></details>`;
}
