export { long as stressGraph } from "./stress.js";
import type { Graph, LayoutId, NotationId } from "../index.js";
import { order } from "./order.js";
import { webApp, agentFlow, analytics, agentRun } from "./examples.js";

export interface ViewFixture {
  readonly id: string;
  readonly title: string;
  readonly layout: LayoutId;
  readonly label: number;
  readonly graph: Graph;
}
export const fixtureNotations: readonly NotationId[] = ["simple", "atlas", "archimate"];
export const viewFixtures: readonly ViewFixture[] = [
  { id: "workflow", title: "Agent avec outils", graph: agentFlow, layout: "workflow", label: 22 },
  { id: "dataflow", title: "Mesure d’audience", graph: analytics, layout: "dataflow", label: 22 },
  { id: "lifecycle", title: "Vie d’une tâche d’agent", graph: agentRun, layout: "lifecycle", label: 20 },
  { id: "order", title: "Traiter une commande", graph: order, layout: "workflow", label: 22 },
  { id: "architecture", title: "Application web", graph: webApp, layout: "architecture", label: 22 },
];
