// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readDossierScene, resolveDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";

const PRESENTATION = "sentropic:diagram-presentation";

function fnv1a64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let hash = 0xcbf2_9ce4_8422_2325n;
  const prime = 0x0000_0100_0000_01b3n;
  const mask = 0xffff_ffff_ffff_ffffn;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * prime) & mask;
  }
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function makeExt(payload: unknown) {
  const source = JSON.stringify(payload);
  return {
    namespace: PRESENTATION,
    schemaVersion: "2",
    scope: { kind: "document" },
    validation: "validated",
    contentHash: fnv1a64(source),
    source,
  };
}

/** One node per card, so an entity key is also its occurrence. */
function generic2Scene(
  presentation: Record<string, unknown>,
  names: readonly string[] = ["Core API", "Ledger DB"],
) {
  const entities: Record<string, unknown> = {};
  const baseEntities = (presentation["entities"] as Record<string, Record<string, unknown>> | undefined) ?? {};
  const presentedEntities: Record<string, Record<string, unknown>> = { ...baseEntities };
  names.forEach((name, index) => {
    const id = `entity:n${index}`;
    entities[id] = { id, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: name } } };
    const existing = presentedEntities[id] ?? {};
    const existingText = (existing["text"] as Record<string, unknown> | undefined) ?? {};
    presentedEntities[id] = {
      ...existing,
      text: {
        kicker: "Service",
        body: `Handles ${name}`,
        ...existingText,
      },
    };
  });
  return {
    documentId: "document:focus-origin",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [makeExt({ ...presentation, entities: presentedEntities })],
    entities,
    relations: {},
  };
}

function svgTexts(svg: string): readonly string[] {
  return [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/gs)].map((match) =>
    match[1]!.replace(/<[^>]+>/g, "").replaceAll("&amp;", "&").replaceAll("&#183;", "·"),
  );
}

describe("native component origin on generic@2 / archimate@2 cards", () => {
  it("accepts a closed origin field and renders it as one muted footer line « repo · path »", () => {
    const scene = readDossierScene("origin-ok", generic2Scene({
      anatomy: "v2",
      entities: {
        "entity:n0": {
          text: { kicker: "Service", body: "Routes traffic" },
          origin: { repo: "k8s", path: "deploy/k8s/base" },
        },
        "entity:n1": {
          text: { kicker: "Storage", body: "Keeps records" },
          origin: { repo: "sentropic", path: "packages/cluster-mesh" },
        },
      },
    }));
    const prep = prepareDossierDiagram("origin-ok", "Origin", scene);
    const texts = svgTexts(prep.expanded.svg);
    expect(texts).toContain("k8s · deploy/k8s/base");
    expect(prep.expanded.svg).toContain("st-diagramCard-footer--muted");
    expect(prep.expanded.svg).toContain("var(--st-component-diagramCard-secondaryText, var(--st-semantic-text-secondary))");
    // Stays on compact v2 width (352 px) without falling back to v1 (460 px),
    // and keeps the full origin value in the accessible text.
    const originNode = prep.expanded.scene.nodes.find((node) => node.occurrence === "occurrence:e.n0");
    expect(originNode).toBeDefined();
    expect(originNode!.rect.width).toBe(352);
    expect(prep.expanded.svg).toContain("sentropic · packages/cluster-mesh");
  });

  it("accepts a repo-only origin and keeps the line to the repo", () => {
    const scene = readDossierScene("origin-repo", generic2Scene({
      anatomy: "v2",
      entities: { "entity:n0": { origin: { repo: "k8s" } } },
    }));
    const prep = prepareDossierDiagram("origin-repo", "Origin", scene);
    expect(svgTexts(prep.expanded.svg)).toContain("k8s");
  });

  it("refuses unknown origin keys, empty strings, non-strings and over-long values", () => {
    const payload = (origin: unknown) => generic2Scene({ anatomy: "v2", entities: { "entity:n0": { origin } } });
    for (const origin of [
      { repo: "sentropic", branch: "main" },
      { repo: "" },
      { repo: 42 },
      { repo: "sentropic", path: "" },
      { repo: "x".repeat(200) },
      { repo: "sentropic", path: "y".repeat(400) },
      "sentropic",
    ]) {
      expect(() => readDossierScene("origin-bad", payload(origin))).toThrow(
        expect.objectContaining({ sectionId: "origin-bad", code: "diagram-source-unsupported" }),
      );
    }
  });

  it("truncates the path from the left at 360 px, never the repo, and keeps the full value in the accessible text", () => {
    const path = "packages/design-system/src/components/diagram-scene-figure/nested/deep/path/file.ts";
    const scene = readDossierScene("origin-narrow", generic2Scene({
      anatomy: "v2",
      entities: { "entity:n0": { origin: { repo: "sentropic", path } } },
    }));
    const prep = prepareDossierDiagram("origin-narrow", "Origin", scene, { targetWidth: 360 });
    const texts = svgTexts(prep.expanded.svg);
    const matchingLines = texts.filter((text) => text.includes("sentropic ·"));
    expect(matchingLines, `expected one origin line among ${JSON.stringify(texts)}`).toHaveLength(1);
    const line = matchingLines[0]!;
    expect(line.startsWith("sentropic · \u2026")).toBe(true);
    expect(line.endsWith("file.ts")).toBe(true);
    expect(line.length).toBeLessThan("sentropic · ".length + path.length);
    // The complete value stays available to assistive technology (<title>/<desc>/aria-description).
    expect(prep.expanded.svg).toContain(`sentropic · ${path}`);
  });

  it("renders origin on archimate@2 cards as well", () => {
    const scene = readDossierScene("arch-origin", {
      documentId: "document:arch-origin",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["archimate@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [makeExt({
        anatomy: "v2",
        entities: {
          "entity:node": {
            text: { kicker: "Node", body: "Hosts cluster" },
            origin: { repo: "k8s", path: "deploy/k8s/base" },
          },
        },
      })],
      entities: {
        "entity:node": {
          id: "entity:node",
          profile: "archimate@2",
          type: "node",
          attributes: { name: { kind: "text", value: "Cluster" }, layer: { kind: "enum", value: "technology" }, aspect: { kind: "enum", value: "active" } },
        },
      },
      relations: {},
    });
    const prep = prepareDossierDiagram("arch-origin", "ArchiMate Origin", scene);
    expect(svgTexts(prep.expanded.svg)).toContain("k8s · deploy/k8s/base");
  });
});

