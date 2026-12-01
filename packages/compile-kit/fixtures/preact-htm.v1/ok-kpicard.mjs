import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { KpiCard } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const value = signal(42);

export default function Island() {
  return html`<div><span>KPI</span><${KpiCard} value=${value.value} label="Revenu mensuel"><//></div>`;
}
