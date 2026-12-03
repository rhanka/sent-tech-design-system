import { SEQUENCE_PROFILE_ID, type Entity, type SemanticDocument } from "@sentropic/diagram-core";
import {
  SEQUENCE_GEOMETRY as T,
  sequenceGeometry,
  type SequenceFrame,
  type SequenceGeometry,
  type SequenceMessageRow,
} from "../layout/sequence.js";
import type { LineMeasurer } from "../layout/measure.js";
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
const INK = "var(--st-semantic-text-primary, #172033)";
const PAPER = "var(--st-semantic-surface-default, #ffffff)";
const SUBTLE = "var(--st-semantic-surface-subtle, #f8fafc)";
const BORDER = "var(--st-semantic-border-strong, #64748b)";
const FRAME_STROKE = "var(--st-component-diagramSequence-frameStroke, #475569)";
const LIFELINE_STROKE = "var(--st-component-diagramSequence-lifelineStroke, #94a3b8)";
const ACTIVATION_FILL = "var(--st-component-diagramSequence-activationFill, #e2e8f0)";
const HEADER_FONT = "var(--st-component-diagramSequence-headerFontSize, 14px)";
const LABEL_FONT = "var(--st-component-diagramSequence-labelFontSize, 12px)";
const FRAME_FONT = "var(--st-component-diagramSequence-frameFontSize, 12px)";
const STROKE = `var(--st-component-diagramSequence-strokeWidth, ${T.strokeWidth}px)`;
const LINE_HEIGHT = 14;

/** Greedy wrap on whole words, then on single characters, never truncating mid-grapheme. */
export function wrapSequenceText(
  text: string,
  width: number,
  fontSize: number,
  measure?: LineMeasurer,
): readonly string[] {
  const perChar = fontSize * 0.58;
  const fits = (value: string): boolean => {
    if (Array.from(value).length * perChar > width) return false;
    if (measure === undefined) return true;
    const measured = measure({
      text: value,
      role: "edge-label",
      availableWidth: Number.MAX_SAFE_INTEGER,
      allocatedLines: 1,
      folded: false,
    });
    return measured.width <= width;
  };
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter((entry) => entry !== "")) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (fits(candidate)) {
      line = candidate;
      continue;
    }
    if (line !== "") lines.push(line);
    line = "";
    for (const character of word) {
      if (!fits(line + character) && line !== "") {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line !== "" || lines.length === 0) lines.push(line);
  return lines;
}

const dashFor = (kind: SequenceMessageRow["kind"]): string =>
  kind === "return" ? ' stroke-dasharray="6 4"' : kind === "async" ? ' stroke-dasharray="2 3"' : "";

/** Open head for async/return, filled head for sync: the r7 registry's two families. */
function headPath(x: number, y: number, direction: 1 | -1, kind: SequenceMessageRow["kind"]): string {
  const base = x - direction * T.markerLength;
  const open = kind === "async" || kind === "return";
  if (open) {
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
  return `M${row.fromX} ${row.y}h${reach}v${T.rowHeight / 3}h${-reach}`;
}

function renderHeader(geometry: SequenceGeometry, document: SemanticDocument, measure?: LineMeasurer): string {
  return geometry.columns
    .map((column) => {
      const box = column.header;
      const name = textOf(document.entities[column.entity] ?? { attributes: {} }, "name");
      const lines = wrapSequenceText(name, box.width - 16, 14, measure);
      const text = lines.map(
        (line, index) =>
          `<text x="${box.width / 2}" y="${box.height / 2 + (index + 1) * LINE_HEIGHT - (lines.length * LINE_HEIGHT) / 2 + 2}" text-anchor="middle" font-size="${HEADER_FONT}" font-weight="600" fill="${INK}">${escapeSequenceXml(line)}</text>`,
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

function renderMessage(row: SequenceMessageRow, measure?: LineMeasurer): string {
  const line = row.self ? selfPath(row) : `M${row.fromX} ${row.y}H${row.toX}`;
  const arrow = row.self
    ? `<path d="M${row.fromX + T.columnGap / 2} ${row.y + T.rowHeight / 3}h${-T.markerLength}" fill="none" stroke="${INK}" stroke-width="${STROKE}" stroke-linecap="round"/>`
    : headPath(row.toX, row.y, row.toX >= row.fromX ? 1 : -1, row.kind);
  const anchorX = row.self ? row.fromX + T.columnGap / 2 : (row.fromX + row.toX) / 2;
  const anchor = row.self ? "start" : "middle";
  const lines = row.label === "" ? [] : wrapSequenceText(row.label, T.labelWidth, 12, measure);
  const text = lines
    .map(
      (entry, index) =>
        `<text x="${anchorX}" y="${row.y - 6 - (lines.length - index - 1) * LINE_HEIGHT}" text-anchor="${anchor}" font-size="${LABEL_FONT}" fill="${INK}">${escapeSequenceXml(entry)}</text>`,
    )
    .join("");
  const activation =
    row.activation === undefined
      ? ""
      : `<rect data-sequence-activation="${escapeSequenceXml(row.relation)}" x="${row.activation.x}" y="${row.activation.y}" width="${T.activationWidth}" height="${row.activation.height}" fill="${ACTIVATION_FILL}" stroke="${INK}" stroke-width="${STROKE}"/>`;
  return `<g data-sequence-message="${escapeSequenceXml(row.relation)}" data-sequence-kind="${row.kind}"><path d="${line}" fill="none" stroke="${INK}" stroke-width="${STROKE}"${dashFor(row.kind)} stroke-linecap="round"/>${arrow}${text}</g>${activation}`;
}

function renderFrame(frame: SequenceFrame): string {
  const box: Rect = frame.rect;
  const tag = `${frame.kind.toUpperCase()}${frame.label === "" ? "" : ` [${frame.label}]`}`;
  const tab = `M${box.x} ${box.y + T.fragmentHeaderHeight}h${box.width}M${box.x + 44} ${box.y}h-12l-10 10v-10z`;
  return `<g data-sequence-fragment="${escapeSequenceXml(frame.key)}" data-sequence-fragment-kind="${escapeSequenceXml(frame.kind)}"><rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="4" fill="none" stroke="${FRAME_STROKE}" stroke-width="${STROKE}"/><path d="${tab}" fill="none" stroke="${FRAME_STROKE}" stroke-width="${STROKE}"/><text x="${box.x + 6}" y="${box.y + T.fragmentHeaderHeight - 8}" font-size="${FRAME_FONT}" font-weight="600" fill="${INK}">${escapeSequenceXml(tag)}</text></g>`;
}

export interface SequenceSvgOptions {
  readonly measureLines?: LineMeasurer;
}

/**
 * Standalone, zero-DOM `sequence@1` SVG over the geometry only: no `<style>`
 * element, no external reference and no `<defs>` — presentation attributes
 * and CSS custom-property fallbacks survive strict CSP and `file://`.
 */
export function renderSequenceSvg(
  document: SemanticDocument,
  geometry: SequenceGeometry,
  options: SequenceSvgOptions = {},
): string {
  const measure = options.measureLines;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramSequence" aria-hidden="true" width="100%" height="100%" viewBox="0 0 ${geometry.width} ${geometry.height}" style="font-family:var(--st-component-diagramSequence-fontFamily, var(--st-font-sans, sans-serif));color:${INK};fill:currentColor">${renderHeader(geometry, document, measure)}${renderLifelines(geometry)}${geometry.frames.map(renderFrame).join("")}${geometry.rows.map((row) => renderMessage(row, measure)).join("")}</svg>`;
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
