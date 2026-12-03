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
const target = document.querySelector("#scene")!;
let update: (next: readonly SceneOccurrenceRef[]) => void;
let click: { start: number; feedback?: number; frame?: number } | undefined;
let layouts = 0;
const signals = { get click() { return click; }, get layouts() { return layouts; } };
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
    if (target.querySelector("[data-scene-layout-pending]") || geometry() !== before) {
      requestAnimationFrame(() => { sample.feedback = performance.now() - sample.start; });
    } else {
      requestAnimationFrame(observeFeedback);
    }
  }
  requestAnimationFrame(observeFeedback);
}
const figure: DiagramSceneFigureProps = {
  ...props,
  onFoldChange(folds) { update(folds); },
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
    update(folds);
  });
}
