/**
 * P1 (review r1): the host locale reached the layout and the accessible step
 * table, but stopped before the paint-zoom resolve, so a French page painted a
 * role legend titled « Roles » beside a French table. The assertions below read
 * the legend the host paints, not the inputs it was given.
 */
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDocument,
  createProcessFlowExtension,
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  PROCESS_PROFILE_ID,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "../../../diagram-core/dist/index.js";
import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "./diagramCardModel.js";

afterEach(cleanup);

/** Two distinct step categories: the role legend paints only from two upwards. */
function categorisedProcess(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("locale-legend"), profileRefs: [PROCESS_PROFILE_ID] });
  const step = (id: string, name: string, kind: string, category: string) => ({
    id: entityRef(id),
    profile: PROCESS_PROFILE_ID,
    type: "step",
    attributes: { name: text(name), kind: enumeration(kind), category: text(category) },
  });
  return {
    ...base,
    entities: {
      "entity:s1": step("s1", "Submit", "start", "intake"),
      "entity:s2": step("s2", "Decision", "decision", "review"),
      "entity:s3": step("s3", "Done", "end", "delivery"),
    },
    relations: {
      "relation:s1.s2": { id: relationRef("s1.s2"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s1") }, { role: "target", target: entityRef("s2") }], attributes: { label: text("Route") } },
      "relation:s2.s3": { id: relationRef("s2.s3"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s2") }, { role: "target", target: entityRef("s3") }], attributes: { label: text("Go") } },
    },
    extensions: [createProcessFlowExtension({ direction: "LR" })],
  } as unknown as SemanticDocument;
}

function props(locale?: string): DiagramSceneFigureProps {
  return {
    document: categorisedProcess(),
    presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
    registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
    bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
    measureLines: cardLineMeasurer(),
    title: "Locale legend",
    ...(locale === undefined ? {} : { locale }),
  } as DiagramSceneFigureProps;
}

function legendTitle(container: HTMLElement): string {
  const legend = container.querySelector("[data-process-legend]");
  expect(legend, "no role legend painted").not.toBeNull();
  return legend!.querySelector(".st-diagramSceneFigure-legendTitle")!.textContent!.trim();
}

/**
 * Two connector styles on a v2 scene: the automatic link-style legend paints
 * with no authored legend, so its heading is the localised default.
 */
function twoStyleScene(): DiagramSceneFigureProps {
  const document = {
    documentId: "document:locale-link-legend",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    entities: {
      "entity:a": { id: entityRef("a"), profile: "generic@2", type: "node", attributes: { name: text("Alpha") } },
      "entity:b": { id: entityRef("b"), profile: "generic@2", type: "node", attributes: { name: text("Beta") } },
      "entity:c": { id: entityRef("c"), profile: "generic@2", type: "node", attributes: { name: text("Gamma") } },
    },
    relations: {
      "relation:a.b": { id: relationRef("a.b"), profile: "generic@2", type: "link", endpoints: [{ role: "source", target: entityRef("a") }, { role: "target", target: entityRef("b") }], attributes: { label: text("calls") } },
      "relation:b.c": { id: relationRef("b.c"), profile: "generic@2", type: "link", endpoints: [{ role: "source", target: entityRef("b") }, { role: "target", target: entityRef("c") }], attributes: { label: text("serves") } },
    },
    ports: {},
    resources: {},
    extensions: [],
  };
  return {
    document,
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {
        "occurrence:e.a": { form: "card", text: { title: "Alpha" } },
        "occurrence:e.b": { form: "card", text: { title: "Beta" } },
        "occurrence:e.c": { form: "card", text: { title: "Gamma" } },
      },
      relations: { "relation:b.c": { strokeStyle: "dashed" } },
      legends: {},
      categoryTokens: [],
    },
    registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
    bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    title: "Locale link legend",
  } as unknown as DiagramSceneFigureProps;
}

function linkLegendTitle(container: HTMLElement): string {
  const legend = container.querySelector("[data-scene-legend]");
  expect(legend, "no link legend painted").not.toBeNull();
  return legend!.querySelector(".st-diagramSceneFigure-legendTitle")!.textContent!.trim();
}

describe("DiagramSceneFigure paints its legends in the page locale (P1)", () => {
  it("titles the role legend « Rôles » on a French page", () => {
    const rendered = render(DiagramSceneFigure, props("fr-FR"));
    expect(legendTitle(rendered.container)).toBe("Rôles");
    expect(rendered.container.querySelector("[data-process-legend]")!.getAttribute("aria-label")).toBe("Rôles");
    expect(rendered.container.textContent).not.toContain("Roles");
  });

  it("keeps the English role legend when the page names no supported locale", () => {
    const rendered = render(DiagramSceneFigure, props());
    expect(legendTitle(rendered.container)).toBe("Roles");
  });

  it("does not let the default « Legend » heading override the localised one", () => {
    expect(linkLegendTitle(render(DiagramSceneFigure, twoStyleScene()).container)).toBe("Legend");
    const french = render(DiagramSceneFigure, { ...twoStyleScene(), locale: "fr-FR" } as DiagramSceneFigureProps);
    expect(linkLegendTitle(french.container)).toBe("Légende");
    expect(french.container.querySelector("[data-scene-legend]")!.getAttribute("aria-label")).toBe("Légende");
  });

  it("still honours a heading the host supplies", () => {
    const french = render(DiagramSceneFigure, {
      ...twoStyleScene(),
      locale: "fr-FR",
      labels: { legend: "Clé de lecture" },
    } as DiagramSceneFigureProps);
    expect(linkLegendTitle(french.container)).toBe("Clé de lecture");
  });
});
