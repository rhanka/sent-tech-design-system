import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import DiagramSceneFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import { mount } from "svelte";
import { loadErdWitnessScene } from "./erd-narrow-safety-floor-scenes.js";

const id = new URLSearchParams(location.search).get("scene") ?? "erd-core-4";
const data = loadErdWitnessScene(id);
mount(DiagramSceneFigure, {
  target: document.querySelector("#app")!,
  props: { ...data, registry: m3ProfileRegistry, bindings: shippedExecutorBindings, title: id },
});
