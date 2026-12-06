import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import type { DiagramSceneFigureProps, SceneOccurrenceRef } from "@sentropic/diagram-canvas/diagramSceneModel";
import { mount } from "svelte";
import { createApp, h, shallowRef } from "vue";
import SvelteFigure from "./FoldClickFixture.svelte";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";
import { buildSyntheticView, type SyntheticSceneFile } from "../layout/synthetic-fold-view.js";
import fixture from "../fixtures/synthetic-foldable-scene.json";

const data = fixture as unknown as SyntheticSceneFile;
const initial = data.presets.folded!;
const props = {
  document: data.document, view: buildSyntheticView(data), presentation: data.presentation,
  registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
  hints: data.hints, depthParityStart: data.depthParityStart,
  foldPresets: [data.presets.components!, initial], targetWidth: 1440,
} satisfies DiagramSceneFigureProps;
const keyOf = (folds: readonly SceneOccurrenceRef[]) => [...new Set(folds)].sort().join(",");
const target = document.querySelector("#scene")!;
let update: (next: readonly SceneOccurrenceRef[]) => void;
let click: { start: number; ack?: "pending" | "repaint"; feedback?: number; frame?: number } | undefined;
let layouts = 0;
let foldKey = keyOf(initial);
const applyFolds = (folds: readonly SceneOccurrenceRef[]) => { foldKey = keyOf(folds); update(folds); };
const signals = {
  get click() { return click; },
  get layouts() { return layouts; },
  get foldKey() { return foldKey; },
  presetKeys: {
    components: keyOf(data.presets.components!),
    folded: keyOf(initial),
    unfolded: keyOf(data.presets.unfolded!),
  },
};
Object.assign(window, { foldTest: signals });

const afterPaint = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));
const geometry = () => Array.from(target.querySelectorAll("[data-scene-occurrence]"), node => [
  node.getAttribute("data-scene-occurrence"), node.getAttribute("style"),
]).join("|");

function startClick(event: Event) {
  const sample: NonNullable<typeof click> = { start: event.timeStamp };
  const before = geometry();
  click = sample;
  function observeFeedback() {
    if (click !== sample) return;
    // A click whose layout is in flight is acknowledged by the pending marker
    // while the old geometry is kept; a click served from the fold cache has
    // no in-flight phase and repaints the new geometry directly. Which of the
    // two fired is the event being measured, so it is recorded with the time.
    const pending = target.querySelector("[data-scene-layout-pending]") !== null;
    if (pending || geometry() !== before) {
      sample.ack = pending ? "pending" : "repaint";
      requestAnimationFrame(() => { sample.feedback = performance.now() - sample.start; });
    } else {
      requestAnimationFrame(observeFeedback);
    }
  }
  requestAnimationFrame(observeFeedback);
}
const figure: DiagramSceneFigureProps = {
  ...props,
  onFoldChange(folds) { applyFolds(folds); },
  onLayout(result) {
    if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
    layouts += 1;
    const selected = click;
    if (selected) afterPaint(() => { selected.frame ??= performance.now() - selected.start; });
  },
};
if (new URLSearchParams(location.search).get("host") === "vue") {
  const collapsed = shallowRef(initial);
  update = next => { collapsed.value = next; };
  createApp({ render: () => h(VueFigure, { ...figure, collapsed: collapsed.value }) }).mount(target);
} else {
  mount(SvelteFigure, { target, props: { figure, initial, register: set => { update = set; } } });
}
target.addEventListener("click", event => {
  if ((event.target as Element).closest("button[aria-expanded]")) startClick(event);
}, { capture: true });
for (const [id, folds] of [
  ["components", data.presets.components!],
  ["folded", initial],
  ["unfolded", data.presets.unfolded!],
] as const) {
  document.querySelector("#" + id)!.addEventListener("click", event => {
    startClick(event);
    applyFolds(folds);
  });
}
