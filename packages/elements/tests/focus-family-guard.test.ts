// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readDossierScene, resolveDossierScene } from "../src/focus-diagrams/diagram-source.js";

function makeFlowchartSection(id: string, source: string) {
  return {
    kind: "diagram" as const,
    id,
    targetRef: "decision-short2",
    alt: `Diagram ${id}`,
    syntax: "mermaid" as const,
    source,
  };
}

describe("Focus workflow family guard: process@1 must not describe components", () => {
  it("refuses a flowchart whose nodes are components even without call verbs (majority rule)", () => {
    const source = [
      "flowchart LR",
      'a["Auth service"]',
      'b["Billing API"]',
      'c["Ledger store"]',
      "a -->|Propose| b",
      "b -->|Persist| c",
    ].join("\n");
    expect(() => resolveDossierScene(makeFlowchartSection("bad-majority", source) as never)).toThrow(
      expect.objectContaining({ sectionId: "bad-majority", code: "diagram-source-unsupported" }),
    );
    expect(() => resolveDossierScene(makeFlowchartSection("bad-majority", source) as never)).toThrow(/generic@2/);
  });

  it("refuses a flowchart whose edge label is a call verb even when node names are steps (call-verb rule)", () => {
    const source = ["flowchart LR", 'a["Intake"]', 'b["Review"]', "a -->|appelle| b"].join("\n");
    expect(() => resolveDossierScene(makeFlowchartSection("bad-call-verb", source) as never)).toThrow(
      expect.objectContaining({ sectionId: "bad-call-verb", code: "diagram-source-unsupported" }),
    );
    expect(() => resolveDossierScene(makeFlowchartSection("bad-call-verb", source) as never)).toThrow(/generic@2/);
  });

  it("refuses a flowchart with French component labels and an English call verb", () => {
    const source = [
      "flowchart TB",
      'edge["Routeur principal"]',
      'core["Composant de calcul"]',
      'data["Base de données"]',
      "edge -->|calls| core",
      "core -->|returns| data",
    ].join("\n");
    expect(() => resolveDossierScene(makeFlowchartSection("bad-french", source) as never)).toThrow(/generic@2/);
  });

  it("refuses a process@1 scene (readDossierScene) whose majority of names match the vocabulary", () => {
    const scene = {
      documentId: "document:bad-scene",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["process@1"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [],
      entities: {
        "entity:a": { id: "entity:a", profile: "process@1", type: "step", attributes: { name: { kind: "text", value: "Cache applicatif" } } },
        "entity:b": { id: "entity:b", profile: "process@1", type: "step", attributes: { name: { kind: "text", value: "Serveur de messagerie" } } },
      },
      relations: {
        "relation:a.b": {
          id: "relation:a.b",
          profile: "process@1",
          type: "transition",
          endpoints: [{ role: "source", target: "entity:a" }, { role: "target", target: "entity:b" }],
          attributes: { label: { kind: "text", value: "Suivant" } },
        },
      },
    };
    expect(() => readDossierScene("bad-scene", scene)).toThrow(
      expect.objectContaining({ sectionId: "bad-scene", code: "diagram-source-unsupported" }),
    );
    expect(() => readDossierScene("bad-scene", scene)).toThrow(/generic@2/);
    expect(() => readDossierScene("bad-scene", scene)).toThrow(/process@1/);
  });

  it("accepts a genuine step sequence (no component words, no call verbs)", () => {
    const source = [
      "flowchart LR",
      'intake["Intake"]',
      'triage["Triage"]',
      'review["Review"]',
      "intake -->|Submit| triage",
      "triage -->|Approve| review",
    ].join("\n");
    const lowered = resolveDossierScene(makeFlowchartSection("good-flow", source) as never) as unknown as {
      profileRefs: string[];
    };
    expect(lowered.profileRefs).toEqual(["process@1"]);
  });

  it("accepts a workflow when only a minority of nodes match the vocabulary", () => {
    const source = [
      "flowchart LR",
      'a["Intake"]',
      'b["Review"]',
      'c["File report"]',
      "a -->|Next| b",
      "b -->|Next| c",
    ].join("\n");
    const lowered = resolveDossierScene(makeFlowchartSection("good-minority", source) as never) as unknown as {
      profileRefs: string[];
    };
    expect(lowered.profileRefs).toEqual(["process@1"]);
  });

  it("accepts component labels on a generic@2 architecture scene (guard only applies to process@1)", () => {
    const scene = {
      documentId: "document:arch-ok",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [],
      entities: {
        "entity:a": { id: "entity:a", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Auth service" } } },
        "entity:b": { id: "entity:b", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Ledger store" } } },
      },
      relations: {},
    };
    expect(readDossierScene("arch-ok", scene)).toEqual(scene);
  });

  it("matches vocabulary case-insensitively and across accents, on whole words only", () => {
    const bad = ["flowchart LR", 'a["BASE DE DONNÉES"]', 'b["API"]', "a -->|Next| b"].join("\n");
    expect(() => resolveDossierScene(makeFlowchartSection("bad-case", bad) as never)).toThrow(/generic@2/);

    const good = ["flowchart LR", 'a["Analyze request"]', 'b["Archive file"]', "a -->|Proceed| b"].join("\n");
    // Only the second node matches (file) -> 1 of 2 is not a strict majority.
    const lowered = resolveDossierScene(makeFlowchartSection("good-boundary", good) as never) as unknown as {
      profileRefs: string[];
    };
    expect(lowered.profileRefs).toEqual(["process@1"]);
  });
});
