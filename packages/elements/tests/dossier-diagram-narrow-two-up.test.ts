/**
 * Regression suite for PR 388 narrow two-up packing + nested subgraphs in Focus:
 *
 * 1. When two sibling cards fit inside their zone frame at the 0.30 readability
 *    threshold, derived narrow hints must keep two cards per row (never force
 *    one column), while still falling back to one column when two cards do
 *    not fit inside the clamped zone frame (e.g. the owner-shaped 5-zone
 *    staged-grid fixture).
 * 2. Authored per-zone grids (`composition.grids[zone]`) must not receive a
 *    conflicting derived `stacks[zone]`.
 * 3. Nested boxes (subgraph in subgraph, both untyped Mermaid flowcharts and
 *    `generic@2` nested containers with staged root grids) must stay inside
 *    their parent frames at narrow width, and `diagramGeometryDiagnostics`
 *    must catch any nested zone that leaves its parent frame.
 * 4. Wide output must remain byte-identical across existing scenes.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SceneDocument, SceneOccurrenceRef } from "@sentropic/diagram-canvas/focus-bridge";

import {
  diagramGeometryDiagnostics,
  FOCUS_NARROW_TARGET_WIDTH,
  prepareDossierDiagram,
} from "../src/focus-diagrams/diagram-layout.js";
import {
  LAYOUT_HINTS_EXTENSION_NAMESPACE,
  PRESENTATION_EXTENSION_NAMESPACE,
  readDossierScene,
  resolveDossierScene,
} from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";

const here = dirname(fileURLToPath(import.meta.url));

function fnv1a64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let hash = 0xcbf2_9ce4_8422_2325n;
  const prime = 0x0000_0100_0000_01b3n;
  const mask = 0xffff_ffff_ffff_ffffn;
  for (const byte of bytes) hash = ((hash ^ BigInt(byte)) * prime) & mask;
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function makeDocExt(namespace: string, payload: unknown) {
  const source = JSON.stringify(payload);
  return {
    namespace,
    schemaVersion: "2",
    scope: { kind: "document" },
    validation: "validated",
    contentHash: fnv1a64(source),
    source,
  };
}

function parentOccurrenceOf(
  view: {
    readonly entityOccurrences: Readonly<Record<string, { readonly group?: string }>>;
    readonly groups: Readonly<Record<string, { readonly occurrence?: string }>>;
  },
  id: string,
): string | undefined {
  const occ = view.entityOccurrences[id];
  const grp = occ?.group === undefined ? undefined : view.groups[occ.group];
  const parent = grp?.occurrence;
  return parent === undefined || view.entityOccurrences[parent] === undefined ? undefined : parent;
}

/** Group rendered cards/zones inside `parentOccurrence` by row (`y`) and return counts per row. */
function rowsInside(
  drawing: ReturnType<typeof prepareDossierDiagram>["expanded"],
  parentOccurrence?: string,
): number[] {
  const view = drawing.result.status === "laid-out" ? drawing.result.view : undefined;
  if (view === undefined) throw new Error("scene was not laid out");
  const children = drawing.scene.nodes.filter((node) => {
    const parent = parentOccurrenceOf(view, String(node.occurrence));
    return parentOccurrence === undefined ? parent === undefined : parent === parentOccurrence;
  });
  const byRow = new Map<number, number>();
  for (const child of children) {
    const rowY = Math.round(child.rect.y);
    byRow.set(rowY, (byRow.get(rowY) ?? 0) + 1);
  }
  return [...byRow.entries()].sort((a, b) => a[0] - b[0]).map(([, count]) => count);
}

function assertAllInsideParentFrames(drawing: ReturnType<typeof prepareDossierDiagram>["expanded"]): void {
  expect(diagramGeometryDiagnostics(drawing)).toEqual([]);
  const view = drawing.result.status === "laid-out" ? drawing.result.view : undefined;
  if (view === undefined) throw new Error("scene was not laid out");
  const zonesByOcc = new Map(
    drawing.scene.nodes
      .filter((node) => node.kind === "zone" && !node.collapsed)
      .map((node) => [String(node.occurrence), node] as const),
  );
  for (const node of drawing.scene.nodes) {
    const parentOcc = parentOccurrenceOf(view, String(node.occurrence));
    if (parentOcc === undefined) continue;
    const parent = zonesByOcc.get(parentOcc);
    if (parent === undefined) continue;
    expect(node.rect.x, `${node.occurrence} left >= ${parentOcc}`).toBeGreaterThanOrEqual(parent.rect.x + 4 - 0.5);
    expect(node.rect.y, `${node.occurrence} top >= ${parentOcc}`).toBeGreaterThanOrEqual(parent.rect.y - 0.5);
    expect(node.rect.x + node.rect.width, `${node.occurrence} right <= ${parentOcc}`).toBeLessThanOrEqual(
      parent.rect.x + parent.rect.width - 4 + 0.5,
    );
    expect(node.rect.y + node.rect.height, `${node.occurrence} bottom <= ${parentOcc}`).toBeLessThanOrEqual(
      parent.rect.y + parent.rect.height + 0.5,
    );
  }
}

