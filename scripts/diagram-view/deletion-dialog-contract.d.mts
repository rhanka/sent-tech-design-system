import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";

export function assertDeletionDialog(
  render: (panel: ToolPanel | undefined) => void | Promise<void>,
  framework: "angular" | "preact" | "react" | "svelte" | "vue",
): Promise<void>;
