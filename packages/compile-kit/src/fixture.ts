// Editable L1b fixtures: admitted htm islands mounted through the private
// pack. Button/Badge click updates a signal; a distinct source edit changes
// visible text; the bar island mounts st-bar-chart with its data through the
// envelope property. All imports resolve to the trusted pack manifest.

export const FIXTURE_BUTTON_BADGE = `import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { Badge, Button } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const count = signal(0);

export default function Island() {
  return html\`<div><span>Compteur</span><\${Badge} tone="info">\${count.value}<//><\${Button} onClick=\${() => { count.value += 1; }}>Plus<//></div>\`;
}
`;

export const FIXTURE_BUTTON_BADGE_EDITED = `import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { Badge, Button } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const count = signal(0);

export default function Island() {
  return html\`<div><span>Compteur modifie</span><\${Badge} tone="success">\${count.value}<//><\${Button} onClick=\${() => { count.value += 1; }}>Plus<//></div>\`;
}
`;

export const FIXTURE_BAR_ISLAND = `import { h } from "preact";
import htm from "htm";

const html = htm.bind(h);

export default function Island() {
  return html\`<div><span>Barres</span>\${h("st-bar-chart", { id: "ventes" })}</div>\`;
}
`;

export function barEnvelope(): Record<string, unknown> {
  return {
    contract: "1.0",
    root: {
      component: "BarChart",
      data: [
        { label: "T1", value: 12 },
        { label: "T2", value: 18 },
        { label: "T3", value: 9 },
      ],
      dataLabels: true,
      // The envelope schema pins root.id to "root": the DOM mount id lives
      // on the host element ("ventes"), not in the envelope.
      id: "root",
      label: "Chiffre (M€)",
    },
  };
}

export const FIXTURE_KPI_ISLAND = `import { h } from "preact";
import htm from "htm";
import { signal } from "@preact/signals";
import { KpiCard } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const value = signal(42);

export default function Island() {
  return html\`<div><span>Indicateur</span><\${KpiCard} value=\${value.value} label="Revenu mensuel"><//></div>\`;
}
`;

export const FIXTURE_DATATABLE_ISLAND = `import { h } from "preact";
import htm from "htm";
import { DataTable } from "@sentropic/design-system-preact";

const html = htm.bind(h);
const columns = [
  { key: "label", label: "Nom" },
  { key: "id", label: "ID" },
];
const rows = [
  { id: "1", label: "Alpha" },
  { id: "2", label: "Beta" },
];

export default function Island() {
  return html\`<div><span>Lignes</span><\${DataTable} columns=\${columns} rows=\${rows}><//></div>\`;
}
`;

export const FIXTURE_SCORECARD_ISLAND = `import { h } from "preact";
import htm from "htm";
import { ScoreCard, createDashboardStore } from "@sentropic/dataviz-preact";

const html = htm.bind(h);
const store = createDashboardStore({
  model: {
    dimensions: [{ id: "month", label: "Month", type: "discrete" }],
    measures: [{ id: "rev", label: "Revenue", aggregation: "sum" }],
  },
  data: [
    { month: "Jan", rev: 70 },
    { month: "Feb", rev: 50 },
  ],
});

export default function Island() {
  return html\`<div><span>Tableau</span><\${ScoreCard} store=\${store} measure="rev" label="Total rev" sparklineDimension="month"><//></div>\`;
}
`;

export function bpmnEnvelope(document: unknown): Record<string, unknown> {
  // The envelope schema pins root.id to "root": the DOM mount id lives on
  // the host element ("commande"), not in the envelope.
  return { contract: "1.0", root: { component: "BpmnCanvas", document, id: "root" } };
}

export const FIXTURE_BPMN_ISLAND = `import { h } from "preact";
import htm from "htm";

const html = htm.bind(h);

export default function Island() {
  return html\`<div><span>Processus</span>\${h("st-bpmn-canvas", { id: "commande" })}</div>\`;
}
`;
