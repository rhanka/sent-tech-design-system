import { LINK_EMPHASIS_STROKE, LINK_STROKE } from "../../presentation/connectorStyle.js";
import type { LabelStyle, Link, LinkStyle } from "../model.js";

export const atlasStyle = (dashed: boolean, emphasis = false): LinkStyle => ({
  stroke: emphasis ? LINK_EMPHASIS_STROKE : LINK_STROKE, width: emphasis ? 5 : 3.5, radius: 16, end: "arrow", ...(dashed ? { dash: "8 6" } : {}),
});
const DASHED = new Set(["message", "return", "data", "trace", "proposed", "implements", "creates", "async", "association", "reference"]);
const ERD_LINE = "var(--st-component-diagramScene-edgeStroke, #64748b)";
/** The pill of a link name, for atlas and simple. */
export const plainLabel = (link: Link): LabelStyle => (link.ends
  ? { surface: "var(--st-semantic-surface-default, #ffffff)", border: ERD_LINE, borderWidth: 1.5, ink: "var(--st-semantic-text-primary, #172033)" }
  : { surface: "var(--st-semantic-surface-default, #ffffff)", border: LINK_STROKE, borderWidth: 3.5, ink: "var(--st-semantic-text-primary, #172033)" });
/** Same line for atlas and simple. A class relation only changes its head. */
export function plainStyle(link: Link): LinkStyle {
  const base = atlasStyle(link.proposed === true || DASHED.has(link.type), link.emphasis);
  if (link.type === "implements" || ["inherits", "generalization", "specialization"].includes(link.type)) return { ...base, end: "arrow-hollow" };
  // Between two tables: the thin square line of erd@1, with its crow's feet.
  if (link.ends) return { stroke: ERD_LINE, width: 1.5, radius: 0, start: `erd:${link.ends[0]}`, end: `erd:${link.ends[1]}` };
  if (link.classRelation && link.classEnds) return { ...base, dash: undefined, start: link.classEnds[0], end: link.classEnds[1] };
  if (link.type === "composition") return { ...base, start: "diamond-filled", end: "none" };
  if (link.type === "aggregation") return { ...base, start: "diamond-hollow", end: "none" };
  if (link.classRelation && link.type === "dependency") return { ...base, dash: "8 6", end: "arrow-open" };
  if (link.classRelation && link.type === "realization") return { ...base, dash: "8 6", end: "arrow-hollow" };
  return link.type === "association" || link.type === "reference" ? { ...base, end: "none" } : base;
}
