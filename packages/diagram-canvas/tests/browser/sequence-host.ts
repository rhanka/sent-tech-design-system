import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import type { DiagramSceneFigureProps } from "@sentropic/diagram-canvas/diagramSceneModel";
import { mount } from "svelte";
import { createApp, h } from "vue";
import SvelteFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import VueFigure from "../../../components-vue/src/DiagramSceneFigure.vue";

const PROFILE = "sequence@1";
const participant = (id: string, name: string, order: number) => ({
  id: `entity:${id}`, profile: PROFILE, type: "participant",
  attributes: { name: { kind: "text", value: name }, order: { kind: "quantity", value: order, unit: "index" } },
});
const message = (from: string, to: string, label: string, step: number, kind: string) => ({
  id: `relation:${from}.${to}.${step}`, profile: PROFILE, type: "message",
  endpoints: [{ role: "from", target: `entity:${from}` }, { role: "to", target: `entity:${to}` }],
  attributes: { label: { kind: "text", value: label }, kind: { kind: "enum", value: kind }, step: { kind: "quantity", value: step, unit: "index" } },
});

const semanticDocument = {
  documentId: "document:seq-host-surface", schemaVersion: { major: 1, minor: 1 }, revision: 0,
  profileRefs: [PROFILE], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
  entities: {
    "entity:client": participant("client", "Client", 0),
    "entity:gateway": participant("gateway", "Order fulfilment gateway", 1),
    "entity:store": participant("store", "Stock store", 2),
  },
  relations: {
    "relation:client.gateway.0": message("client", "gateway", "POST /checkout", 0, "sync"),
    "relation:gateway.store.1": message("gateway", "store", "reserve stock", 1, "async"),
    "relation:store.gateway.2": message("store", "gateway", "reserved", 2, "return"),
  },
};

const props = {
  document: semanticDocument, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
  presentation: { contractPin: "diagram-presentation@2", entities: {}, legends: {}, categoryTokens: [] },
  targetWidth: 1440,
} as unknown as DiagramSceneFigureProps;

const host = new URLSearchParams(location.search).get("host") === "vue" ? "vue" : "svelte";
const scene = document.querySelector("#scene")!;
if (new URLSearchParams(location.search).has("sizes")) {
  void import("./scene-sizes.js").then(({ showSizes }) => showSizes(props.document));
} else if (host === "vue") {
  const app = createApp({ render: () => h(VueFigure as never, props as never) });
  app.mount(scene);
} else {
  mount(SvelteFigure as never, { target: scene, props: props as never });
}
Object.assign(window, { sequenceHost: { host } });
