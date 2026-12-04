import type { PrecisionRecallChartProps, PrecisionRecallEffortPreset } from "../contracts/precision-recall-chart.js";
import {
  formatProportion,
  markdownCell,
  renderBoundedMarkdownTable,
  resolveGroupMap,
  summaryLabel,
} from "./common.js";

export interface PrecisionRecallTableRow {
  readonly index: number | null;
  readonly id: string;
  readonly label: string;
  readonly groupLabel: string;
  readonly precision: number | null;
  readonly recall: number | null;
  readonly f1: number | null;
  readonly observation?: PrecisionRecallEffortPreset["observations"][number];
  readonly slice?: PrecisionRecallEffortPreset["slices"][number] | undefined;
}

/** Ordered point IDs for each uninterrupted run of comparable efforts. */
export function precisionRecallEffortSegments(preset: PrecisionRecallEffortPreset): string[][] {
  const scopes = new Map(preset.slices.map(({ id, ...slice }) => {
    const { benchmark, protocol, reference, split, unit, policy, positiveDefinition,
      corpusRevision, oracleRevision, refusalRule, expectedUnits } = slice;
    const keys = [benchmark, protocol, reference, split, unit, policy, positiveDefinition,
      corpusRevision, oracleRevision, refusalRule, expectedUnits];
    const complete = keys.every((key) => key !== undefined && (typeof key !== "string" || key.trim() !== ""));
    return [id, complete ? JSON.stringify(keys) : undefined];
  }));
  const models = new Map<string, Map<string, PrecisionRecallEffortPreset["observations"]>>();
  for (const row of preset.observations) {
    if (row.trial.role === "cascade" || !row.trial.modelVersion.trim()) continue;
    const { modelVersion, effort } = row.trial;
    const efforts = models.get(modelVersion) ?? new Map();
    const rows = efforts.get(effort) ?? [];
    rows.push(row);
    efforts.set(effort, rows);
    models.set(modelVersion, efforts);
  }

  const segments: string[][] = [];
  for (const efforts of models.values()) {
    let scope: string | undefined;
    let segment: string[] = [];
    for (const effort of preset.effortOrder) {
      const rows = efforts.get(effort);
      const row = rows?.length === 1 ? rows[0] : undefined;
      const nextScope = row && row.precision.value !== null && row.precision.denominator !== 0
        && row.recall.value !== null && row.recall.denominator !== 0
        ? scopes.get(row.sliceId) : undefined;
      if (nextScope === undefined || nextScope !== scope) segment = [];
      if (row && nextScope !== undefined) {
        segment.push(row.id);
        if (segment.length === 2) segments.push(segment);
      }
      scope = nextScope;
    }
  }
  return segments;
}

function computeF1(precision: number, recall: number): number {
  const sum = precision + recall;
  return sum > 0 ? (2 * precision * recall) / sum : 0;
}

/**
 * Effort presets retain trial table order. Plain scatter rows sort by F1
 * descending then id, keeping the 1-based index from point order.
 */
export function precisionRecallRows(props: PrecisionRecallChartProps): PrecisionRecallTableRow[] {
  const groupMap = resolveGroupMap(props.groups);
  const rows = props.points.map((point, idx) => ({
    index: idx + 1,
    id: point.id,
    label: point.label,
    groupLabel: point.groupId !== undefined ? (groupMap.get(point.groupId) ?? "—") : "—",
    precision: point.precision,
    recall: point.recall,
    f1: computeF1(point.precision, point.recall),
  }));
  if (!props.effortPreset) {
    return rows.sort((a, b) => b.f1 - a.f1 || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  const byId = new Map(rows.map((row) => [row.id, row]));
  const slices = new Map(props.effortPreset.slices.map((slice) => [slice.id, slice]));
  return props.effortPreset.observations.map((observation) => ({
    index: null,
    id: observation.id,
    groupLabel: "—",
    precision: observation.precision.value,
    recall: observation.recall.value,
    f1: null,
    ...byId.get(observation.id),
    label: observation.label,
    observation,
    slice: slices.get(observation.sliceId),
  }));
}

/** One-line summary for PrecisionRecallChart (§5.4 / §8.2). */
export function formatPrecisionRecallChartSummary(props: PrecisionRecallChartProps): string {
  const pointCount = props.points.length;
  const groupCount = props.groups?.length ?? 0;
  const pNoun = pointCount === 1 ? "point" : "points";
  const gNoun = groupCount === 1 ? "group" : "groups";
  return `PrecisionRecallChart "${summaryLabel(props.label)}": ${pointCount} ${pNoun}, ${groupCount} ${gNoun}; valid.`;
}

/** Accessible one-sentence description shared by DOM table, fallback, and SVG `<desc>`. */
export function describePrecisionRecallChart(props: PrecisionRecallChartProps): string {
  const rows = precisionRecallRows(props);
  const best = rows.reduce<PrecisionRecallTableRow | undefined>((best, row) =>
    row.f1 !== null && row.f1 > (best?.f1 ?? -1) ? row : best, undefined);
  const pointCount = props.points.length;
  const groupCount = props.groups?.length ?? 0;
  const pText = `${pointCount} ${pointCount === 1 ? "point" : "points"}`;
  const gText = groupCount > 0 ? ` across ${groupCount} ${groupCount === 1 ? "group" : "groups"}` : "";
  if (best?.f1 == null) return `${pText}${gText}.`;
  return `${pText}${gText}; highest F1 is ${formatProportion(best.f1)} (${best.label}).`;
}

/** Bounded Markdown fallback for validated PrecisionRecallChart props (≤ 4096 UTF-8 bytes). */
export function formatPrecisionRecallChartMarkdown(props: PrecisionRecallChartProps): string {
  const summary = formatPrecisionRecallChartSummary(props);
  const rate = (value: number | null, reason?: string) =>
    value === null ? markdownCell(reason ?? "—") : formatProportion(value);
  const rows = precisionRecallRows(props).map((row) => [
    row.index === null ? "—" : String(row.index),
    markdownCell(row.label),
    markdownCell(row.groupLabel),
    rate(row.precision, row.observation?.precision.missingReason),
    rate(row.recall, row.observation?.recall.missingReason),
    rate(row.f1),
    ...(row.observation ? [
      markdownCell(row.observation.trial.modelVersion),
      markdownCell(row.observation.trial.effort),
      row.observation.trial.role,
      row.slice?.split ?? "—",
      markdownCell(row.observation.runId),
      markdownCell(row.observation.evidenceId),
    ] : []),
  ]);
  return renderBoundedMarkdownTable({
    summary,
    headers: ["#", "Label", "Group", "Precision", "Recall", "F1",
      ...(props.effortPreset ? ["Model/version", "Effort", "Role", "Split", "Run", "Evidence"] : [])],
    rows,
  });
}
