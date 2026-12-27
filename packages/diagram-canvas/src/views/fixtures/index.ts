export { bpmnFixtures } from "./bpmn.js";
export { files } from "./files.js";
export { long as stressGraph } from "./stress.js";
import type { Graph, LayoutId, NotationId } from "../index.js";
import { order } from "./order.js";
import { paymentTypes, cacheMiss, organisation, incident, orderTables, webApp, agentFlow, analytics, agentRun } from "./examples.js";

export interface ViewFixture {
  readonly id: string;
  readonly title: string;
  readonly layout: LayoutId;
  readonly label: number;
  readonly graph: Graph;
}
export const fixtureNotations: readonly NotationId[] = ["simple", "atlas", "archimate", "bpmn"];
export const viewFixtures: readonly ViewFixture[] = [
  { id: "workflow", title: "Agent avec outils", graph: agentFlow, layout: "workflow", label: 22 },
  { id: "dataflow", title: "Mesure d’audience", graph: analytics, layout: "dataflow", label: 22 },
  { id: "lifecycle", title: "Vie d’une tâche d’agent", graph: agentRun, layout: "lifecycle", label: 20 },
  { id: "order", title: "Traiter une commande", graph: order, layout: "workflow", label: 22 },
  { id: "sequence", title: "Lecture avec cache absent", graph: cacheMiss, layout: "sequence", label: 20 },
  { id: "tree", title: "Plateforme de paiement", graph: organisation, layout: "tree", label: 18 },
  { id: "timeline", title: "Incident de paiement", graph: incident, layout: "timeline", label: 18 },
  { id: "class", title: "Types de paiement", graph: paymentTypes, layout: "class", label: 20 },
  { id: "erd", title: "Tables des commandes", graph: orderTables, layout: "erd", label: 16 },
  { id: "architecture", title: "Application web", graph: webApp, layout: "architecture", label: 22 },
];
