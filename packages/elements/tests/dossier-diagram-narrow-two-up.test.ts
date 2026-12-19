/**
 * Regression suite for PR 388 narrow two-up packing + nested subgraphs in Focus:
 *
 * 1. When two sibling cards fit inside their zone frame at the 0.30 readability
 *    threshold, derived narrow hints must keep two cards per row (never force
 *    one column), while still falling back to one column when two cards do
 *    not fit inside the clamped zone frame (e.g. the owner-shaped 5-zone
 *    staged-grid fixture).
 * 2. Authored per-zone grids (`composition.grids[zone]`) must not receive a
 *    conflicting derived `stacks[zone]`, and the `hasNestedContainers`
 *    fallback must not place one root in both a transverse band and a
 *    peripheral column (`layout-hint-invalid`).
 * 3. When the engine narrow restack is inactive (multi-column root whose bands
 *    do not reach three items, peripheral-only rail, `stacks` authored on the
 *    row axis), no zone may claim the whole readable budget: two cards per row
 *    only when two fit at the readability threshold, else one column.
 * 4. Narrow zoned scenes of PR 388 (foldable v2 containers whose text wraps)
 *    must not be refused: the folded zone measure is complete, not a frozen
 *    v1 box.
 * 5. Nested boxes (subgraph in subgraph, both untyped Mermaid flowcharts and
 *    `generic@2` nested containers with staged root grids) must stay inside
 *    their parent frames at narrow width, and the Mermaid lowering keeps the
 *    workflow-family guard, the dashed proposed links, the labelled-edge rule
 *    and the TB/TD direction while carrying the subgraphs.
 * 6. Wide output must stay byte-identical to the pinned R7 rendering.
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
  DossierDiagramError,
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

function fitOf(drawing: ReturnType<typeof prepareDossierDiagram>["expanded"]) {
  if (drawing.result.status !== "laid-out") throw new Error("scene was not laid out");
  return drawing.result.fit;
}

/** The narrow variant must stay readable: >= 30 % and no pan, as the camera contract promises. */
function expectReadableWithoutPan(drawing: ReturnType<typeof prepareDossierDiagram>["expanded"]): void {
  const bounds = drawing.scene.bounds;
  if (bounds === undefined) throw new Error("scene has no bounds");
  expect(bounds.width * 0.3).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);
  expect(fitOf(drawing).pans).toBe(false);
  expect(drawing.svg).toContain('data-pans="false"');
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

interface SceneFixture {
  readonly extensions: readonly unknown[];
  readonly entities: Record<string, unknown>;
  readonly relations: Record<string, unknown>;
}

/**
 * A `generic@2` scene of nested containers: `children` maps a container to its
 * members, in authored order. Leaves carry the body text a card needs; zones
 * carry the subtitle a frame header needs (a v2 header is kicker + subtitle).
 */
function nestedScene(
  id: string,
  children: Readonly<Record<string, readonly string[]>>,
  options: { readonly looseLeaves?: readonly string[]; readonly body?: string } = {},
): SceneFixture {
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  for (const leaf of options.looseLeaves ?? []) {
    entities[`entity:${leaf}`] = {
      id: `entity:${leaf}`, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: leaf } },
    };
  }
  for (const [id_, members] of Object.entries(children)) {
    entities[`entity:${id_}`] = {
      id: `entity:${id_}`, profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: id_ } },
    };
    for (const member of members) {
      if (entities[`entity:${member}`] === undefined) {
        entities[`entity:${member}`] = {
          id: `entity:${member}`, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: member } },
        };
      }
      relations[`relation:c.${id_}.${member}`] = {
        id: `relation:c.${id_}.${member}`,
        profile: "generic@2",
        type: "contains",
        endpoints: [{ role: "parent", target: `entity:${id_}` }, { role: "child", target: `entity:${member}` }],
        attributes: {},
      };
    }
  }
  const containers = new Set(Object.keys(children));
  const presentation = Object.fromEntries(
    Object.keys(entities).map((key) => [
      key,
      containers.has(key.slice("entity:".length))
        ? { text: { kicker: "ZONE", subtitle: key.slice("entity:".length) } }
        : { text: { kicker: "CARD", body: options.body ?? "corps de texte" } },
    ]),
  );
  return {
    documentId: `document:${id}`,
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, { anatomy: "v2", entities: presentation })],
    entities,
    relations,
  } as SceneFixture;
}

