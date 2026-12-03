// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  m3ProfileRegistry,
  shippedExecutorBindings,
  type SemanticDocument,
} from "../../diagram-core/dist/index.js";
import VueFigure from "./DiagramSceneFigure.vue";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.types.js";

afterEach(() => { globalThis.document.body.innerHTML = ""; });

const PROFILE = "sequence@1";
const participant = (id: string, name: string, order: number) => ({
  id: `entity:${id}`, profile: PROFILE, type: "participant",
  attributes: { name: { kind: "text", value: name }, order: { kind: "quantity", value: order, unit: "index" } },
} as const);
const message = (from: string, to: string, label: string, step: number, kind: string) => ({
  id: `relation:${from}.${to}`, profile: PROFILE, type: "message",
  endpoints: [{ role: "from", target: `entity:${from}` }, { role: "to", target: `entity:${to}` }],
  attributes: { label: { kind: "text", value: label }, kind: { kind: "enum", value: kind }, step: { kind: "quantity", value: step, unit: "index" } },
} as const);

const sceneDocument: SemanticDocument = {
  documentId: "document:seq-vue-host", schemaVersion: { major: 1, minor: 1 }, revision: 0,
  profileRefs: [PROFILE], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
  entities: {
    "entity:client": participant("client", "Client", 0),
    "entity:gateway": participant("gateway", "Gateway", 1),
  },
  relations: {
    "relation:client.gateway": message("client", "gateway", "POST /checkout", 0, "sync"),
    "relation:gateway.client": message("gateway", "client", "202 Accepted", 1, "return"),
  },
} as unknown as SemanticDocument;

const props = {
  document: sceneDocument, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
  presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
} as unknown as DiagramSceneFigureProps;

describe("DiagramSceneFigure sequence@1 host — Vue", () => {
  it("should paint the time-space matrix instead of component cards", async () => {
    const wrapper = mount(VueFigure, { props, attachTo: document.body });
    await nextTick();
    const scene = wrapper.element.querySelector("[data-sequence-scene]");
    expect(scene).not.toBeNull();
    expect(scene!.querySelectorAll("[data-sequence-lifeline]").length).toBe(2);
    expect(scene!.querySelectorAll("[data-sequence-message]").length).toBe(2);
    expect(wrapper.element.querySelector(".st-diagramCard")).toBeNull();
    wrapper.unmount();
  });

  it("should keep the chronological table fallback reachable", async () => {
    const wrapper = mount(VueFigure, { props, attachTo: document.body });
    await nextTick();
    const fallback = wrapper.element.querySelector(".st-diagramSequence-fallback");
    expect(fallback).not.toBeNull();
    expect(fallback!.textContent).toContain("POST /checkout");
    expect(fallback!.textContent).toContain("202 Accepted");
    wrapper.unmount();
  });
});
