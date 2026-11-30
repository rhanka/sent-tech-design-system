// Private pack Elements dossier chunk (L1b preview). Renders the
// DecisionDossier envelope. Eager member of the chunk closure: the entry
// imports it through the stable pack-local mapping.

import {
  dispatchIntent,
  ElementRuntime,
  patchElementApi,
  registerRuntime,
} from "./elements-chunk-core.js";
import type { DossierEnvelope } from "./elements-chunk-core.js";

export function defineDecisionDossier(): void {
  if (customElements.get("st-decision-dossier") !== undefined) return;
  class DecisionDossier extends HTMLElement {
    private runtime = new ElementRuntime();
    private rendered = false;

    constructor() {
      super();
      registerRuntime(this, this.runtime);
      this.attachShadow({ mode: "open" });
    }

    set envelope(value: unknown) {
      const ok = this.runtime.ingest(value, "DecisionDossier");
      if (ok) this.render(value as DossierEnvelope);
      else this.renderRefused();
    }

    connectedCallback(): void {
      if (!this.rendered && this.runtime.state === "idle") this.renderEmpty();
    }

    private render(value: DossierEnvelope): void {
      this.rendered = true;
      const root = this.shadowRoot;
      if (root === null) return;
      const title = value.root.title ?? value.root.id;
      root.innerHTML = "";
      const wrap = document.createElement("div");
      wrap.setAttribute("class", "st-dossier");
      const heading = document.createElement("h2");
      heading.textContent = title;
      const button = document.createElement("button");
      button.setAttribute("type", "button");
      button.textContent = "Choisir";
      button.addEventListener("click", () => {
        dispatchIntent(this, "choose-option", value.root.id, { title });
      });
      wrap.append(heading, button);
      root.append(wrap);
    }

    private renderEmpty(): void {
      const root = this.shadowRoot;
      if (root === null) return;
      const empty = document.createElement("div");
      empty.setAttribute("class", "st-dossier--empty");
      empty.textContent = "En attente de l’enveloppe.";
      root.append(empty);
    }

    private renderRefused(): void {
      this.rendered = true;
      const root = this.shadowRoot;
      if (root === null) return;
      root.innerHTML = "";
      const panel = document.createElement("div");
      panel.setAttribute("class", "st-element--refused");
      panel.textContent = this.runtime.diagnostics[0]?.message ?? "Enveloppe refusee.";
      root.append(panel);
    }
  }
  customElements.define("st-decision-dossier", DecisionDossier);
  patchElementApi("st-decision-dossier");
}
