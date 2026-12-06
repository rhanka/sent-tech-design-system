import { createProfileRegistry, m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { createLayoutCache, layoutPlanSnapshot, type LayoutPlanSnapshot } from "../layout/cache.js";
import type { LineLayout, LineMeasurer, MeasureRequest } from "../layout/measure.js";
import type { LayoutResult } from "../layout/types.js";
import { cardLineMeasurer, sceneCardMeasure, defaultCardMeasure } from "./diagramCardModel.js";
import { layoutScene, type SceneLayoutInput } from "./diagramSceneModel.js";

export type WorkerScene = Omit<SceneLayoutInput, "cache" | "registry" | "measureLines" | "resolveGlyph" | "bindings" | "collapsed" | "previousOrientation"> & {
  profiles?: Parameters<typeof createProfileRegistry>[0];
  bindings?: SceneLayoutInput["bindings"] | "shipped";
  glyphs?: readonly string[];
  measureVersion?: string;
  plans: LayoutPlanSnapshot;
};
export type FoldInput = Pick<SceneLayoutInput, "collapsed" | "previousOrientation">;
export type MeasuredLine = readonly [string, LineLayout];
export type WorkerRequest =
  | { kind: "scene"; scene: WorkerScene }
  | { kind: "layout"; id: number; fold: FoldInput; measured: readonly MeasuredLine[] }
  | { kind: "measure"; id: number; layouts: readonly LineLayout[] };
export type WorkerReply =
  | { kind: "result"; id: number; result: LayoutResult; plans: LayoutPlanSnapshot }
  | { kind: "measure"; id: number; requests: readonly MeasureRequest[] }
  | { kind: "error"; id: number; message: string };

const fallbackMeasure = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
const needMeasurements = Symbol("need measurements");
export const measureRequestKey = ({ text, role, availableWidth, allocatedLines, folded }: MeasureRequest): string =>
  JSON.stringify([text, role, String(availableWidth), allocatedLines, folded]);

/** The host measures its own fonts. The worker only commits runs using exact measurements. */
export function installSceneLayoutWorker(port: {
  onmessage: ((event: { data: WorkerRequest }) => void) | null;
  postMessage(reply: WorkerReply): void;
}): void {
  let base: Omit<SceneLayoutInput, "collapsed" | "previousOrientation">;
  let pending: Extract<WorkerRequest, { kind: "layout" }> | undefined;
  const missing = new Map<string, MeasureRequest>();
  let batch: string[] = [];
  const measured = new Map<string, LineLayout>();
  let cache = createLayoutCache();

  function layout(): void {
    if (pending === undefined) return;
    missing.clear();
    try {
      const result = layoutScene({ ...base, ...pending.fold });
      base.measureLines.checkpoint?.();
      port.postMessage({ kind: "result", id: pending.id, result, plans: layoutPlanSnapshot(cache) });
    } catch (error) {
      if (error === needMeasurements) {
        batch = [...missing.keys()];
        port.postMessage({ kind: "measure", id: pending.id, requests: [...missing.values()] });
        return;
      }
      port.postMessage({ kind: "error", id: pending.id, message: String(error) });
    }
    pending = undefined;
    // Keep measurement reuse bounded without evicting inputs mid-replay.
    if (measured.size > 24_000) measured.clear();
  }

  port.onmessage = ({ data }) => {
    if (data.kind === "scene") {
      const { profiles, bindings, glyphs, measureVersion, plans, ...scene } = data.scene;
      cache = createLayoutCache({}, plans);
      measured.clear();
      pending = undefined;
      const present = glyphs === undefined ? undefined : new Set(glyphs);
      const measureLines: LineMeasurer = Object.assign((request: MeasureRequest) => {
        const key = measureRequestKey(request);
        const hit = measured.get(key);
        if (hit !== undefined) return hit;
        missing.set(key, request);
        return fallbackMeasure(request);
      }, {
        ...(measureVersion === undefined ? {} : { version: measureVersion }),
        checkpoint: () => { if (missing.size > 0) throw needMeasurements; },
      });
      base = {
        ...scene, cache, measureLines,
        registry: profiles === undefined ? m3ProfileRegistry : createProfileRegistry(profiles),
        ...(bindings === undefined ? {} : { bindings: bindings === "shipped" ? shippedExecutorBindings : bindings }),
        // Layout only tests glyph availability. The host retains the actual paths for paint.
        ...(present === undefined ? {} : { resolveGlyph: (name: string) => present.has(name) ? { face: "" } : undefined }),
      };
    } else if (data.kind === "layout") {
      for (const [key, value] of data.measured) measured.set(key, value);
      pending = data;
      layout();
    } else if (pending?.id === data.id) {
      batch.forEach((key, index) => measured.set(key, data.layouts[index]!));
      layout();
    }
  };
}
