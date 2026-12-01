import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { DataTable } from "@sentropic/design-system-preact";
import { Button } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const columns = [
  { key: "label", label: "Nom" },
  { key: "id", label: "ID" },
];
const rows = signal([
  { id: "1", label: "Alpha" },
  { id: "2", label: "Beta" },
]);
const selected = signal(["1"]);

const onRow = (row) => {
  selected.value = [row.id];
};

export default function Island() {
  return html`<div><span>Lignes</span><${Button} onClick=${() => onRow({ id: "2", label: "Beta" })}>Choisir<//><${DataTable} columns=${columns} rows=${rows.value} selectedIds=${selected.value} onSelectionChange=${(ids) => { selected.value = ids; }}><//></div>`;
}
