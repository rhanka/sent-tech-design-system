import { describe, expect, it } from "vitest";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { DossierDiagramError, resolveDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";
import type { DiagramNode } from "@sentropic/focus";

const PROFILE = "sequence@1";

const participant = (id: string, name: string, order: number) => ({
  id: `entity:${id}`,
  profile: PROFILE,
  type: "participant",
  attributes: { name: { kind: "text", value: name }, order: { kind: "quantity", value: order, unit: "index" } },
});

const message = (
  id: string,
  from: string,
  to: string,
  label: string,
  step: number,
  kind = "sync",
  extra: Record<string, unknown> = {},
) => ({
  id: `relation:${id}`,
  profile: PROFILE,
  type: "message",
  endpoints: [
    { role: "from", target: `entity:${from}` },
    { role: "to", target: `entity:${to}` },
  ],
  attributes: {
    label: { kind: "text", value: label },
    kind: { kind: "enum", value: kind },
    step: { kind: "quantity", value: step, unit: "index" },
    ...extra,
  },
});

/** Three lifelines, one sync call, one async notification and one return. */
function sequenceScene(): Record<string, unknown> {
  return {
    documentId: "document:seq-checkout",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: [PROFILE],
    typeDefinitions: {},
    entities: {
      "entity:client": participant("client", "Client", 0),
      "entity:gateway": participant("gateway", "Gateway", 1),
      "entity:store": participant("store", "Store", 2),
    },
    relations: {
      "relation:client.gateway": message("client.gateway", "client", "gateway", "POST /checkout", 0, "sync", {
        activate: { kind: "boolean", value: true },
      }),
      "relation:gateway.store": message("gateway.store", "gateway", "store", "reserve stock", 1, "async"),
      "relation:store.gateway": message("store.gateway", "store", "gateway", "reserved", 2, "return"),
    },
    ports: {},
    resources: {},
    extensions: [],
  };
}

const sectionWith = (scene: Record<string, unknown>): DiagramNode =>
  ({ kind: "diagram", id: "seq", targetRef: "decision-1", alt: "Sequence", scene }) as unknown as DiagramNode;

describe("Focus dossier sequence@1", () => {
  it("accepts a sequence@1 scene through resolveDossierScene", () => {
    const scene = resolveDossierScene(sectionWith(sequenceScene()));
    expect(scene.profileRefs).toStrictEqual([PROFILE]);
  });

  it("refuses a sequence@1 scene that carries an extension", () => {
    const scene = { ...sequenceScene(), extensions: [{ namespace: "x", schemaVersion: "2", scope: { kind: "document" }, validation: "validated", contentHash: "h", source: "{}" }] };
    expect(() => resolveDossierScene(sectionWith(scene))).toThrow(DossierDiagramError);
  });

  it("paints the time-space matrix instead of component cards", () => {
    const prep = prepareDossierDiagram("seq", "Checkout", sequenceScene() as unknown as Parameters<typeof prepareDossierDiagram>[2]);
    expect(prep.expanded.svg).toContain('class="st-diagramSequence"');
    expect(prep.expanded.svg).toContain("data-sequence-lifeline=");
    expect(prep.expanded.svg).toContain("data-sequence-message=");
    expect(prep.expanded.svg).not.toContain("st-diagramCard-icon");
    expect(prep.expanded.svg).not.toContain("data-toggle");
  });

  it("emits the wide 16:9 and narrow 9:16 variants from one scene", () => {
    const variants = renderDossierDiagramSvg({ id: "seq", alt: "Checkout", scene: sequenceScene() });
    expect(variants.wide.expandedSvg).toContain("data-sequence-lifeline=");
    expect(variants.narrow.expandedSvg).toContain("data-sequence-lifeline=");
    const countOf = (svg: string, marker: string): number => svg.match(new RegExp(marker, "g"))?.length ?? 0;
    expect(countOf(variants.narrow.expandedSvg, "data-sequence-message="))
      .toBe(countOf(variants.wide.expandedSvg, "data-sequence-message="));
  });
});
