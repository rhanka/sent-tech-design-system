/**
 * hf-narrow Fix-3: the composed narrow restack lays its phone column out in
 * world px at the host display scale (P1-A), hosts forward the narrow width
 * only to compositions the column can hold (P1-B), the header stacks below
 * a 600 px figure (P1-C), a narrow zone header never breaks a word, and wide
 * routed gutters retry the column on its content floor (P2-A).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type DsLayoutHintsV2,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { FIT_PAINT_INSET } from "../../src/camera.js";
import { createLayoutCache, DEFAULT_ROUTE_BORDER_CLEARANCE, forwardsNarrowLayoutWidth, isNarrowHeaderWidth, NARROW_HEADER_MAX_WIDTH, type LayoutHints } from "../../src/layout/index.js";
import { layoutMeasured, supportsNarrowRestack } from "../../src/index.js";
import {
  anatomyCardGeometry,
  cardLineMeasurer,
  defaultCardMeasure,
  layoutZone,
  projectZoneProps,
  sceneCardMeasure,
  wrapAtWords,
  wrapSlot,
} from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtZoom, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { r7CategoryToneFixture } from "../../test-support/r7CategoryToneFixture.js";
import { buildGenericScene } from "./h2/fixtures/referenceSet.js";

const measure = sceneCardMeasure(defaultCardMeasure);
const raw = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/hf-narrow-sentropic-tools.json", import.meta.url)), "utf8")) as {
  entities: Record<string, { id: string; type: string; attributes: Record<string, { value?: string }> }>;
  extensions: readonly { namespace: string; source: string }[];
};
const presExt = JSON.parse(raw.extensions.find((e) => e.namespace === "sentropic:diagram-presentation")!.source) as {
  entities: Record<string, { anatomy?: string; icon?: string; text?: { kicker?: string; body?: string; footer?: string } }>;
};
const hintsV2 = JSON.parse(raw.extensions.find((e) => e.namespace === "sentropic:ds-layout-hints")!.source) as DsLayoutHintsV2;
const entities: Record<string, unknown> = {};
for (const entity of Object.values(raw.entities)) {
  const local = entity.id.replace(/^entity:/, "");
  const title = entity.attributes["name"]?.value ?? local;
  const p = presExt.entities[entity.id];
  entities[occurrenceRef(`e.${local}`)] = entity.type === "container"
    ? { form: "container", anatomy: "v1", text: { title } }
    : { form: "card", anatomy: p?.anatomy ?? "v1", icon: p?.icon ?? "none",
        text: { title, kicker: p?.text?.kicker ?? "", body: p?.text?.body ?? "", footer: p?.text?.footer ?? "" } };
}
const presentation = { contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN }, entities, legends: {}, categoryTokens: [] } as unknown as SceneLayoutInput["presentation"];
const hints = lowerLayoutHintsV2(hintsV2) as unknown as LayoutHints;
const zoneCards: Record<string, readonly string[]> = {
  agents: ["cli"], coordination: ["h2a"], decision: ["focus", "track"], design: ["composants", "diagrammes"],
  memoire: ["engram"], plateforme: ["connecteurs", "mesh", "pages"], vitrine: ["apps", "site"],
};

function laidOut(targetWidth: number, maxDisplayScale?: number) {
  const input: SceneLayoutInput = {
    document: raw as unknown as SceneLayoutInput["document"],
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation,
    hints,
    collapsed: [],
    targetWidth,
    minReadableScale: 0.3,
    ...(maxDisplayScale === undefined ? {} : { maxDisplayScale }),
    measureLines: cardLineMeasurer(measure),
  };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
  const scene = resolveSceneAtZoom(result, input, result.fit.zoom);
  const rectOf = (id: string) => scene.nodes.find((node) => node.occurrence === occurrenceRef(`e.${id}`))!.rect;
  return { result, scene, rectOf };
}

describe("hf-narrow Fix-3: display-scaled phone column (P1-A)", () => {
  const cardWidth = anatomyCardGeometry("v1").width;
  it.each([294, 360, 390, 414, 480])("keeps every card at its painted width inside its zone at %i px", (width) => {
    const { scene, rectOf } = laidOut(width, 0.62);
    const zones = Object.keys(zoneCards).map(rectOf);
    for (const [zone, cards] of Object.entries(zoneCards)) {
      const frame = rectOf(zone);
      expect(frame.x).toBe(zones[0]!.x);
      expect(frame.width).toBe(zones[0]!.width);
      for (const card of cards) {
        const rect = rectOf(card);
        // The hosts paint a card at its anatomy width: the node box is that width.
        expect(rect.width).toBe(cardWidth);
        expect(rect.x).toBeGreaterThanOrEqual(frame.x);
        expect(rect.x + rect.width).toBeLessThanOrEqual(frame.x + frame.width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(frame.y + frame.height);
      }
    }
    // The column fills the frame at the 0.62 display scale, or holds the
    // widest card when the frame is narrower than that (the fit zooms out).
    const drawn = scene.bounds!.width;
    const atScale = (width - 2 * FIT_PAINT_INSET) / 0.62;
    if (atScale >= cardWidth + 2 * 16 + 16) expect(drawn).toBeLessThanOrEqual(atScale + 1);
    expect(drawn).toBeGreaterThanOrEqual(Math.min(atScale, cardWidth + 2 * 16) - 1);
  });

  it("centres the cards of a zone that fills the column", () => {
    const { rectOf } = laidOut(480, 0.62);
    const frame = rectOf("memoire");
    const card = rectOf("engram");
    expect(Math.abs((card.x - frame.x) - (frame.x + frame.width - card.x - card.width))).toBeLessThan(1);
  });

  it("never breaks a zone title inside a word", () => {
    for (const width of [294, 360, 390]) {
      const { rectOf } = laidOut(width, 0.62);
      for (const zone of Object.keys(zoneCards)) {
        const entry = (presentation.entities as Record<string, unknown>)[occurrenceRef(`e.${zone}`)];
        const projected = projectZoneProps(entry as never, { entityId: occurrenceRef(`e.${zone}`), collapsed: false, width: rectOf(zone).width, toggleLabel: "toggle", resolveGlyph: () => ({ face: "" }) });
        if (projected.kind !== "zone") throw new Error(zone);
        const header = layoutZone({ ...projected.props, autoSize: true, completeText: true }, measure);
        if (!("header" in header) || header.header === undefined) throw new Error(zone);
        const lines = header.header.title.map((line) => line.text);
        expect(lines.join(" ")).toBe(projected.props.title);
      }
    }
  });

  it("keeps the static 1:1 column without a display scale", () => {
    const { rectOf } = laidOut(390);
    expect(rectOf("agents").width).toBe(380);
  });

  it("ignores the display scale above the narrow width", () => {
    const wide = laidOut(1440, 0.62).result;
    const plain = laidOut(1440).result;
    expect(JSON.stringify(wide.view)).toBe(JSON.stringify(plain.view));
  });
});

describe("hf-narrow Fix-3: routed gutters do not zoom the phone column out (P2-A)", () => {
  // r7-category-tone (first-paint reference): links run in gutters on both
  // sides of the stack, much wider than the reserved NARROW_ROUTE_GUTTERS.
  const members: Record<string, readonly string[]> = {
    "zone-routage": ["recus", "passerelle"],
    "zone-pilotage": ["collecte", "lecture", "controle", "consolidation"],
    "zone-stockage": ["journal", "instantanes", "champs"],
  };
  function r7(targetWidth: number, maxDisplayScale?: number, cache?: SceneLayoutInput["cache"]) {
    const fixture = r7CategoryToneFixture();
    const input: SceneLayoutInput = {
      document: fixture.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: fixture.presentation,
      hints: fixture.hints,
      collapsed: [],
      targetWidth,
      minReadableScale: 0.3,
      ...(maxDisplayScale === undefined ? {} : { maxDisplayScale }),
      ...(cache === undefined ? {} : { cache }),
      measureLines: cardLineMeasurer(measure),
    } as SceneLayoutInput;
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
    const scene = resolveSceneAtZoom(result, input, result.fit.zoom);
    const rectOf = (id: string) => scene.nodes.find((node) => node.occurrence === occurrenceRef(`e.${id}`))!.rect;
    return { scene, rectOf };
  }

  it.each([
    [360, false], [390, false], [414, false], [480, false],
    // The hosts lay out through the plan cache: its subtree memo must not
    // restore the first pass's column sizes into the retry.
    [390, true], [480, true],
  ])("lays the stack out on the content floor and keeps the display scale at %i px (cache: %s)", (width, cached) => {
    const { scene, rectOf } = r7(width, 0.62, cached ? createLayoutCache() as never : undefined);
    for (const [zone, cards] of Object.entries(members)) {
      const frame = rectOf(zone);
      for (const card of cards) {
        const rect = rectOf(card);
        expect(rect.x).toBeGreaterThanOrEqual(frame.x);
        expect(rect.x + rect.width).toBeLessThanOrEqual(frame.x + frame.width);
      }
      // Centred in its zone.
      const left = rectOf(cards[0]!).x - frame.x;
      const right = frame.x + frame.width - rectOf(cards[0]!).x - rectOf(cards[0]!).width;
      expect(Math.abs(left - right)).toBeLessThan(1);
    }
    // The drawing, gutters included, still shows at (nearly) the 0.62 display cap.
    expect((width - 2 * FIT_PAINT_INSET) / scene.bounds!.width).toBeGreaterThanOrEqual(0.6);
  });

  // diagram first paint (r7-category-tone 390, zone-routage folded): the
  // stretched column put the authored legend at full width, 2 world px from
  // the side-gutter route (under the route border clearance, and under the
  // 0.5 px check tolerance once painted below 0.25). The legend now keeps
  // its content width, centred, and every route keeps the border clearance.
  it.each([
    [360, "none"], [390, "none"], [390, "zone-routage"], [390, "zone-garde"], [414, "zone-routage"], [480, "none"],
  ])("keeps the authored legend centred and clear of every route at %i px (folded: %s)", (width, folded) => {
    const fixture = r7CategoryToneFixture({ folded: false });
    const input = {
      document: fixture.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: fixture.presentation,
      hints: fixture.hints,
      collapsed: folded === "none" ? [] : [occurrenceRef(`e.${folded}`)],
      targetWidth: width,
      minReadableScale: 0.3,
      maxDisplayScale: 0.62,
      cache: createLayoutCache(),
      measureLines: cardLineMeasurer(measure),
    } as unknown as SceneLayoutInput;
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
    const scene = resolveSceneAtZoom(result, input, result.fit.zoom);
    const legend = scene.nodes.find((node) => node.occurrence === occurrenceRef("e.legende"))!.rect;
    const column = scene.nodes.find((node) => node.occurrence === occurrenceRef("e.zone-stockage"))!.rect;
    const left = legend.x - column.x;
    const right = column.x + column.width - legend.x - legend.width;
    expect(left).toBeGreaterThanOrEqual(16);
    expect(Math.abs(left - right)).toBeLessThan(1);
    for (const edge of scene.edges) {
      for (let i = 1; i < edge.points.length; i++) {
        const a = edge.points[i - 1]!;
        const b = edge.points[i]!;
        const dx = Math.max(legend.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - legend.x - legend.width, 0);
        const dy = Math.max(legend.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - legend.y - legend.height, 0);
        expect(Math.hypot(dx, dy), `${edge.occurrence} segment ${i}`).toBeGreaterThanOrEqual(DEFAULT_ROUTE_BORDER_CLEARANCE - 1e-6);
      }
    }
  });

  it("keeps the website column filling the frame (no retry when the gutters fit)", () => {
    const { rectOf } = laidOut(480, 0.62);
    expect(rectOf("memoire").width).toBeGreaterThan(anatomyCardGeometry("v1").width + 2 * 16 + 100);
  });
});

describe("hf-narrow Fix-3: narrow forwarding gate (P1-B)", () => {
  const root = { stage_columns: ["a", "b"], transverse_bands: [{ id: "b0", items: [entityRef("z1"), entityRef("z2")] }] };
  const composed = (composition: Record<string, unknown>) => ({ composition: { stacks: {}, aspect: "free", fanIn: "separate", fanOut: "separate", legend: "host", ...composition } }) as unknown as LayoutHints;
  it("forwards scenes without a composition and the website composition", () => {
    expect(forwardsNarrowLayoutWidth(undefined)).toBe(true);
    expect(forwardsNarrowLayoutWidth({})).toBe(true);
    expect(forwardsNarrowLayoutWidth(hints)).toBe(true);
    expect(forwardsNarrowLayoutWidth(composed({ grids: { root } }))).toBe(true);
  });
  it("keeps side-by-side compositions on their nominal layout", () => {
    expect(forwardsNarrowLayoutWidth(composed({ grids: { root: { ...root, peripheral_columns: [{ id: "p", side: "start", items: [entityRef("z3")] }] } } }))).toBe(false);
    expect(forwardsNarrowLayoutWidth(composed({ grids: { root, [entityRef("z1")]: { stage_columns: ["x", "y"], transverse_bands: [] } } }))).toBe(false);
    expect(forwardsNarrowLayoutWidth(composed({ grids: { root, [entityRef("z1")]: { stage_columns: "inherit", transverse_bands: [] } } }))).toBe(true);
    expect(forwardsNarrowLayoutWidth(composed({ grids: { root }, stacks: { [entityRef("z1")]: { axis: "row" } } }))).toBe(false);
    expect(forwardsNarrowLayoutWidth(composed({ grids: { root }, stacks: { [entityRef("z1")]: { axis: "column" } } }))).toBe(true);
  });
});

describe("hf-narrow r3: explicit narrow widths obey the composition gate (P1-3)", () => {
  // Three zones side by side in one band, optionally with a peripheral
  // column: the single-column restack cannot fold the periphery, so neither a
  // forwarded frame width nor an explicit `targetWidth` may narrow it. Before
  // r3 the gate lived only in the hosts (`forwardsNarrowLayoutWidth`), and a
  // consumer passing `targetWidth = 414` restacked the peripheral layout
  // anyway.
  const root = (peripheral: boolean) => ({
    stage_columns: ["s1", "s2", "s3"],
    transverse_bands: [{ id: "b1", items: [entityRef("zone-a"), entityRef("zone-b"), entityRef("zone-c")] }],
    ...(peripheral
      ? { peripheral_columns: [{ id: "side", side: "end", items: [entityRef("panel")] }] }
      : {}),
    cells: {
      [entityRef("zone-a")]: { column: "s1" },
      [entityRef("zone-b")]: { column: "s2" },
      [entityRef("zone-c")]: { column: "s3" },
    },
  });
  function fixture(peripheral: boolean) {
    return buildGenericScene({
      id: peripheral ? "narrow-gate-peripheral" : "narrow-gate-stage",
      carries: ["hf-narrow-r3"],
      entities: [
        { id: "zone-a", container: true, title: "Zone A" },
        { id: "a-1", parent: "zone-a", title: "Card A1" },
        { id: "zone-b", container: true, title: "Zone B" },
        { id: "b-1", parent: "zone-b", title: "Card B1" },
        { id: "zone-c", container: true, title: "Zone C" },
        { id: "c-1", parent: "zone-c", title: "Card C1" },
        ...(peripheral
          ? [{ id: "panel", container: true, title: "Panel" }, { id: "p-1", parent: "panel", title: "Panel item" }]
          : []),
      ],
      relations: [],
      hintsV2: {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: { root: root(peripheral) },
      } as DsLayoutHintsV2,
    });
  }
  function laidOut(peripheral: boolean, targetWidth: number) {
    const scene = fixture(peripheral);
    const result = layoutMeasured(scene.document, {
      registry: scene.registry,
      bindings: scene.bindings,
      presentation: scene.presentation,
      measureLines: scene.measureLines,
      measureText: () => ({ width: 80, height: 20 }),
      targetWidth,
      hints: scene.hints,
    });
    if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
    const rectOf = (id: string) => result.view.entityOccurrences[occurrenceRef(`e.${id}`)]!.geometry;
    return { scene, rectOf };
  }

  it("reads the same eligibility in the hosts' gate and in the engine", () => {
    const peripheral = fixture(true);
    expect(forwardsNarrowLayoutWidth(peripheral.hints as LayoutHints)).toBe(false);
    expect(supportsNarrowRestack((peripheral.hints as LayoutHints).composition!)).toBe(false);
    const stageOnly = fixture(false);
    expect(forwardsNarrowLayoutWidth(stageOnly.hints as LayoutHints)).toBe(true);
    expect(supportsNarrowRestack((stageOnly.hints as LayoutHints).composition!)).toBe(true);
  });

  it("keeps a peripheral composition on its nominal layout at an explicit 414 px", () => {
    const { rectOf } = laidOut(true, 414);
    const nominal = laidOut(true, 1440);
    for (const id of ["zone-a", "zone-b", "zone-c", "panel", "a-1", "b-1", "c-1", "p-1"]) {
      expect(rectOf(id), id).toEqual(nominal.rectOf(id));
    }
    // One band: the three zones stay on one row at three x positions. The
    // phone column would put them at one x, one below the other.
    const [a, b, c] = ["zone-a", "zone-b", "zone-c"].map(rectOf);
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
    expect(Math.abs(b!.y - c!.y)).toBeLessThan(1);
    expect(new Set([a!.x, b!.x, c!.x]).size).toBe(3);
  });

  it("still restacks the same composition once the peripheral column is gone", () => {
    const { rectOf } = laidOut(false, 414);
    const nominal = laidOut(false, 1440);
    const [a, b, c] = ["zone-a", "zone-b", "zone-c"].map(rectOf);
    expect(a!.x).toBe(b!.x);
    expect(b!.x).toBe(c!.x);
    expect(b!.y).toBeGreaterThan(a!.y + a!.height);
    expect(c!.y).toBeGreaterThan(b!.y + b!.height);
    // The restack is a real change of layout, so the assertions above are not vacuous.
    expect(b!.x).not.toBe(nominal.rectOf("zone-b").x);
  });
});

describe("hf-narrow Fix-3: stacked header width (P1-C)", () => {

  it("stacks the header below a 600 px figure", () => {
    expect(NARROW_HEADER_MAX_WIDTH).toBe(599);
    expect(isNarrowHeaderWidth(599)).toBe(true);
    expect(isNarrowHeaderWidth(320)).toBe(true);
    expect(isNarrowHeaderWidth(600)).toBe(false);
    expect(isNarrowHeaderWidth(0)).toBe(false);
  });
});

describe("hf-narrow Fix-3: word-boundary wrap", () => {
  it("matches the shared wrap whenever every word fits", () => {
    for (const text of ["Plateforme agentique", "Agents de code", "sent-tech-design-system", "Site et apps"]) {
      expect(wrapAtWords(text, "title", 220, measure)).toEqual(wrapSlot(text, "title", 220, measure));
    }
  });
  it("ellipsizes a word wider than the line instead of breaking it", () => {
    // "Coordination" is about 229 px at the title size, "générale" about 156.
    const lines = wrapAtWords("Coordination générale", "title", 180, measure);
    // The shared scene wrap breaks the over-long word inside it.
    expect(wrapSlot("Coordination générale", "title", 180, measure)).not.toContain("Coordination");
    expect(lines).toHaveLength(2);
    expect(lines[0]!.endsWith("…")).toBe(true);
    expect("Coordination".startsWith(lines[0]!.slice(0, -1))).toBe(true);
    expect(lines[1]).toBe("générale");
    for (const line of lines) {
      expect(measure(line, "title", Number.MAX_SAFE_INTEGER, 1).lineWidths![0]!).toBeLessThanOrEqual(180.01);
    }
  });
});
