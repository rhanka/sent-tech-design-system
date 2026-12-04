import { Component, ElementRef, inject, provideZonelessChangeDetection } from "@angular/core";
import "@angular/compiler";
import { createApplication } from "@angular/platform-browser";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { mount } from "svelte";
import { createApp, h } from "vue";
import { mountDossier } from "@sentropic/design-system-elements/dossier-mount";
import SvelteHost from "./SvelteHost.svelte";

const params = new URLSearchParams(location.search);
const { doc, lineage, barEnvelope } = await fetch(params.has("documented") ? "/payload.json?documented" : "/payload.json")
  .then((response) => response.json());
const { framework, theme } = Object.fromEntries(params);
const element = document.querySelector("eval-host");
const intents = [];
window.intents = intents;
element.addEventListener("st-intent", (event) => intents.push(event.detail));

function attach(host) {
  document.documentElement.dataset.colorMode = theme;
  host.setAttribute("data-st-dossier-page", "");
  host.dataset.stTheme = "sent-tech";
  host.dataset.colorMode = theme;
  const dossier = mountDossier(host);
  dossier.render(doc, { lineage: new Map([["lineage", lineage]]) });

  const figure = document.createElement("figure");
  figure.style.marginInline = 0;
  const label = document.createElement("figcaption");
  label.textContent = "Couverture du pilote synthétique · sorties évaluées / sorties admissibles";
  const chart = document.createElement("st-bar-chart");
  chart.envelope = barEnvelope;
  chart.hostConfig = { theme: "sent-tech", colorScheme: theme, locale: "fr" };
  figure.append(label, chart);
  host.querySelector("[data-st-diagram]").after(figure);
  return () => dossier.destroy();
}

switch (framework) {
  case "svelte":
    mount(SvelteHost, { target: element, props: { attach } });
    break;
  case "react": {
    const ref = (host) => host === null ? undefined : attach(host);
    createRoot(element).render(createElement("main", { ref }));
    break;
  }
  case "vue":
    createApp({ setup: () => () => h("main", { ref: (host) => host && attach(host) }) }).mount(element);
    break;
  case "angular": {
    class AngularHost {
      host = inject(ElementRef);
      ngAfterViewInit() { this.detach = attach(this.host.nativeElement.querySelector("main")); }
      ngOnDestroy() { this.detach(); }
    }
    const angularHost = Component({ selector: "eval-host", template: "<main></main>" })(AngularHost);
    const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
    app.bootstrap(angularHost, element);
    break;
  }
  default:
    throw new Error(`Unknown browser host ${framework}`);
}
