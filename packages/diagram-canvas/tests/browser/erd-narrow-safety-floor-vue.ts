import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import DiagramSceneFigure from "../../../components-vue/src/DiagramSceneFigure.vue";
import { createApp } from "vue";
import { loadErdWitnessScene } from "./erd-narrow-safety-floor-scenes.js";

const id = new URLSearchParams(location.search).get("scene") ?? "erd-core-4";
const data = loadErdWitnessScene(id);
createApp(DiagramSceneFigure, {
  ...data,
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  title: id,
}).mount(document.querySelector("#app")!);
