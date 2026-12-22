/** Chromium page of the diagram baseline: mounts one scene in one host and reads what is painted. */
import { mount, unmount } from "svelte";
import { createApp, h } from "vue";
import { compileThemeWithModes, sentTechTheme } from "@sentropic/design-system-themes";
import SvelteFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";
import "../../../components-vue/src/styles.css";
import { baselineScenes, foldStates, type BaselineState } from "./catalog";
import { snapshotFigure } from "./snapshot";

const style = document.createElement("style");
style.textContent = compileThemeWithModes(sentTechTheme, { selector: ":root" });
document.head.append(style);

type Host = "svelte" | "vue" | "vue-numbered";
const scenes = new Map(baselineScenes().map((scene) => [scene.id, scene]));
const target = document.querySelector<HTMLElement>("#app")!;
let dispose: (() => void) | undefined;
let events: unknown[] = [];

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Wait until the figure has finished its layout, its measures and its fold transition. */
async function settle(): Promise<void> {
  await document.fonts.ready;
  let previous = "";
  for (let stable = 0, turn = 0; stable < 3; turn += 1) {
    if (turn > 600) throw new Error("The figure never settled");
    await frame();
    const figure = target.querySelector("figure");
    const busy = figure === null || document.getAnimations().some((animation) => animation.playState === "running") || figure.querySelector('[aria-busy="true"]') !== null || figure.hasAttribute("data-scene-layout-pending");
    const current = target.innerHTML;
    stable = !busy && current === previous ? stable + 1 : 0;
    previous = current;
  }
}

async function digest(content: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

function show(host: Host, props: Record<string, unknown>): void {
  dispose?.();
  target.replaceChildren();
  events = [];
  const log = (name: string) => (...args: unknown[]) => { events.push([name, ...args]); };
  const all = { ...props, onSelect: log("select"), onFoldChange: log("fold") };
  if (host === "svelte") {
    const instance = mount(SvelteFigure, { target, props: all as never, intro: false });
    dispose = () => { void unmount(instance); };
  } else {
    const app = createApp({ render: () => h(VueFigure as never, host === "vue-numbered" ? { ...all, flows: props["flows"] ?? {} } : all) });
    app.mount(target);
    dispose = () => app.unmount();
  }
}

const api = {
  settle,

  scenes: [...scenes.keys()],
  states: (id: string, width: number) => foldStates(scenes.get(id)!, width).map(({ state }) => state).filter((state) => width !== 390 || state !== "cards-folded"),

  async capture(host: Host, id: string, state: BaselineState, width: number, dump = false) {
    const scene = scenes.get(id)!;
    const { collapsed } = foldStates(scene, width).find((entry) => entry.state === state)!;
    show(host, scene.live(width, collapsed));
    await settle();
    const text = snapshotFigure(target.querySelector("figure")!, { rendered: true });
    return dump ? text : digest(text);
  },

  /** Select, fold by keyboard and unfold by click with the host's own state: events, focus and result. */
  async interact(host: Host, id: string, pressEnter: () => Promise<void>, dump = false) {
    const scene = scenes.get(id)!;
    const { collapsed: _controlled, ...props } = scene.live(1440, []);
    show(host, props);
    await settle();
    const trace: unknown[] = [];
    const focus = () => {
      const active = document.activeElement;
      return [active?.localName, active?.getAttribute("aria-label"), active?.getAttribute("aria-expanded"), active?.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence")];
    };
    const nodes = [...target.querySelectorAll<HTMLElement>("[data-scene-occurrence]")];
    for (const kind of ["card", "zone", "erd", "process", "state"]) {
      const face = nodes.find((node) => node.dataset["sceneKind"] === kind);
      for (const element of [face?.firstElementChild, face?.firstElementChild?.firstElementChild]) element?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
    trace.push(["select", events, focus()]);
    const count = target.querySelectorAll("button[aria-expanded]").length;
    for (const index of [0, count - 1].filter((value, at, list) => value >= 0 && list.indexOf(value) === at)) {
      events = [];
      const toggle = () => target.querySelectorAll<HTMLButtonElement>("[data-scene-occurrence] button[aria-expanded]")[index];
      const occurrence = toggle()?.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence");
      if (occurrence === undefined) continue;
      toggle()!.focus();
      await pressEnter();
      await settle();
      trace.push(["fold", occurrence, events, focus(), snapshotFigure(target.querySelector("figure")!, { rendered: true })]);
      events = [];
      [...target.querySelectorAll("[data-scene-occurrence]")].find((node) => node.getAttribute("data-scene-occurrence") === occurrence)
        ?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.click();
      await settle();
      trace.push(["unfold", occurrence, events, focus()]);
    }
    const text = JSON.stringify(trace, null, 1);
    return dump ? text.replaceAll("\\n", "\n") : digest(text);
  },

  /** Text widths of the fonts the figures use: two machines with the same probe paint the same text. */
  fontProbe(): number[] {
    const context = document.createElement("canvas").getContext("2d")!;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--st-font-sans") || "sans-serif";
    return [family, "sans-serif", "Inter, system-ui, sans-serif"].map((name) => {
      context.font = `600 32px ${name}`;
      return Math.round(context.measureText("Hamburgefonstiv 0123456789").width * 1000) / 1000;
    });
  },
};
export type BaselineApi = typeof api;
Object.assign(window, { baseline: api });