describe("16:9 architecture composition in Focus", () => {
  const sixCards = ["Ingress", "Core API", "Ledger DB", "Queue", "Worker", "Archive"];

  it("defaults a generic@2 wide view to a 16:9 nominal composition", () => {
    const scene = readDossierScene("aspect-default", generic2Scene({ anatomy: "v2", entities: {} }, sixCards));
    const prep = prepareDossierDiagram("aspect-default", "Wide", scene);
    expect(prep.layout.hints?.composition?.aspect).toBe("16:9");
  });

  it("keeps the narrow view (< 900 px) out of the 16:9 composition and single-column", () => {
    const scene = readDossierScene("aspect-narrow", generic2Scene({ anatomy: "v2", entities: {} }, sixCards));
    const narrow = prepareDossierDiagram("aspect-narrow", "Narrow", scene, { targetWidth: 390 });
    expect(narrow.layout.hints?.composition?.aspect ?? "free").toBe("free");
    const cards = narrow.expanded.scene.nodes.filter((node) => node.kind === "card");
    expect(new Set(cards.map((card) => card.rect.x)).size).toBe(1);
  });

  it("lets a presentation declare aspect 16:9 or free explicitly", () => {
    const free = readDossierScene("aspect-free", generic2Scene({ anatomy: "v2", aspect: "free", entities: {} }, sixCards));
    expect(prepareDossierDiagram("aspect-free", "Free", free).layout.hints?.composition?.aspect).toBe("free");
    const sixteen = readDossierScene("aspect-16", generic2Scene({ anatomy: "v2", aspect: "16:9", entities: {} }, sixCards));
    expect(prepareDossierDiagram("aspect-16", "16:9", sixteen).layout.hints?.composition?.aspect).toBe("16:9");
  });

  it("refuses an unknown aspect word and accepts the option on archimate@2", () => {
    expect(() => readDossierScene("aspect-bad", generic2Scene({ anatomy: "v2", aspect: "21:9" }))).toThrow(
      expect.objectContaining({ sectionId: "aspect-bad", code: "diagram-source-unsupported" }),
    );
    const archScene = readDossierScene("arch-aspect", {
      documentId: "document:arch-aspect",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["archimate@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [makeExt({
        anatomy: "v2",
        aspect: "16:9",
        entities: {
          "entity:a": { text: { kicker: "Component", body: "Receives requests" } },
          "entity:b": { text: { kicker: "Service", body: "Processes jobs" } },
        },
      })],
      entities: {
        "entity:a": {
          id: "entity:a",
          profile: "archimate@2",
          type: "application-component",
          attributes: { name: { kind: "text", value: "Gateway" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "active" } },
        },
        "entity:b": {
          id: "entity:b",
          profile: "archimate@2",
          type: "application-service",
          attributes: { name: { kind: "text", value: "Worker" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "behaviour" } },
        },
      },
      relations: {},
    });
    expect(prepareDossierDiagram("arch-aspect", "ArchiMate Aspect", archScene).layout.hints?.composition?.aspect).toBe("16:9");
  });

  it("keeps the static SVG wide variant and the narrow variant on distinct compositions", () => {
    const out = renderDossierDiagramSvg({
      id: "aspect-svg",
      alt: "Aspect",
      scene: generic2Scene({ anatomy: "v2", entities: {} }, sixCards),
    });
    // The wide drawing is the wider of the two: the 16:9 packing spends its
    // slack on columns, the narrow one stacks in a single column.
    const wideBox = out.wide.expandedSvg.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number);
    const narrowBox = out.narrow.expandedSvg.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number);
    expect(wideBox[2]! / wideBox[3]!).toBeGreaterThan(narrowBox[2]! / narrowBox[3]!);
  });
});

