import { useEffect, useState } from "preact/hooks";
import { createLiveFoldLayout } from "@sentropic/diagram-canvas/liveFoldLayout";
import { layoutScene, type SceneLayoutInput, type SceneOccurrenceRef } from "@sentropic/diagram-canvas/diagramSceneModel";

/**
 * The shared live fold layout of `@sentropic/diagram-canvas`, bound to a
 * component: the first layout is synchronous (server render included), later
 * folds go to a worker when the browser has one.
 */
export function useLiveDiagramLayout(input: SceneLayoutInput, keys: readonly unknown[], presets: readonly (readonly SceneOccurrenceRef[])[]) {
  const [, setRevision] = useState(0);
  const [live] = useState(() => createLiveFoldLayout(
    layoutScene,
    () => new Worker(new URL("./diagramLayout.worker.js", import.meta.url), { type: "module" }) as unknown as ReturnType<Parameters<typeof createLiveFoldLayout>[1]>,
    (run, continuation) => {
      const idle = continuation ? undefined : window.requestIdleCallback?.(run, { timeout: 500 });
      if (idle !== undefined) return () => window.cancelIdleCallback(idle);
      const timer = setTimeout(run, continuation ? 0 : 40);
      return () => clearTimeout(timer);
    },
    () => setRevision((revision) => revision + 1),
  ));
  // Returning to a fold restores its original orientation and camera fit.
  const pass = live.read(input, keys, true);
  useEffect(() => {
    if (typeof Worker !== "undefined") live.start();
    return () => live.dispose();
  }, [live]);
  useEffect(() => {
    if (!pass.pending) live.prewarm(input, presets, true);
  });
  return pass;
}
