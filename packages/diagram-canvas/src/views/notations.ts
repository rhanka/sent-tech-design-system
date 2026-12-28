import type { LayoutId, NotationId } from "./index.js";

const general = ["simple", "atlas", "archimate"] as const;
const workflow = [...general, "bpmn"] as const;

/** Choices for this drawing. A file switched to another notation uses workflow. */
export function viewNotations(layout: LayoutId): readonly NotationId[] {
  return layout === "file" ? ["bpmn"] : layout === "workflow" ? workflow : general;
}