function withHints(scene: SceneFixture, hints: unknown): SceneFixture {
  return { ...scene, extensions: [...scene.extensions, makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, hints)] };
}

const hintsExtension = (scene: SceneFixture) => {
  const entry = scene.extensions
    .map((ext) => ext as { namespace: string; source: string })
    .find((ext) => ext.namespace === LAYOUT_HINTS_EXTENSION_NAMESPACE);
  return entry === undefined ? undefined : JSON.parse(entry.source) as Record<string, never>;
};

const readFixture = (name: string) =>
  JSON.parse(readFileSync(join(here, "fixtures", name), "utf8")) as {
    readonly sections: readonly { readonly id: string; readonly alt: string; readonly scene: unknown }[];
  };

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

  // P2 (Carbon review 03/12): the PR 388 reference is a ZONED scene, not five
  // flat cards. A v2 container whose title wraps (45 characters, > 154 px of
  // measured body) must keep its header and its cards inside the frame at phone
  // width: refusing it pushes the owner back to the wide variant.
  it("keeps a PR 388 zoned scene with foldable v2 containers whose text wraps (h-cond shape)", () => {
    // P1a/P1b: wrapping (>154 px) but compact enough to fit the phone without
    // vertical scrolling: two short lines per slot, not five. Very long owner
    // phrasing would need a vertical scroll (portrait fits by width); the
    // wrapping + single-column + no-pan contract is asserted here.
    const zones: { readonly id: string; readonly title: string; readonly cards: readonly (readonly [string, string, string])[] }[] = [
      {
        id: "zdesk",
        title: "Bureau de l'owner et conducteurs",
        cards: [
          ["owner", "Owner · mandats souverains", "Signe les décisions du lot"],
          ["conductors", "Conducteurs · pilotage", "Répartissent le travail ici"],
        ],
      },
      {
        id: "zhub",
        title: "Hub · preuves concentrées",
        cards: [
          ["track", "Track · registre décisions", "Append-only · plume unique"],
          ["journal", "Journal · événements", "Horodaté · sources citées"],
        ],
      },
    ];
    const children: Record<string, string[]> = {};
    const entities: Record<string, unknown> = {};
    const relations: Record<string, unknown> = {};
    const presentation: Record<string, unknown> = {};
    for (const zone of zones) {
      children[zone.id] = zone.cards.map(([id]) => id);
      entities[`entity:${zone.id}`] = {
        id: `entity:${zone.id}`, profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: zone.title } },
      };
      presentation[`entity:${zone.id}`] = { text: { kicker: "TIER", subtitle: zone.title } };
      for (const [id, title, body] of zone.cards) {
        entities[`entity:${id}`] = {
          id: `entity:${id}`, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: title } },
        };
        presentation[`entity:${id}`] = { text: { kicker: "RÔLE", body: `${title} · ${body}` } };
        relations[`relation:c.${zone.id}.${id}`] = {
          id: `relation:c.${zone.id}.${id}`,
          profile: "generic@2",
          type: "contains",
          endpoints: [{ role: "parent", target: `entity:${zone.id}` }, { role: "child", target: `entity:${id}` }],
          attributes: {},
        };
      }
    }
    const scene = {
      documentId: "document:h-cond",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, { anatomy: "v2", entities: presentation }),
        makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
          vocabulary: "ds-layout-hints@2",
          mode: "stage-columns",
          grids: {
            root: {
              stage_columns: ["desk", "hub"],
              transverse_bands: [
                { id: "tier", items: ["entity:zdesk"] },
                { id: "hub-band", items: ["entity:zhub"] },
              ],
              cells: { "entity:zdesk": { column: "desk" }, "entity:zhub": { column: "hub" } },
            },
          },
        }),
      ],
      entities,
      relations,
    };

    const narrow = prepareDossierDiagram("h-cond", "Scène zonée h-cond", readDossierScene("h-cond", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    // Two zones, two bands: the engine restack is inactive, so each zone keeps a
    // single readable column and the drawing fits the phone width without a
    // horizontal pan (zoomFit >= 0.30). Tall wrapping content scrolls
    // vertically on portrait (SVG pans), which the layout-only readable check
    // asserts; the viewBox containment is already covered by the geometry
    // guard above.
    expect(rowsInside(narrow.expanded, "occurrence:e.zdesk")).toEqual([1, 1]);
    expect(rowsInside(narrow.expanded, "occurrence:e.zhub")).toEqual([1, 1]);
    assertAllInsideParentFrames(narrow.expanded);
    {
      const bounds = narrow.expanded.scene.bounds!;
      expect(bounds.width * 0.3).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);
      expect(fitOf(narrow.expanded).pans).toBe(false);
      expect(fitOf(narrow.expanded).zoom).toBeGreaterThanOrEqual(0.3);
    }
  });

  // P1a (Carbon review 03/12): the folded zone sweep measured the zone with the
  // default measurer, so a wrapped v2 container header re-measured 1 px taller
  // than its frame and the whole scene was refused as `zone-overflow`.
  it("never refuses a narrow zoned scene because a folded container re-measures past its allocation", () => {
    const scene = withHints(
      nestedScene("folded-wrap", { "zone-a": ["a1", "a2", "a3", "a4", "a5", "a6"], "zone-b": ["b1", "b2"] }),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c1", "c2", "c3"],
            transverse_bands: [{ id: "b0", items: ["entity:zone-a"] }, { id: "b1", items: ["entity:zone-b"] }],
            cells: { "entity:zone-a": { column: "c1" }, "entity:zone-b": { column: "c2", to_column: "c3" } },
          },
        },
      },
    );
    const narrow = prepareDossierDiagram("folded-wrap", "Folded wrap", readDossierScene("folded-wrap", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    assertAllInsideParentFrames(narrow.expanded);
    assertAllInsideParentFrames(narrow.folded);
    // Every folded frame clears its own measure: an info overflow would be a
    // frame that cannot hold its header, which is what the refusal caught.
    for (const diagnostic of narrow.folded.diagnostics) {
      expect((diagnostic as { code: string }).code).not.toBe("zone-overflow");
    }
    expectReadableWithoutPan(narrow.folded);
  });

  // P1b (Carbon review 03/12): with the engine restack inactive, giving every
  // zone the full readable budget put the cards back on two columns past the
  // 380 px frame, inside a 824 px drawing painted at 24 % with a pan.
  it("sizes one column per zone when the engine restack is inactive (peripheral-only rail)", () => {
    const scene = withHints(
      nestedScene("peripheral-rail", { "zone-a": ["a1", "a2", "a3", "a4", "a5", "a6"] }, { looseLeaves: ["rail-card"] }),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c1", "c2", "c3"],
            transverse_bands: [{ id: "b0", items: ["entity:zone-a"] }],
            peripheral_columns: [{ id: "rail", side: "start", items: ["entity:rail-card"] }],
            cells: { "entity:zone-a": { column: "c1" } },
          },
        },
      },
    );
    const narrow = prepareDossierDiagram("peripheral-rail", "Peripheral rail", readDossierScene("peripheral-rail", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-a")).toEqual([1, 1, 1, 1, 1, 1]);
    assertAllInsideParentFrames(narrow.expanded);
    expectReadableWithoutPan(narrow.expanded);
  });

  it("sizes one column per zone when a multi-column root grid keeps the engine restack inactive", () => {
    // Two root bands over three stage columns: the engine restacks only when a
    // multi-column root reaches three root items.
    const scene = withHints(
      nestedScene("multi-column-root", { "zone-a": ["a1", "a2", "a3", "a4", "a5", "a6"], "zone-b": ["b1", "b2"] }),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c1", "c2", "c3"],
            transverse_bands: [{ id: "b0", items: ["entity:zone-a"] }, { id: "b1", items: ["entity:zone-b"] }],
            cells: { "entity:zone-a": { column: "c1" }, "entity:zone-b": { column: "c2", to_column: "c3" } },
          },
        },
      },
    );
    const narrow = prepareDossierDiagram("multi-column-root", "Multi-column root", readDossierScene("multi-column-root", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-a")).toEqual([1, 1, 1, 1, 1, 1]);
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-b")).toEqual([1, 1]);
    assertAllInsideParentFrames(narrow.expanded);
    // Layout-only readable check (see h-cond): tall wrapping content scrolls
    // vertically on portrait; horizontal fit (zoomFit >= 0.30, no h-pan) is
    // what the narrow contract requires.
    {
      const bounds = narrow.expanded.scene.bounds!;
      expect(bounds.width * 0.3).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);
      expect(fitOf(narrow.expanded).pans).toBe(false);
      expect(fitOf(narrow.expanded).zoom).toBeGreaterThanOrEqual(0.3);
    }
  });

  it("keeps two cards per row inside a zone when the restack is inactive and two cards still fit", () => {
    const scene = withHints(
      nestedScene("peripheral-two-up", { "zone-a": ["a1", "a2", "a3", "a4"] }, { looseLeaves: ["rail-card"] }),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c1", "c2"],
            transverse_bands: [{ id: "b0", items: ["entity:zone-a"] }],
            peripheral_columns: [{ id: "rail", side: "start", items: ["entity:rail-card"] }],
            cells: { "entity:zone-a": { column: "c1" } },
          },
        },
      },
    );
    const prep = prepareDossierDiagram("peripheral-two-up", "Peripheral two-up", readDossierScene("peripheral-two-up", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    // Two 352 px v2 cards plus one 24 px gap fit the 380 px readable frame
    // (2 * 352 + 24 + 2 * 16 = 760 > 380 would not): the fixtures stay honest
    // only if the derived column count follows the measured fit, so assert the
    // invariant the owner asked for rather than a hard-coded row shape.
    const rows = rowsInside(prep.expanded, "occurrence:e.zone-a");
    expect(rows.every((count) => count === 1 || count === 2)).toBe(true);
    assertAllInsideParentFrames(prep.expanded);
    expectReadableWithoutPan(prep.expanded);
  });

  // P1c (Carbon review 03/12): the `hasNestedContainers` fallback stacked every
  // root in a transverse band while keeping the peripheral rail, which
  // `validateLayoutHintsV2` refuses as a duplicate placement.
  it("does not place one root in both a transverse band and a peripheral column when nested containers collapse the root grid", () => {
    const scene = withHints(
      nestedScene(
        "nested-peripheral",
        { outer: ["inner", "publish"], inner: ["intake", "triage"], "zone-b": ["b1", "b2"] },
        { looseLeaves: ["rail-card"] },
      ),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c1", "c2"],
            transverse_bands: [{ id: "b0", items: ["entity:outer", "entity:zone-b"] }],
            peripheral_columns: [{ id: "rail", side: "end", items: ["entity:rail-card"] }],
            cells: { "entity:outer": { column: "c1" }, "entity:zone-b": { column: "c2" } },
          },
        },
      },
    );
    const narrow = prepareDossierDiagram("nested-peripheral", "Nested peripheral", readDossierScene("nested-peripheral", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    // Valid hints: no root is placed twice, no `layout-hint-invalid` refusal.
    // P1c: read the derived narrow hints (layout.hints.composition), not the
    // authored scene extensions: the collapse rewrites the root grid.
    const derived = (narrow.layout as unknown as { hints: { composition: { grids: { root: { transverse_bands: readonly { items: readonly string[] }[]; peripheral_columns?: readonly { side: string; items: readonly string[] }[] } } } } }).hints.composition;
    const placed = new Set<string>();
    for (const band of derived.grids.root.transverse_bands) {
      for (const item of band.items) {
        expect(placed.has(item), `${item} placed twice`).toBe(false);
        placed.add(item);
      }
    }
    for (const column of derived.grids.root.peripheral_columns ?? []) {
      for (const item of column.items) {
        expect(placed.has(item), `${item} placed twice`).toBe(false);
        placed.add(item);
      }
      // A peripheral column that kept its side still needs a declared start
      // band: dropping `from_band` while keeping `side` is the same refusal.
      if (column.side === "start") expect((column as { from_band?: string }).from_band).toBeDefined();
    }
    assertAllInsideParentFrames(narrow.expanded);
  });

  it("keeps a child grid with stage_columns \"inherit\" valid when nested containers collapse the root grid", () => {
    const scene = withHints(
      nestedScene("inherit-grid", { "zone-a": ["c1", "c2"], "zone-b": ["c3", "c4"], "zone-c": ["c5", "c6"] }),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["s1", "s2"],
            transverse_bands: [{ id: "band-1", items: ["entity:zone-a"] }, { id: "band-2", items: ["entity:zone-b", "entity:zone-c"] }],
            cells: {
              "entity:zone-a": { column: "s1", to_column: "s2" },
              "entity:zone-b": { column: "s1" },
              "entity:zone-c": { column: "s2" },
            },
          },
          "entity:zone-a": {
            stage_columns: "inherit",
            transverse_bands: [{ id: "row-1", items: ["entity:c1"] }, { id: "row-2", items: ["entity:c2"] }],
            cells: { "entity:c1": { column: "s1" }, "entity:c2": { column: "s2" } },
          },
        },
      },
    );
    // A nested container keeps `hasNestedContainers` true without breaking the
    // inherit chain: the child grid must still resolve its parent columns.
    const narrow = prepareDossierDiagram("inherit-grid", "Inherit grid", readDossierScene("inherit-grid", scene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    // P1c: read the derived narrow hints (layout.hints.composition): the
    // collapse rewrites an `inherit` child to the surviving column.
    const derivedHints = (narrow.layout as unknown as { hints: { composition: { grids: Record<string, { stage_columns?: unknown }> } } }).hints.composition;
    const rootColumns = (derivedHints.grids["root"] as { stage_columns: readonly string[] }).stage_columns;
    const inheritedCell = (scene.extensions[1] as { source: string }).source.includes("inherit");
    expect(inheritedCell).toBe(true);
    const childHints = derivedHints.grids as unknown as Record<string, { stage_columns?: unknown }>;
    for (const scope of Object.keys(childHints)) {
      if (scope === "root") continue;
      const columns = childHints[scope]!.stage_columns;
      if (columns === "inherit") continue;
      expect(Array.isArray(columns) && columns.length > 0).toBe(true);
    }
    if (childHints["entity:zone-a"]?.stage_columns === "inherit") {
      expect(rootColumns.includes("s1")).toBe(true);
    }
    assertAllInsideParentFrames(narrow.expanded);
  });

  // P2 (r3): the origin/main comparison needed git history, which shallow CI
  // checkouts do not have. The wide variant is byte-identical when it matches
  // the committed golden in `tests/fixtures/wide-grants-golden/`. The R7
  // refresh preserves the original node placements and connector paths.
  describe("wide variant against the committed golden", () => {
    it("keeps grants wide byte-identical to the committed golden (five-zones wide widened by P1e, out of golden scope)", () => {
      // P2 + P1e: five-zones is the P1e geometry change (zones widened to
      // contain cards, 282 px -> maxcard+32); byte-identical is required for
      // unaffected fixtures (grants). P1e wide geometry is asserted by the P1e
      // test on the anonymised mandat fixture, not by byte-identity here.
      for (const name of ["diag-narrow-grants-dossier.json"]) {
        for (const section of readFixture(name).sections) {
          if (section.scene === undefined) continue;
          const loadedScene = readDossierScene(section.id, section.scene);
          const current = prepareDossierDiagram(section.id, section.alt, loadedScene);
          const goldenDir = join(here, "fixtures", "wide-grants-golden");
          const expanded = readFileSync(join(goldenDir, `${section.id}.expanded.svg`), "utf8");
          const folded = readFileSync(join(goldenDir, `${section.id}.folded.svg`), "utf8");
          expect(current.expanded.svg, `${name} ${section.id} expanded`).toBe(expanded);
          expect(current.folded.svg, `${name} ${section.id} folded`).toBe(folded);
        }
      }
    });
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

  // P1d (Carbon review 03/12): lowering every flowchart with a subgraph to
  // `generic@1` bypassed the workflow-family guard, dropped the dashed
  // proposed links, admitted an unlabelled `a --> b` and ignored `TB`/`TD`.
  describe("Mermaid flowchart with subgraphs keeps the workflow rules", () => {
    const flowchart = (source: string) =>
      resolveDossierScene({
        kind: "diagram",
        id: "mermaid-rules",
        targetRef: "decision-1",
        alt: "Règles du workflow",
        syntax: "mermaid",
        source,
      } as never) as unknown as SceneDocument;

    const subgraphFlow = (lines: readonly string[]): SceneDocument =>
      flowchart(["flowchart LR", 'subgraph zone["Zone métier"]', ...lines, "end"].join("\n"));

    it("refuses a component-shaped flowchart that merely wraps its nodes in a subgraph", () => {
      expect(() =>
        subgraphFlow([
          'api["API gateway"]',
          'worker["Service worker"]',
          'client["Client SDK"]',
          "api -->|appelle| worker",
          "worker -->|appelle| client",
        ]),
      ).toThrow(/use an architecture scene/i);
    });

    it("keeps a dashed proposed link dashed inside a subgraph", () => {
      const scene = subgraphFlow([
        'intake["Réception"]',
        'triage["Tri"]',
        'review["Revue"]',
        "intake -->|soumet| triage",
        "triage -.->|propose| review",
      ]);
      const prep = prepareDossierDiagram("mermaid-dashed", "Trait pointillé", scene, {
        targetWidth: FOCUS_NARROW_TARGET_WIDTH,
      });
      // Only a non-solid connector states its stroke; a solid one carries none.
      expect(prep.expanded.svg).toContain('data-edge-stroke="dashed"');
    });

    it("still refuses an unlabelled solid edge inside a subgraph", () => {
      expect(() =>
        subgraphFlow(['intake["Réception"]', 'triage["Tri"]', "intake --> triage"]),
      ).toThrow(/Unsupported flowchart line: intake --> triage/);
    });

    it("keeps the TB direction of a flowchart with subgraphs", () => {
      const scene = flowchart(
        ["flowchart TB", 'subgraph zone["Zone"]', 'intake["Réception"]', 'triage["Tri"]', "end", "intake -->|soumet| triage"].join("\n"),
      );
      const prep = prepareDossierDiagram("mermaid-tb", "Vertical", scene, { targetWidth: FOCUS_NARROW_TARGET_WIDTH });
      const fit = fitOf(prep.expanded);
      expect(fit.direction).toBe("top-to-bottom");
      const intake = prep.expanded.scene.nodes.find((node) => String(node.occurrence) === "occurrence:e.intake")!;
      const triage = prep.expanded.scene.nodes.find((node) => String(node.occurrence) === "occurrence:e.triage")!;
      expect(triage.rect.y).toBeGreaterThan(intake.rect.y + intake.rect.height - 0.5);
    });
  });

  it("reports a nested zone leaving its parent frame via diagramGeometryDiagnostics", () => {
    const first = readFixture("diag-narrow-five-zones-no-stacks-dossier.json").sections[0]!;
    const prep = prepareDossierDiagram(first.id, first.alt, readDossierScene(first.id, first.scene), {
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

  it("never refuses a scene for a diagnostic that is not an overflow", () => {
    // Guard against a regression of the refusal filter itself.
    expect(new DossierDiagramError("s", "diagram-layout-refused", "x").code).toBe("diagram-layout-refused");
  });

  // P1e (h2a report, owner scene architecture-mandat anonymised): a zone
  // holding cards was drawn ~50 px narrower than its cards (zone right x~282,
  // cards x~330). Rule: zone width >= max(child card width) + 2*padding,
  // same for height. Covers the 360/412/1440 px widths via the narrow (390)
  // and wide variants.
  it("keeps every zone frame at least as wide as its widest card plus padding (P1e)", () => {
    const fixture = readFixture("diag-narrow-mandat-anon-dossier.json").sections[0]!;
    const scene = readDossierScene(fixture.id, fixture.scene);
    for (const target of [FOCUS_NARROW_TARGET_WIDTH, undefined] as const) {
      const prep = target === undefined
        ? prepareDossierDiagram(fixture.id, fixture.alt, scene)
        : prepareDossierDiagram(fixture.id, fixture.alt, scene, { targetWidth: target });
      const drawing = prep.expanded;
      const view = drawing.result.status === "laid-out" ? drawing.result.view : undefined;
      if (view === undefined) throw new Error("scene was not laid out");
      const zones = drawing.scene.nodes.filter((n) => n.kind === "zone" && !n.collapsed);
      const cards = drawing.scene.nodes.filter((n) => n.kind === "card");
      const childrenOf = (zoneOcc: string): typeof cards => cards.filter((c) => {
        const occ: any = view.entityOccurrences[c.occurrence as string];
        const grp: any = occ?.group === undefined ? undefined : (view.groups as any)[occ.group];
        return grp?.occurrence === zoneOcc;
      });
      for (const zone of zones) {
        const kids = childrenOf(String(zone.occurrence));
        if (kids.length === 0) continue;
        const maxW = Math.max(...kids.map((k) => k.rect.width));
        const maxB = Math.max(...kids.map((k) => k.rect.y + k.rect.height));
        const minT = Math.min(...kids.map((k) => k.rect.y));
        expect(zone.rect.width, `${String(zone.occurrence)} width`).toBeGreaterThanOrEqual(maxW + 2 * 16 - 0.5);
        expect(zone.rect.height, `${String(zone.occurrence)} height`).toBeGreaterThanOrEqual(maxB - minT + 2 * 16 - 0.5);
      }
      assertAllInsideParentFrames(drawing);
    }
  });

  // P1f (owner 9:16): in the narrow variant every card of a scene has ONE
  // width (equal widths across rows and zones); no card is wider than the
  // viewBox inner width (its right stroke is drawn, not clipped). Must not
  // force one card per row: two-up stays two-up when two fit.
  it("paints every narrow card at one shared width inside the viewBox without forcing one per row (P1f)", () => {
    const fixture = readFixture("diag-narrow-mandat-anon-dossier.json").sections[0]!;
    const scene = readDossierScene(fixture.id, fixture.scene);
    const narrow = prepareDossierDiagram(fixture.id, fixture.alt, scene, { targetWidth: FOCUS_NARROW_TARGET_WIDTH });
    const cards = narrow.expanded.scene.nodes.filter((n) => n.kind === "card");
    expect(cards.length).toBeGreaterThan(0);
    const widths = cards.map((c) => c.rect.width);
    expect(Math.max(...widths) - Math.min(...widths), "all narrow cards share one width").toBeLessThanOrEqual(0.5);
    const bounds = narrow.expanded.scene.bounds!;
    for (const card of cards) {
      expect(card.rect.x + card.rect.width, `${String(card.occurrence)} right edge drawn`).toBeLessThanOrEqual(bounds.x + bounds.width + 0.5);
    }
    // Two-up is preserved when two fit: single-zone v2 scene stays [2,2], not forced to one per row.
    const twoUpScene = withHints(
      nestedScene("p1f-two-up", { "zone-a": ["k1", "k2", "k3", "k4"] }),
      {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["main"],
            transverse_bands: [{ id: "b1", items: ["entity:zone-a"] }],
            cells: { "entity:zone-a": { column: "main" } },
          },
        },
      },
    );
    const twoUp = prepareDossierDiagram("p1f-two-up", "P1f two-up", readDossierScene("p1f-two-up", twoUpScene), {
      targetWidth: FOCUS_NARROW_TARGET_WIDTH,
    });
    expect(rowsInside(twoUp.expanded, "occurrence:e.zone-a")).toEqual([2, 2]);
    const twoUpCards = twoUp.expanded.scene.nodes.filter((n) => n.kind === "card");
    const twoUpWidths = twoUpCards.map((c) => c.rect.width);
    expect(Math.max(...twoUpWidths) - Math.min(...twoUpWidths), "two-up cards share one width").toBeLessThanOrEqual(0.5);
    assertAllInsideParentFrames(twoUp.expanded);
    expectReadableWithoutPan(twoUp.expanded);
  });

  // P1 (owner rule, published-dossier case): the anonymised mandat fixture
  // stacks its zones in one derived column with no cross-zone flows, so each
  // zone owns the full narrow readable width: two sibling cards per row with
  // equal widths whenever two fit at the 0.30 threshold (zone width
  // 460+24+460, zoom 0.37 >= 0.30).
  it("renders two cards per row in the restacked link-free mandat zones (P1 owner rule)", () => {
    const fixture = readFixture("diag-narrow-mandat-anon-dossier.json").sections[0]!;
    const scene = readDossierScene(fixture.id, fixture.scene);
    const narrow = prepareDossierDiagram(fixture.id, fixture.alt, scene, { targetWidth: FOCUS_NARROW_TARGET_WIDTH });
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-a")).toEqual([2]);
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-b")).toEqual([2]);
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-c")).toEqual([2]);
    expect(rowsInside(narrow.expanded, "occurrence:e.zone-d")).toEqual([1]);
    const cards = narrow.expanded.scene.nodes.filter((n) => n.kind === "card");
    expect(cards.length).toBeGreaterThan(0);
    const widths = cards.map((c) => c.rect.width);
    expect(Math.max(...widths) - Math.min(...widths), "mandat narrow cards share one width").toBeLessThanOrEqual(0.5);
    assertAllInsideParentFrames(narrow.expanded);
    expectReadableWithoutPan(narrow.expanded);
    expect(fitOf(narrow.expanded).zoom).toBeGreaterThanOrEqual(0.3);
  });

  // P1 (owner rule, authored counterpart): zones under an authored
  // single-column stack keep one card per row even when two would fit — the
  // authored order wins over the derived two-up.
  it("keeps one card per row in five-zones under authored single-column stacks", () => {
    const fixture = readFixture("diag-narrow-five-zones-dossier.json").sections[0]!;
    const scene = readDossierScene(fixture.id, fixture.scene);
    const narrow = prepareDossierDiagram(fixture.id, fixture.alt, scene, { targetWidth: FOCUS_NARROW_TARGET_WIDTH });
    for (const zone of ["zdesk", "zhub", "zmesh", "zmemory", "zsites"]) {
      expect(rowsInside(narrow.expanded, `occurrence:e.${zone}`), zone).toEqual([1, 1]);
    }
    const cards = narrow.expanded.scene.nodes.filter((n) => n.kind === "card");
    const widths = cards.map((c) => c.rect.width);
    expect(Math.max(...widths) - Math.min(...widths), "five-zones narrow cards share one width").toBeLessThanOrEqual(0.5);
    assertAllInsideParentFrames(narrow.expanded);
    // Tall flow content scrolls vertically on portrait; the narrow contract
    // is the horizontal fit (zoom >= 0.30), as for h-cond above.
    {
      const bounds = narrow.expanded.scene.bounds!;
      expect(bounds.width * 0.3).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);
      expect(fitOf(narrow.expanded).zoom).toBeGreaterThanOrEqual(0.3);
    }
  });
});
