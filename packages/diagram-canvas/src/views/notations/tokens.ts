type Family = "task" | "event" | "gateway" | "pool" | "lane" | "external" | "doc" | "data" | "app";
type Colour = `${Family}Line` | `${Family}Fill` | "stroke" | "fill" | "text" | "labelText" | "headerText" |
  "flow" | "link" | "docLink" | "taskFillEnd" | "laneHeaderFill";
export type BpmnTokens = Partial<Record<Colour | "fontFamily" | "docLinkDash", string> & {
  fontSize: number;
  strokeWidth: number;
  dataLinkArrow: boolean;
}>;

export function resolveTokens(input: BpmnTokens): BpmnTokens {
  const result = { ...input };
  for (const key of ["fontSize", "strokeWidth"] as const) {
    const n = result[key];
    if (n !== undefined && !(Number.isFinite(n) && n > 0)) throw new Error("Invalid BPMN " + key);
  }
  if (input.stroke) {
    const families = ["task", "event", "gateway", "pool", "lane", "external", "doc", "data", "app"] as const;
    for (const family of families) result[`${family}Line`] ??= input.stroke;
    result.flow ??= input.stroke;
  }
  if (input.fill) result.taskFill ??= input.fill;
  if (input.link) result.docLink ??= input.link;
  if (input.laneFill) result.laneHeaderFill ??= input.laneFill;
  if (result.taskFill && /^#[\da-f]{6}$/i.test(result.taskFill)) {
    result.taskFillEnd ??= result.taskFill.replace(/[\da-f]{2}/gi, pair => Math.round(parseInt(pair, 16) * 0.95).toString(16).padStart(2, "0"));
  }
  return result;
}
