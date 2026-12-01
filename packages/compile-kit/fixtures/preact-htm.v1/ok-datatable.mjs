import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { DataTable } from "@sentropic/dataviz-preact";
import { Button } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const rows = signal([
  { id: 1, label: "Alpha" },
  { id: 2, label: "Beta" },
]);
const selected = signal(1);

export default function Island() {
  const onRow = (id) => {
    selected.value = id;
  };
  return html`<div><span>Rows</span><${Button} onClick=${() => onRow(2)}>Select<//><${DataTable} rows=${rows.value} selected=${selected.value} onRow=${onRow}><//></div>`;
}
