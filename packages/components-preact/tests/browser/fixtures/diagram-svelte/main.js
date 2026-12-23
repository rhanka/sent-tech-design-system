// Svelte leg: the baseline source, compiled with its own styles.
import { mount } from "svelte";
import DiagramSceneFigure from "../../../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import { props } from "../shared/diagram.js";

mount(DiagramSceneFigure, { target: document.getElementById("root"), props });
document.documentElement.dataset.ready = "1";
