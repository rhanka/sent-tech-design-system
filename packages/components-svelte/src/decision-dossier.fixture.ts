/** Synthetic dossier shared by the browser-side and the server-side tests. */
import type { DossierDocument } from "@sentropic/diagram-canvas/decision-dossier";

const entity = (id: string, type: string) =>
  [`entity:${id}`, { id: `entity:${id}`, profile: "generic@2", type, attributes: { name: { kind: "text", value: id } } }] as const;
export const scene = {
  documentId: "document:queue", schemaVersion: {"major":1,"minor":1}, revision: 1, profileRefs: ["generic@2"], typeDefinitions: {},
  entities: Object.fromEntries([entity("Platform", "container"), entity("Queue", "node"), entity("Client", "node")]),
  relations: {
    "relation:in": { id: "relation:in", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:Platform" }, { role: "child", target: "entity:Queue" }], attributes: {} },
  },
  ports: {}, resources: {}, extensions: [],
};
export const sample = (): DossierDocument => ({
  ref: "decision:queue",
  cursor: "round:1",
  title: "Choose a queue",
  subject: "The platform needs **one** queue.",
  context: { body: "Two candidates.\n\n- Alpha\n- Beta", visuals: [{ id: "platform", kind: "diagram", title: "Platform map", scene }] },
  questions: [
    {
      id: "q-engine", question: "Which engine?", shortTitle: "Engine", recommendedOptionId: "alpha", recommendation: "Alpha is already in use.",
      visuals: [{ id: "latency", kind: "chart", title: "Latency by engine", chart: "bar", props: { data: [{ label: "Alpha", value: 4 }, { label: "Beta", value: 9 }] } }],
      options: [
        { id: "alpha", label: "Alpha", consequence: "No migration.", visuals: [{ id: "shot", kind: "image", src: "./alpha.png", alt: "Alpha console" }] },
        { id: "beta", label: "Beta", body: "<img src=x onerror=alert(1)>" },
      ],
    },
    { id: "q-region", question: "Which region?", options: [{ id: "north", label: "North" }, { id: "south", label: "South" }] },
  ],
  annexes: [{ id: "costs", title: "Costs", visuals: [{ id: "kpi", kind: "component", name: "Kpi", props: { value: 12, label: "Monthly cost", onclick: "alert(1)", style: "color:red" } }] }],
});
