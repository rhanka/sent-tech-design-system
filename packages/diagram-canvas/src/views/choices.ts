import type { LayoutId, NotationId } from "./index.js";
import type { Graph } from "./model.js";

export const layoutNames = {
  architecture: ["Architecture", "Architecture"],
  workflow: ["Workflow", "Étapes"],
  dataflow: ["Data flow", "Flux de données"],
  sequence: ["Sequence", "Séquence"],
  lifecycle: ["Lifecycle", "Cycle de vie"],
  erd: ["Entity relationship", "Entités et relations"],
  class: ["Class", "Classes"],
  tree: ["Tree", "Arbre"],
  timeline: ["Timeline", "Chronologie"],
  file: ["File positions", "Positions du fichier"],
} as const satisfies Record<LayoutId, readonly [string, string]>;

export const notationNames = {
  atlas: ["Atlas", "Atlas"],
  archimate: ["ArchiMate", "ArchiMate"],
  bpmn: ["BPMN", "BPMN"],
  simple: ["Simple", "Simple"],
} as const satisfies Record<NotationId, readonly [string, string]>;

export function missingLayoutData(layout: LayoutId, graph: Graph, positioned: boolean) {
  const parents = new Set(graph.cards.map(card => card.parent));
  const leaves = graph.cards.filter(card => !parents.has(card.id) && !card.attach && !card.junctionFor);
  switch (layout) {
    case "file": return positioned ? undefined : "file-positions";
    case "timeline":
      return leaves.length && leaves.every(card => Number.isFinite(card.start)) ? undefined : "dates";
    case "class":
    case "erd":
      return leaves.some(card => card.rows?.length || card.pins?.hasFieldRows === true) ? undefined : "rows";
    case "sequence": {
      const ids = new Set(leaves.map(card => card.id));
      const messages = graph.links.filter(link => ids.has(link.from) && ids.has(link.to));
      return messages.length && messages.every(link => Number.isFinite(link.messageOrder)) ? undefined : "message-order";
    }
  }
}
