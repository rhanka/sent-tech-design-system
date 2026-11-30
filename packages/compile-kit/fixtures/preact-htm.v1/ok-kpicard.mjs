import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { KpiCard } from "@sentropic/dataviz-preact";

const html = htm.bind(h);
const value = signal(42);

export default function Island() {
  const onSelect = () => {
    value.value += 1;
  };
  return html`<div><span>KPI</span><${KpiCard} value=${value.value} onSelect=${onSelect}><//></div>`;
}
