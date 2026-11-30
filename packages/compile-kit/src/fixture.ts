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
  return html\`<div><span>Barres</span><st-bar-chart id="ventes"></st-bar-chart></div>\`;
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
      id: "ventes",
      label: "Chiffre (M€)",
    },
  };
}

export function bpmnEnvelope(document: unknown): Record<string, unknown> {
  return { contract: "1.0", root: { component: "BpmnCanvas", document, id: "commande" } };
}

export const FIXTURE_BPMN_ISLAND = `import { h } from "preact";
import htm from "htm";

const html = htm.bind(h);

export default function Island() {
  return html\`<div><span>Processus</span><st-bpmn-canvas id="commande"></st-bpmn-canvas></div>\`;
}
`;
