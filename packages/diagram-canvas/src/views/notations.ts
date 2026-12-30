import type { LayoutId, NotationId } from "./index.js";

const general = ["simple", "atlas", "archimate"] as const;
const workflow = [...general, "bpmn"] as const;

/** Notations offered by the reader for each layout. */
export function viewNotations(layout: LayoutId): readonly NotationId[] {
  return layout === "file" || layout === "workflow" ? workflow : general;
}
