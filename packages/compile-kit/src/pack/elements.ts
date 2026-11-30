// Private pack Elements entry (L1b preview). Importing this module registers
// the four custom elements (each carries its tag) and extends the registered
// classes with the wrapper API (state, diagnostics, ready). Chart renderers
// live in the core chunk; the dossier engine is an eager closure member and
// the BPMN engine loads lazily on first mount. All chunk imports resolve
// through the stable pack-local mapping at build time: the emitted pack file
// uses logical specifiers only, never hashed source names.

import {
  dispatchIntent,
  ElementRuntime,
  patchElementApi,
  registerRuntime,
} from "./elements-chunk-core.js";
import type { BarEnvelope } from "./elements-chunk-core.js";
import { defineDecisionDossier } from "./elements-chunk-dossier.js";

type BpmnChunk = typeof import("./elements-chunk-bpmn.js");

let bpmnChunk: BpmnChunk | undefined;

/** Chunk closure load state: which lazy members the entry pulled so far. */
export const loadedChunks: string[] = [];

async function ensureBpmn(): Promise<BpmnChunk> {
  if (bpmnChunk === undefined) {
    bpmnChunk = (await import("./elements-chunk-bpmn.js")) as BpmnChunk;
    loadedChunks.push("elements-chunk-bpmn.js");
  }
  return bpmnChunk;
}

function renderBars(host: HTMLElement, value: BarEnvelope, kind: string): void {
  const root = host.shadowRoot;
  if (root === null) return;
  root.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.setAttribute("class", kind === "BarChart" ? "st-bar-chart" : "st-time-series-chart");
  const label = document.createElement("p");
  label.textContent = value.root.label ?? value.root.id;
  wrap.append(label);
  for (const bar of value.root.data) {
    const row = document.createElement("button");
    row.setAttribute("type", "button");
    row.setAttribute("data-bar", bar.label);
    row.setAttribute("data-value", String(bar.value));
    row.textContent = `${bar.label} ${String(bar.value)}`;
    row.addEventListener("click", () => {
      dispatchIntent(host, "select", bar.label, { value: bar.value });
    });
    wrap.append(row);
  }
  root.append(wrap);
}

function defineChart(tag: "st-bar-chart" | "st-time-series-chart", component: "BarChart" | "TimeSeriesChart"): void {
  if (customElements.get(tag) !== undefined) return;
  class ChartElement extends HTMLElement {
    private runtime = new ElementRuntime();

    constructor() {
      super();
      registerRuntime(this, this.runtime);
      this.attachShadow({ mode: "open" });
    }

    set envelope(value: unknown) {
      const ok = this.runtime.ingest(value, component);
      const root = this.shadowRoot;
      if (!ok || root === null) {
        if (root !== null) {
          root.innerHTML = "";
          const panel = document.createElement("div");
          panel.setAttribute("class", "st-element--refused");
          panel.textContent = this.runtime.diagnostics[0]?.message ?? "Enveloppe refusee.";
          root.append(panel);
        }
        return;
      }
      renderBars(this, value as BarEnvelope, component);
    }
  }
  customElements.define(tag, ChartElement);
  patchElementApi(tag);
}

function defineBpmnLazy(): void {
  if (customElements.get("st-bpmn-canvas") !== undefined) return;
  class BpmnCanvas extends HTMLElement {
    private runtime = new ElementRuntime();
    private pending = 0;

    constructor() {
      super();
      registerRuntime(this, this.runtime);
      this.attachShadow({ mode: "open" });
    }

    connectedCallback(): void {
      const root = this.shadowRoot;
      if (root !== null && root.childElementCount === 0 && this.runtime.state === "idle") {
        const loading = document.createElement("div");
        loading.setAttribute("class", "st-bpmn--loading");
        loading.textContent = "Chargement du moteur BPMN.";
        root.append(loading);
      }
    }

    set envelope(value: unknown) {
      const ok = this.runtime.ingest(value, "BpmnCanvas");
      if (!ok) {
        const root = this.shadowRoot;
        if (root !== null) {
          root.innerHTML = "";
          const panel = document.createElement("div");
          panel.setAttribute("class", "st-element--refused");
          panel.textContent = this.runtime.diagnostics[0]?.message ?? "Enveloppe refusee.";
          root.append(panel);
        }
        return;
      }
      const ticket = (this.pending += 1);
      void ensureBpmn().then((chunk) => {
        if (ticket !== this.pending || !this.isConnected) return;
        chunk.renderBpmn(this, this.runtime, value as import("./elements-chunk-core.js").BpmnEnvelope);
      });
    }
  }
  customElements.define("st-bpmn-canvas", BpmnCanvas);
  patchElementApi("st-bpmn-canvas");
}

defineChart("st-bar-chart", "BarChart");
defineChart("st-time-series-chart", "TimeSeriesChart");
defineDecisionDossier();
defineBpmnLazy();

export const ELEMENT_TAGS = [
  "st-bar-chart",
  "st-bpmn-canvas",
  "st-decision-dossier",
  "st-time-series-chart",
] as const;
