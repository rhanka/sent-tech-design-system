import { mount } from "svelte";
import Shell from "./Shell.svelte";
import GardenTheme from "./GardenTheme.svelte";
import { editableView } from "../../apps/docs/src/routes/components/diagram-view/editing.ts";
import { gardenProject, gardenView } from "./garden.ts";

const lang = document.documentElement.lang;
const main = document.querySelector("main");
const title = main.dataset.title;
let saved = null;
// Page-local storage works in an opaque-origin sandbox. The journal is
// still checked and saved with the same compare-and-swap as a normal host.
const storage = {
  async load() { return saved; },
  async compareAndSwap(expected, next) {
    if (saved !== expected) return false;
    saved = next;
    return true;
  },
};
const props = editableView(gardenProject(lang), lang, storage, gardenView);
// Mount the live drawing in the same task that removes the static preview.
main.querySelector(".garden-preview")?.remove();
mount(Shell, { target: main, props: { initial: { ...props, title } } });
mount(GardenTheme, { target: document.querySelector("header"),
  props: { french: lang === "fr", touch: matchMedia("(pointer: coarse)").matches } });
requestAnimationFrame(() => {
  main.querySelector(".st-diagramView-edit button")?.click();
});