describe("process@1 actor exchange guard", () => {
  const step = (id: string, name: string) => ({
    id: `entity:${id}`,
    profile: "process@1",
    type: "step",
    attributes: { name: { kind: "text", value: name } },
  });
  const lane = (id: string, name: string, order: number) => ({
    id: `entity:${id}`,
    profile: "process@1",
    type: "lane",
    attributes: { name: { kind: "text", value: name }, order: { kind: "quantity", unit: "index", value: order } },
  });
  const transition = (from: string, to: string, label: string) => ({
    id: `relation:${from}.${to}`,
    profile: "process@1",
    type: "transition",
    endpoints: [{ role: "source", target: `entity:${from}` }, { role: "target", target: `entity:${to}` }],
    attributes: { label: { kind: "text", value: label } },
  });
  const inLane = (laneId: string, stepId: string) => ({
    id: `relation:${laneId}.${stepId}`,
    profile: "process@1",
    type: "inLane",
    endpoints: [{ role: "lane", target: `entity:${laneId}` }, { role: "step", target: `entity:${stepId}` }],
    attributes: {},
  });

  const scene = (entities: Record<string, unknown>, relations: Record<string, unknown>) => ({
    documentId: "document:actor-exchange",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["process@1"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [],
    entities,
    relations,
  });

  it("refuses a process@1 scene whose steps are attributed to lanes (actor exchange) and points to sequence@1", () => {
    const customerSends = scene(
      {
        "entity:client": lane("client", "Client", 0),
        "entity:back": lane("back", "Back-office", 1),
        "entity:order": step("order", "Passer commande"),
        "entity:confirm": step("confirm", "Confirmer"),
      },
      {
        "relation:client.order": inLane("client", "order"),
        "relation:back.confirm": inLane("back", "confirm"),
        "relation:order.confirm": transition("order", "confirm", "transmet"),
      },
    );
    expect(() => readDossierScene("actor-exchange", customerSends)).toThrow(
      expect.objectContaining({ sectionId: "actor-exchange", code: "diagram-source-unsupported" }),
    );
    expect(() => readDossierScene("actor-exchange", customerSends)).toThrow(/sequence@1/);
  });

  it("refuses a Mermaid flowchart whose steps carry actor attribution", () => {
    const source = [
      "flowchart LR",
      'client["Client"]',
      'back["Back-office"]',
      'order["Passer commande"]',
      'confirm["Confirmer"]',
      "client -->|demande| order",
      "order -->|transmet| confirm",
    ].join("\n");
    expect(() =>
      resolveDossierScene({
        kind: "diagram",
        id: "actor-flow",
        targetRef: "decision-short2",
        alt: "Actor flow",
        syntax: "mermaid",
        source,
      } as never),
    ).toThrow(/sequence@1/);
  });

  it("keeps a genuine single-actor step workflow accepted", () => {
    const workflow = scene(
      {
        "entity:intake": step("intake", "Intake"),
        "entity:triage": step("triage", "Triage"),
        "entity:review": step("review", "Review"),
      },
      {
        "relation:intake.triage": transition("intake", "triage", "Soumettre"),
        "relation:triage.review": transition("triage", "review", "Approuver"),
      },
    );
    expect(readDossierScene("single-actor", workflow)).toEqual(workflow);
  });

  it("keeps a workflow whose steps all belong to one lane accepted", () => {
    const workflow = scene(
      {
        "entity:back": lane("back", "Back-office", 0),
        "entity:intake": step("intake", "Intake"),
        "entity:triage": step("triage", "Triage"),
      },
      {
        "relation:back.intake": inLane("back", "intake"),
        "relation:back.triage": inLane("back", "triage"),
        "relation:intake.triage": transition("intake", "triage", "Suite"),
      },
    );
    expect(readDossierScene("one-lane", workflow)).toEqual(workflow);
  });
});