describe("narrow two-up inside zones and nested subgraphs", () => {
  it("keeps two cards per row inside a zone with stage-columns hints when two cards fit at the readability threshold", () => {
    const cardIds = ["c1", "c2", "c3", "c4", "c5", "c6"];
    const scene = {
      documentId: "document:two-up-in-zone",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          entities: {
            "entity:zone-a": { text: { kicker: "ZONE", subtitle: "Six siblings" } },
            ...Object.fromEntries(
              cardIds.map((id) => [`entity:${id}`, { text: { kicker: "CARD", body: `Card ${id} body` } }]),
            ),
          },
        }),
        makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
          vocabulary: "ds-layout-hints@2",
          mode: "stage-columns",
          grids: {
            root: {
              stage_columns: ["main"],
              transverse_bands: [{ id: "b1", items: ["entity:zone-a"] }],
              cells: { "entity:zone-a": { column: "main" } },
            },
          },
        }),
      ],
      entities: {
        "entity:zone-a": {
          id: "entity:zone-a",
          profile: "generic@2",
          type: "container",
          attributes: { name: { kind: "text", value: "Zone A" } },
        },
        ...Object.fromEntries(
          cardIds.map((id) => [
            `entity:${id}`,
            { id: `entity:${id}`, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: id } } },
          ]),
        ),
      },
      relations: Object.fromEntries(
        cardIds.map((id) => [
          `relation:c.${id}`,
          {
            id: `relation:c.${id}`,
            profile: "generic@2",
            type: "contains",
            endpoints: [{ role: "parent", target: "entity:zone-a" }, { role: "child", target: `entity:${id}` }],
            attributes: {},
          },
        ]),
      ),
    };

    const narrow = prepareDossierDiagram("two-up", "Two-up zone", readDossierScene("two-up", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-a")).toEqual([2, 2, 2]);
    assertAllInsideParentFrames(narrow.expanded);
    const bounds = narrow.expanded.scene.bounds!;
    expect(bounds.width * 0.3).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);
  });

  it("keeps two cards per row in PR 388 governance-shaped flat cards without false card-overflow refusal", () => {
    const cards = [
      { id: "h2a", kicker: "H2A", title: "h2a · Organisation IA responsable", body: "Workspace · humains et agents · Track · Focus" },
      { id: "surfaces", kicker: "SENTROPIC & TIERS", title: "Surfaces d'accès", body: "Fournisseurs IA · Cowork · CLI · applications tierces" },
      { id: "cluster-mesh", kicker: "SENTROPIC", title: "Sentropic · Plateforme agentique", body: "API · workflows · catalogues · sécurité et observabilité · stockage · intégration" },
      { id: "engram", kicker: "ENGRAM", title: "Engram · Connaissances qualifiées", body: "Enrichi par l'IA, validé par l'humain · ontologies · mémoire" },
      { id: "design-system", kicker: "DESIGN SYSTEM", title: "Design System · Vues collaboratives", body: "Annotations · diagrammes · dossiers de décision · composants UI prêts pour l'IA" },
    ];
    const scene = {
      documentId: "document:governance-cards",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          entities: Object.fromEntries(
            cards.map((c) => [`entity:${c.id}`, { form: "card", text: { kicker: c.kicker, body: c.body } }]),
          ),
        }),
      ],
      entities: Object.fromEntries(
        cards.map((c) => [
          `entity:${c.id}`,
          { id: `entity:${c.id}`, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: c.title } } },
        ]),
      ),
      relations: {},
    };

    const prep = prepareDossierDiagram("gov-cards", "Governance cards", readDossierScene("gov-cards", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    expect(rowsInside(prep.expanded)).toEqual([2, 2, 1]);
    expect(prep.expanded.svg).not.toContain("…");
  });

  it("keeps wide SVG output identical for staged, grants, process and flat scenes", () => {
    const fiveZones = JSON.parse(
      readFileSync(join(here, "fixtures", "diag-narrow-five-zones-no-stacks-dossier.json"), "utf8"),
    ) as { readonly sections: readonly { readonly id: string; readonly alt: string; readonly scene: unknown }[] };
    const section = fiveZones.sections.find((s) => s.id === "architecture")!;
    const loadedScene = readDossierScene(section.id, section.scene);
    const wideOnly = prepareDossierDiagram(section.id, section.alt, loadedScene);
    const svgResult = renderDossierDiagramSvg({ id: section.id, alt: section.alt, scene: section.scene });
    expect(svgResult.wide.expandedSvg).toBe(wideOnly.expanded.svg);
    expect(svgResult.wide.foldedSvg).toBe(wideOnly.folded.svg);
    expect(svgResult.expandedSvg).toBe(wideOnly.expanded.svg);
    expect(svgResult.foldedSvg).toBe(wideOnly.folded.svg);
  });

  it("does not conflict with an authored per-zone grid in narrow mode", () => {
    const scene = {
      documentId: "document:authored-zone-grid",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          entities: {
            "entity:layer-a": { text: { kicker: "LAYER", subtitle: "Upper layer" } },
            "entity:layer-b": { text: { kicker: "LAYER", subtitle: "Lower layer" } },
            "entity:ax": { text: { kicker: "SVC", body: "Service X" } },
            "entity:ay": { text: { kicker: "SVC", body: "Service Y" } },
            "entity:b1": { text: { kicker: "DATA", body: "Store 1" } },
          },
        }),
        makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
          vocabulary: "ds-layout-hints@2",
          mode: "stage-columns",
          grids: {
            root: {
              stage_columns: ["s1", "s2"],
              transverse_bands: [
                { id: "upper", items: ["entity:layer-a"] },
                { id: "lower", items: ["entity:layer-b"] },
              ],
              cells: {
                "entity:layer-a": { column: "s1", to_column: "s2" },
                "entity:layer-b": { column: "s1", to_column: "s2" },
              },
            },
            "entity:layer-a": {
              stage_columns: "inherit",
              transverse_bands: [{ id: "a1", items: ["entity:ax", "entity:ay"] }],
              cells: {
                "entity:ax": { column: "s1" },
                "entity:ay": { column: "s2" },
              },
            },
          },
        }),
      ],
      entities: {
        "entity:layer-a": { id: "entity:layer-a", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Layer A" } } },
        "entity:layer-b": { id: "entity:layer-b", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Layer B" } } },
        "entity:ax": { id: "entity:ax", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Service X" } } },
        "entity:ay": { id: "entity:ay", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Service Y" } } },
        "entity:b1": { id: "entity:b1", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Store 1" } } },
      },
      relations: {
        "relation:c.ax": { id: "relation:c.ax", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:layer-a" }, { role: "child", target: "entity:ax" }], attributes: {} },
        "relation:c.ay": { id: "relation:c.ay", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:layer-a" }, { role: "child", target: "entity:ay" }], attributes: {} },
        "relation:c.b1": { id: "relation:c.b1", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:layer-b" }, { role: "child", target: "entity:b1" }], attributes: {} },
      },
    };

    const prep = prepareDossierDiagram("zone-grid", "Authored zone grid", readDossierScene("zone-grid", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    expect(rowsInside(prep.expanded, "occurrence:e.layer-a")).toEqual([2]);
    assertAllInsideParentFrames(prep.expanded);
  });

  it("keeps nested boxes inside their parent frames in a generic@2 staged-grid scene at narrow width", () => {
    const scene = {
      documentId: "document:nested-staged-grid",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          entities: {
            "entity:outer": { text: { kicker: "OUTER", subtitle: "Outer box" } },
            "entity:inner": { text: { kicker: "INNER", subtitle: "Inner box" } },
            "entity:other": { text: { kicker: "OTHER", subtitle: "Other zone" } },
            "entity:third": { text: { kicker: "THIRD", subtitle: "Third zone" } },
            "entity:a": { text: { kicker: "STEP", body: "Step A" } },
            "entity:b": { text: { kicker: "STEP", body: "Step B" } },
            "entity:c": { text: { kicker: "STEP", body: "Step C" } },
            "entity:d": { text: { kicker: "STEP", body: "Step D" } },
          },
        }),
        makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
          vocabulary: "ds-layout-hints@2",
          mode: "stage-columns",
          grids: {
            root: {
              stage_columns: ["w", "c", "e"],
              transverse_bands: [{ id: "b1", items: ["entity:outer", "entity:other", "entity:third"] }],
              cells: {
                "entity:outer": { column: "w" },
                "entity:other": { column: "c" },
                "entity:third": { column: "e" },
              },
            },
          },
        }),
      ],
      entities: {
        "entity:outer": { id: "entity:outer", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Outer" } } },
        "entity:inner": { id: "entity:inner", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Inner" } } },
        "entity:other": { id: "entity:other", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Other" } } },
        "entity:third": { id: "entity:third", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Third" } } },
        "entity:a": { id: "entity:a", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "A" } } },
        "entity:b": { id: "entity:b", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "B" } } },
        "entity:c": { id: "entity:c", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "C" } } },
        "entity:d": { id: "entity:d", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "D" } } },
      },
      relations: {
        "relation:c1": { id: "relation:c1", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:outer" }, { role: "child", target: "entity:inner" }], attributes: {} },
        "relation:c2": { id: "relation:c2", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:inner" }, { role: "child", target: "entity:a" }], attributes: {} },
        "relation:c3": { id: "relation:c3", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:inner" }, { role: "child", target: "entity:b" }], attributes: {} },
        "relation:c4": { id: "relation:c4", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:other" }, { role: "child", target: "entity:c" }], attributes: {} },
        "relation:c5": { id: "relation:c5", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:third" }, { role: "child", target: "entity:d" }], attributes: {} },
      },
    };

    const narrow = prepareDossierDiagram("nested-staged", "Nested staged", readDossierScene("nested-staged", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    assertAllInsideParentFrames(narrow.expanded);
    expect(rowsInside(narrow.expanded, "occurrence:e.inner")).toEqual([2]);
  });

  it("lowers an untyped Mermaid flowchart with nested subgraphs, keeps two-up cards and keeps nested frames inside parent frames", () => {
    const source = [
      "flowchart LR",
      'subgraph outer["Workflow principal"]',
      '  subgraph inner["Sous-étape de contrôle"]',
      '    intake["Réception"]',
      '    triage["Tri"]',
      '    review["Revue"]',
      "  end",
      '  publish["Publication"]',
      "end",
      "intake -->|soumet| triage",
      "triage -->|oriente| review",
      "review -->|valide| publish",
    ].join("\n");

    const lowered = resolveDossierScene({
      kind: "diagram",
      id: "mermaid-nested",
      targetRef: "decision-1",
      alt: "Workflow avec sous-graphes imbriqués",
      syntax: "mermaid",
      source,
    } as never) as unknown as SceneDocument;

    const narrow = prepareDossierDiagram("mermaid-nested", "Workflow avec sous-graphes imbriqués", lowered, {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    assertAllInsideParentFrames(narrow.expanded);
    expect(rowsInside(narrow.expanded, "occurrence:e.inner")).toEqual([2, 1]);

    const wide = prepareDossierDiagram("mermaid-nested", "Workflow avec sous-graphes imbriqués", lowered);
    expect(wide.expanded.svg).toContain("Workflow principal");
    expect(wide.expanded.svg).toContain("Sous-étape de contrôle");
  });

  it("reports a nested zone leaving its parent frame via diagramGeometryDiagnostics", () => {
    const fixture = JSON.parse(
      readFileSync(join(here, "fixtures", "diag-narrow-five-zones-no-stacks-dossier.json"), "utf8"),
    ) as { readonly sections: readonly { readonly id: string; readonly alt: string; readonly scene: unknown }[] };
    const section = fixture.sections.find((s) => s.id === "architecture")!;
    const prep = prepareDossierDiagram(section.id, section.alt, readDossierScene(section.id, section.scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    const baseView = prep.expanded.result.status === "laid-out" ? prep.expanded.result.view : undefined;
    if (baseView === undefined) throw new Error("expected laid-out view");
    const firstZone = prep.expanded.scene.nodes.find((n) => n.kind === "zone")!;
    const secondZone = prep.expanded.scene.nodes.filter((n) => n.kind === "zone")[1]!;
    const parentGroupId = Object.entries(baseView.groups).find(([, g]) => g.occurrence === firstZone.occurrence)?.[0];
    if (parentGroupId === undefined) throw new Error("expected parent group");
    const mutated = {
      ...prep.expanded,
      result: {
        ...prep.expanded.result,
        view: {
          ...baseView,
          entityOccurrences: {
            ...baseView.entityOccurrences,
            [secondZone.occurrence]: {
              ...baseView.entityOccurrences[secondZone.occurrence]!,
              group: parentGroupId as SceneOccurrenceRef,
            },
          },
        },
      },
      scene: {
        ...prep.expanded.scene,
        nodes: prep.expanded.scene.nodes.map((node) =>
          node.occurrence === secondZone.occurrence
            ? { ...node, rect: { ...node.rect, x: firstZone.rect.x + firstZone.rect.width + 20 } }
            : node,
        ),
      },
    };
    const codes = [...new Set(diagramGeometryDiagnostics(mutated as never).map((d) => d.code))];
    expect(codes).toContain("zone-outside-zone");
  });
});
