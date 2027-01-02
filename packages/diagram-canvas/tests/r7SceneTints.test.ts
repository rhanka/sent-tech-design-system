import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  createState, entityRef, m3ProfileRegistry, occurrenceRef, shippedExecutorBindings, validateState,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import {
  convertR7Scene, nearestTintToken, R7_TINT_TOKEN_CANDIDATES, type R7Scene,
} from "../src/r7Scene.js";
import { resolveCategoryTokenToPaint } from "../src/presentation/categoryTone.js";
import {
  cardLineMeasurer, defaultCardMeasure, sceneCardMeasure,
} from "../src/presentation/diagramCardModel.js";
import {
  shippedSceneBindings as bindings, shippedSceneRegistry as registry,
} from "../src/presentation/diagramSceneModel.js";
import { renderCardSvg } from "../src/presentation/renderCardSvg.js";
import { renderSceneSvg } from "../src/presentation/renderSceneSvg.js";

const ORIGIN_MAIN_GOLDEN = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "fixtures/r7-scene-origin-main.golden.json"), "utf8"),
) as {
  readonly sourceCommit: string;
  readonly converterJson: string;
  readonly cardSvg: string;
  readonly sceneSvg: string;
};

const baseScene: R7Scene = {
  schema: "r7-scene/1",
  id: "service-map",
  zones: [
    { id: "core", x: 0, y: 0, w: 600, h: 480, title: "Core platform", kicker: "Zone" },
  ],
  cards: [
    { id: "api", zone: "core", x: 60, y: 180, title: "Gateway", body: ["Routes traffic"] },
    { id: "worker", x: 740, y: 180, title: "Worker", body: ["Runs batch jobs"] },
  ],
  links: [
    { id: "dispatch", from: ["api", "r"], to: ["worker", "l"], label: "dispatches" },
  ],
};

// The fold-button lane changed exactly the button rules text, where that
// block is emitted, the fit property, `data-fold-button=""` and the hit
// rect fill. Stripping that accepted difference from both texts must leave
// the origin/main golden and today's scene byte-identical; anything else
// still fails here.
const withoutAcceptedFoldDifference = (svg: string): string => svg
  .replace(/svg\[data-display-scale="[^"]*"\]\{--st-diagram-fit:[^}]*\}/g, "")
  .replace(/(?<=\n)\[data-fold-button\][^\n]*\n/g, "")
  .replace(/(?<=\n)\.st-diagramCard-toggle[^\n]*\n/g, "")
  .replace(/--st-diagram-fit:[^;"]*;?/g, "")
  .replaceAll(' data-fold-button=""', "")
  .replace(/(<rect class="hit"[^>]*?) fill="transparent"/g, "$1")
  .replace(/\n<\/style>/g, "</style>");

function extractByOccurrence(svg: string, occurrence: string): string {
  const escaped = occurrence.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`<g[^>]*data-scene-occurrence="${escaped}"[^>]*>[\\s\\S]*?</g>`).exec(svg);
  return match?.[0] ?? "";
}

function extractCardRectFill(cardSvg: string): string | undefined {
  const match = /<rect x="1" y="1"[^>]*\sfill="([^"]+)"/.exec(cardSvg);
  return match?.[1];
}

describe("convertR7Scene card tints and legend", () => {
  it("matches origin/main golden byte-identically for converter JSON and untinted/opt-out card and scene SVGs", () => {
    const plain = convertR7Scene(baseScene);
    const plainJson = JSON.stringify(plain);
    expect(plainJson).toBe(ORIGIN_MAIN_GOLDEN.converterJson);
    expect(plain.presentation.legends).toEqual({});
    expect(plain.presentation.categoryTokens).toEqual([]);
    expect(plain.presentation.entities["occurrence:e.api"]?.categoryRef).toBeUndefined();
    expect(plain.presentation.entities["occurrence:e.api"]?.surfaceTint).toBeUndefined();
    expect(plain.document.entities["entity:legend"]).toBeUndefined();
    expect(validateState(createState(plain.document, [plain.view]), { registry, bindings })).toEqual([]);

    expect(JSON.stringify(convertR7Scene({ ...baseScene, palette: {} }))).toBe(ORIGIN_MAIN_GOLDEN.converterJson);
    expect(
      JSON.stringify(convertR7Scene({ ...baseScene, palette: { tints: {} }, legend: { keys: [] } })),
    ).toBe(ORIGIN_MAIN_GOLDEN.converterJson);

    // Existing generic@2 card with category tone renders byte-identically to origin/main when opt-in is off.
    const tonePaint = resolveCategoryTokenToPaint("semantic.action.primary", "managed");
    const optOutDefault = renderCardSvg({
      entityId: "entity:box.api",
      kicker: "Service",
      title: "Gateway",
      body: ["Routes traffic"],
      footer: "v2",
      tone: "managed",
      tonePaint,
    });
    expect(optOutDefault.kind).toBe("rendered");
    if (optOutDefault.kind === "rendered") {
      expect(optOutDefault.svg).toBe(ORIGIN_MAIN_GOLDEN.cardSvg);
      expect(extractCardRectFill(optOutDefault.svg)).toBe(
        "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))",
      );
    }

    const optOutExplicit = renderCardSvg({
      entityId: "entity:box.api",
      kicker: "Service",
      title: "Gateway",
      body: ["Routes traffic"],
      footer: "v2",
      tone: "managed",
      tonePaint,
      surfaceTint: false,
    });
    expect(optOutExplicit.kind).toBe("rendered");
    if (optOutExplicit.kind === "rendered") {
      expect(optOutExplicit.svg).toBe(ORIGIN_MAIN_GOLDEN.cardSvg);
    }

    // Opt-in on: only the card rect fill switches to the pale DS tone surface.
    const optIn = renderCardSvg({
      entityId: "entity:box.api",
      kicker: "Service",
      title: "Gateway",
      body: ["Routes traffic"],
      footer: "v2",
      tone: "managed",
      tonePaint,
      surfaceTint: true,
    });
    expect(optIn.kind).toBe("rendered");
    if (optIn.kind === "rendered") {
      expect(extractCardRectFill(optIn.svg)).toBe(
        "var(--st-component-diagramTone-primary-zoneSurface, #e6f0f6)",
      );
      expect(optIn.svg).toBe(
        ORIGIN_MAIN_GOLDEN.cardSvg.replace(
          'fill="var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))"',
          'fill="var(--st-component-diagramTone-primary-zoneSurface, #e6f0f6)"',
        ),
      );
    }

    // Existing generic@2 scene with categoryRef (opt-in off) renders byte-identically to origin/main.
    const doc: SemanticDocument = {
      documentId: "document:golden-cat" as SemanticDocument["documentId"],
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      entities: {
        "entity:api": { id: entityRef("api"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Gateway" } } },
        "entity:worker": { id: entityRef("worker"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Worker" } } },
        "entity:legend": { id: entityRef("legend"), profile: "generic@2", type: "legend", attributes: { name: { kind: "text", value: "Legend" } } },
        "entity:key.managed": { id: entityRef("key.managed"), profile: "generic@2", type: "legend-key", attributes: { name: { kind: "text", value: "Managed" }, category: { kind: "text", value: "managed" } } },
      },
      relations: {
        "relation:contains.key": { id: "relation:contains.key" as never, profile: "generic@2", type: "contains", attributes: {}, endpoints: [{ role: "parent", target: entityRef("legend") }, { role: "child", target: entityRef("key.managed") }] },
        "relation:link.1": { id: "relation:link.1" as never, profile: "generic@2", type: "link", attributes: {}, endpoints: [{ role: "source", target: entityRef("api") }, { role: "target", target: entityRef("worker") }] },
      },
      ports: {},
      resources: {},
      extensions: [],
      typeDefinitions: {},
    };
    const sceneRendered = renderSceneSvg({
      document: doc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
        entities: {
          "occurrence:e.api": { form: "card", text: { title: "Gateway", body: "Routes traffic" }, categoryRef: entityRef("key.managed") },
          "occurrence:e.worker": { form: "card", text: { title: "Worker", body: "Runs jobs" } },
          "occurrence:e.legend": { form: "legend", text: { title: "Legend" } },
          "occurrence:e.key.managed": { form: "legend-key", text: { title: "Managed" } },
        },
        legends: { "occurrence:e.legend": { order: [entityRef("key.managed")] } },
        categoryTokens: [{ legendRef: entityRef("legend"), category: "managed", token: "semantic.action.primary" }],
      },
      measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
      collapsed: [],
      targetWidth: 1000,
    });
    expect(withoutAcceptedFoldDifference(sceneRendered.svg)).toBe(withoutAcceptedFoldDifference(ORIGIN_MAIN_GOLDEN.sceneSvg));
  });

  it("maps tints and legend keys in legend-key order with case-insensitive hex matching and no raw hex in presentation", () => {
    const scene: R7Scene = {
      ...baseScene,
      cards: [
        { id: "api", zone: "core", x: 60, y: 180, title: "Gateway", tint: "managed" },
        { id: "worker", x: 740, y: 180, title: "Worker", tint: "custom" },
        { id: "partner", x: 740, y: 420, title: "Partner", tint: "external" },
        { id: "plain", x: 60, y: 540, title: "Standard node" },
      ],
      palette: {
        tints: {
          custom: "#FAEDC4",
          external: "#d0eddb",
          managed: "#e3ebfc",
        },
      },
      legend: {
        keys: [
          { color: "#E3EBFC", lines: "Managed service" },
          { color: "#faedc4", lines: ["Custom", "extension"] },
          { color: "#D0EDDB", lines: ["External", "provider"] },
        ],
      },
    };

    const converted = convertR7Scene(scene);
    expect(validateState(createState(converted.document, [converted.view]), { registry, bindings })).toEqual([]);

    // Legend preserves exact legend-key order rather than palette declaration order.
    expect(converted.presentation.legends["occurrence:legend"]).toEqual({
      order: [entityRef("key.managed"), entityRef("key.custom"), entityRef("key.external")],
    });
    expect(converted.presentation.entities["occurrence:key.managed"]?.text.title).toBe("Managed service");
    expect(converted.presentation.entities["occurrence:key.custom"]?.text.title).toBe("Custom extension");
    expect(converted.presentation.entities["occurrence:key.external"]?.text.title).toBe("External provider");

    // Tinted cards get categoryRef and opt-in surfaceTint; untinted cards without untinted key and zones do not.
    expect(converted.presentation.entities["occurrence:e.api"]?.categoryRef).toBe(entityRef("key.managed"));
    expect(converted.presentation.entities["occurrence:e.api"]?.surfaceTint).toBe(true);
    expect(converted.presentation.entities["occurrence:e.worker"]?.categoryRef).toBe(entityRef("key.custom"));
    expect(converted.presentation.entities["occurrence:e.worker"]?.surfaceTint).toBe(true);
    expect(converted.presentation.entities["occurrence:e.partner"]?.categoryRef).toBe(entityRef("key.external"));
    expect(converted.presentation.entities["occurrence:e.partner"]?.surfaceTint).toBe(true);
    expect(converted.presentation.entities["occurrence:e.plain"]?.categoryRef).toBeUndefined();
    expect(converted.presentation.entities["occurrence:e.plain"]?.surfaceTint).toBeUndefined();
    expect(converted.presentation.entities["occurrence:e.core"]?.categoryRef).toBeUndefined();
    expect(converted.presentation.entities["occurrence:e.core"]?.surfaceTint).toBeUndefined();

    // Persisted view strips transient surfaceTint cleanly.
    expect((converted.view.presentation.diagram?.entities["occurrence:e.api"] as Record<string, unknown> | undefined)?.surfaceTint).toBeUndefined();

    // Category tokens use DS tokens from the fixed candidate list — never raw hex.
    const allowedTokens = new Set(R7_TINT_TOKEN_CANDIDATES.map(c => c.token));
    expect(converted.presentation.categoryTokens).toEqual([
      { legendRef: entityRef("legend"), category: "managed", token: "semantic.action.primary" },
      { legendRef: entityRef("legend"), category: "custom", token: "semantic.data.category6" },
      { legendRef: entityRef("legend"), category: "external", token: "semantic.feedback.success" },
    ]);
    for (const binding of converted.presentation.categoryTokens) {
      expect(allowedTokens.has(binding.token)).toBe(true);
    }
    expect(JSON.stringify(converted.presentation)).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(JSON.stringify(converted.view.presentation.diagram)).not.toMatch(/#[0-9a-f]{3,6}/i);
  });

  it("maps used tints without a legend, appends unmatched used tints after legend keys, and omits unused palette tints", () => {
    const noLegend = convertR7Scene({
      ...baseScene,
      cards: [
        { id: "api", zone: "core", x: 60, y: 180, title: "Gateway", tint: "Custom Tier" },
        { id: "worker", x: 740, y: 180, title: "Worker", tint: "external" },
      ],
      palette: {
        tints: {
          "Custom Tier": "#ffedd5",
          external: "#f3e8ff",
          unused: "#d0eddb",
        },
      },
    });
    expect(validateState(createState(noLegend.document, [noLegend.view]), { registry, bindings })).toEqual([]);
    expect(noLegend.presentation.legends["occurrence:legend"]?.order).toEqual([
      entityRef("key.custom-tier"),
      entityRef("key.external"),
    ]);
    expect(noLegend.presentation.entities["occurrence:key.custom-tier"]?.text.title).toBe("Custom Tier");
    expect(noLegend.presentation.entities["occurrence:key.external"]?.text.title).toBe("external");
    expect(noLegend.presentation.entities["occurrence:key.unused"]).toBeUndefined();
    expect(noLegend.presentation.entities["occurrence:e.api"]?.categoryRef).toBe(entityRef("key.custom-tier"));
    expect(noLegend.presentation.categoryTokens).toEqual([
      { legendRef: entityRef("legend"), category: "custom-tier", token: "semantic.data.category2" },
      { legendRef: entityRef("legend"), category: "external", token: "semantic.data.category7" },
    ]);

    const partialLegend = convertR7Scene({
      ...baseScene,
      cards: [
        { id: "api", zone: "core", x: 60, y: 180, title: "Gateway", tint: "custom" },
        { id: "worker", x: 740, y: 180, title: "Worker", tint: "external" },
      ],
      palette: { tints: { custom: "#fef3c7", external: "#e8f6ed", spare: "#dbeafe" } },
      legend: { keys: [{ color: "#e8f6ed", lines: "External" }] },
    });
    expect(validateState(createState(partialLegend.document, [partialLegend.view]), { registry, bindings })).toEqual([]);
    expect(partialLegend.presentation.legends["occurrence:legend"]?.order).toEqual([
      entityRef("key.external"),
      entityRef("key.custom"),
    ]);
    expect(partialLegend.presentation.entities["occurrence:key.external"]?.text.title).toBe("External");
    expect(partialLegend.presentation.entities["occurrence:key.custom"]?.text.title).toBe("custom");
    expect(partialLegend.presentation.entities["occurrence:key.spare"]).toBeUndefined();

    // Two palette tints sharing a hex matched by one legend key share a single legend category.
    const sharedHex = convertR7Scene({
      ...baseScene,
      cards: [
        { id: "api", zone: "core", x: 60, y: 180, title: "Gateway", tint: "tier-a" },
        { id: "worker", x: 740, y: 180, title: "Worker", tint: "tier-b" },
      ],
      palette: { tints: { "tier-a": "#e3ebfc", "tier-b": "#E3EBFC" } },
      legend: { keys: [{ color: "#e3ebfc", lines: "Shared tier" }] },
    });
    expect(sharedHex.presentation.legends["occurrence:legend"]?.order).toEqual([entityRef("key.tier-a")]);
    expect(sharedHex.presentation.entities["occurrence:e.api"]?.categoryRef).toBe(entityRef("key.tier-a"));
    expect(sharedHex.presentation.entities["occurrence:e.worker"]?.categoryRef).toBe(entityRef("key.tier-a"));
  });

  it("applies an untinted legend key (#ffffff) to untinted cards only and leaves surfaceTint off when palette.tints is absent", () => {
    const converted = convertR7Scene({
      ...baseScene,
      cards: [
        { id: "api", zone: "core", x: 60, y: 180, title: "Gateway" },
        { id: "worker", x: 740, y: 180, title: "Worker", tint: "custom" },
      ],
      palette: { tints: { custom: "#fee2e2" } },
      legend: {
        keys: [
          { color: "#fff", lines: ["Standard", "component"] },
          { color: "#FEE2E2", lines: "Custom component" },
        ],
      },
    });
    expect(validateState(createState(converted.document, [converted.view]), { registry, bindings })).toEqual([]);
    expect(converted.presentation.legends["occurrence:legend"]?.order).toEqual([
      entityRef("key.untinted"),
      entityRef("key.custom"),
    ]);
    expect(converted.presentation.entities["occurrence:key.untinted"]?.text.title).toBe("Standard component");
    expect(converted.presentation.entities["occurrence:e.api"]?.categoryRef).toBe(entityRef("key.untinted"));
    // The untinted key resolves to the plain raised surface: the card keeps the
    // default fill so a theme override of --st-component-diagramCard-surface applies.
    expect(converted.presentation.entities["occurrence:e.api"]?.surfaceTint).toBeUndefined();
    const untintedCard = renderCardSvg({
      entityId: "entity:box.api",
      kicker: "Service",
      title: "Gateway",
      body: [],
      tonePaint: resolveCategoryTokenToPaint("semantic.surface.raised"),
      ...(converted.presentation.entities["occurrence:e.api"]?.surfaceTint === true && { surfaceTint: true }),
    });
    expect(untintedCard.kind).toBe("rendered");
    if (untintedCard.kind === "rendered") {
      expect(extractCardRectFill(untintedCard.svg)).toBe(
        "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))",
      );
    }
    expect(converted.presentation.entities["occurrence:e.worker"]?.categoryRef).toBe(entityRef("key.custom"));
    expect(converted.presentation.entities["occurrence:e.worker"]?.surfaceTint).toBe(true);
    expect(converted.presentation.entities["occurrence:e.core"]?.categoryRef).toBeUndefined();
    expect(converted.presentation.categoryTokens).toEqual([
      { legendRef: entityRef("legend"), category: "untinted", token: "semantic.surface.raised" },
      { legendRef: entityRef("legend"), category: "custom", token: "semantic.data.category3" },
    ]);

    // Legend without palette.tints must NOT turn surfaceTint on.
    const legendOnly = convertR7Scene({
      ...baseScene,
      legend: { keys: [{ color: "#ffffff", lines: "Standard component" }] },
    });
    expect(legendOnly.presentation.entities["occurrence:e.api"]?.categoryRef).toBe(entityRef("key.untinted"));
    expect(legendOnly.presentation.entities["occurrence:e.api"]?.surfaceTint).toBeUndefined();
  });

  it("validates unknown tints, invalid hex values, duplicate legend keys, multiple untinted keys, and the 12-tint limit", () => {
    expect(() => convertR7Scene({
      ...baseScene,
      cards: [{ ...baseScene.cards[0]!, tint: "missing" }],
    })).toThrow(/unknown tint.*"missing".*api/);

    expect(() => convertR7Scene({
      ...baseScene,
      cards: [{ ...baseScene.cards[0]!, tint: "toString" }],
      palette: { tints: { custom: "#fef3c7" } },
    })).toThrow(/unknown tint/);

    for (const bad of ["", "blue", "#12345", "#1234567", "#gggggg", "rgb(0,0,0)", "ffffff"]) {
      expect(() => convertR7Scene({
        ...baseScene,
        palette: { tints: { custom: bad } },
      })).toThrow(/invalid hex/);

      expect(() => convertR7Scene({
        ...baseScene,
        legend: { keys: [{ color: bad, lines: "Standard" }] },
      })).toThrow(/invalid hex/);

      expect(() => nearestTintToken(bad)).toThrow(/invalid hex/);
    }

    expect(() => convertR7Scene({
      ...baseScene,
      palette: { tints: { custom: "#fef3c7" } },
      legend: {
        keys: [
          { color: "#fef3c7", lines: "First" },
          { color: "#FEF3C7", lines: "Duplicate" },
        ],
      },
    })).toThrow(/duplicate legend key color/i);

    expect(() => convertR7Scene({
      ...baseScene,
      palette: { tints: { custom: "#fef3c7" } },
      legend: {
        keys: [
          { color: "#ffffff", lines: "Standard" },
          { color: "#fafafa", lines: "Also untinted" },
        ],
      },
    })).toThrow(/multiple legend keys match no palette tint/i);

    const twelveTints = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`tier-${i + 1}`, `#${(i + 1).toString(16)}080c0`]),
    );
    const twelveKeys = Object.entries(twelveTints).map(([name, color]) => ({ color, lines: name }));
    const okTwelve = convertR7Scene({
      ...baseScene,
      palette: { tints: twelveTints },
      legend: { keys: twelveKeys },
    });
    expect(okTwelve.presentation.categoryTokens).toHaveLength(12);
    expect(validateState(createState(okTwelve.document, [okTwelve.view]), { registry, bindings })).toEqual([]);

    const thirteenTints = { ...twelveTints, "tier-13": "#ffeedd" };
    expect(() => convertR7Scene({ ...baseScene, palette: { tints: thirteenTints } })).toThrow(/too many tints.*13/);

    expect(() => convertR7Scene({
      ...baseScene,
      legend: { keys: [{ color: "#ffffff", lines: ["  "] }] },
    })).toThrow(/legend key label/);
  });

  it("ignores link color, labelAt and via fields", () => {
    const withExtra = convertR7Scene({
      ...baseScene,
      links: [{
        ...baseScene.links[0]!,
        ...({ color: "#2563eb", labelAt: 0.35, via: [[300, 120]] } as Record<string, unknown>),
      }],
    });
    expect(JSON.stringify(withExtra)).toBe(JSON.stringify(convertR7Scene(baseScene)));
  });

  it("maps exact, pastel, and low-chroma neutral hexes deterministically through nearestTintToken and resolves neutral border tokens", () => {
    // Pinned palette hexes
    expect(nearestTintToken("#e3ebfc")).toBe("semantic.action.primary");
    expect(nearestTintToken("#d0eddb")).toBe("semantic.feedback.success");
    expect(nearestTintToken("#faedc4")).toBe("semantic.data.category6");
    expect(nearestTintToken("#ffffff")).toBe("semantic.surface.raised");

    // Low-chroma greys stay neutral rather than mapping to chromatic slots.
    expect(nearestTintToken("#f4f4f4")).toBe("semantic.surface.subtle");
    expect(nearestTintToken("#eeeeee")).toBe("semantic.border.subtle");
    expect(nearestTintToken("#e2e8f0")).toBe("semantic.border.subtle");
    expect(nearestTintToken("#94a3b8")).toBe("semantic.border.strong");

    // Direct DS accents and other pastels
    expect(nearestTintToken("#2563eb")).toBe("semantic.action.primary");
    expect(nearestTintToken("#16a34a")).toBe("semantic.feedback.success");
    expect(nearestTintToken("#d97706")).toBe("semantic.feedback.warning");
    expect(nearestTintToken("#dc2626")).toBe("semantic.feedback.error");
    expect(nearestTintToken("#dbeafe")).toBe("semantic.action.primary");
    expect(nearestTintToken("#e8f5e9")).toBe("semantic.feedback.success");
    expect(nearestTintToken("#fef3c7")).toBe("semantic.data.category6");
    expect(nearestTintToken("#f3e8ff")).toBe("semantic.data.category7");

    // Neutral border tokens resolve cleanly to --st-semantic-border-* vars with neutral card chrome.
    const borderSubtlePaint = resolveCategoryTokenToPaint("semantic.border.subtle", "muted");
    expect(borderSubtlePaint.swatchFill).toBe("var(--st-semantic-border-subtle, #e2e8f0)");
    expect(borderSubtlePaint.zoneSurface).toBe("var(--st-semantic-border-subtle, #e2e8f0)");
    expect(borderSubtlePaint.border).toContain("--st-component-diagramCard-border");
    expect(borderSubtlePaint.accent).toContain("--st-component-diagramCard-border");

    const borderStrongPaint = resolveCategoryTokenToPaint("semantic.border.strong", "slate");
    expect(borderStrongPaint.swatchFill).toBe("var(--st-semantic-border-strong, #94a3b8)");
    expect(borderStrongPaint.zoneSurface).toContain("--st-semantic-border-strong");
    expect(borderStrongPaint.zoneSurface).toContain("color-mix(");
    expect(borderStrongPaint.border).toContain("--st-component-diagramCard-border");
    expect(borderStrongPaint.accent).toContain("--st-component-diagramCard-border");
  });

  it("renders tinted card surface fills, borders, accents, untinted fills, mid-grey tints, and the authored legend in SVG", () => {
    const scene: R7Scene = {
      schema: "r7-scene/1",
      id: "tinted-topology",
      zones: [
        { id: "core", x: 0, y: 0, w: 580, h: 460, title: "Core zone", kicker: "Platform" },
      ],
      cards: [
        { id: "standard-card", zone: "core", x: 60, y: 180, title: "Standard API" },
        { id: "custom-card", x: 720, y: 40, title: "Custom Engine", tint: "custom" },
        { id: "external-card", x: 720, y: 280, title: "External Hub", tint: "external" },
        { id: "managed-card", x: 720, y: 520, title: "Managed Store", tint: "managed" },
        { id: "muted-card", x: 720, y: 760, title: "Archived Node", tint: "muted" },
      ],
      links: [
        { id: "l1", from: ["standard-card", "r"], to: ["custom-card", "l"], label: "calls" },
        { id: "l2", from: ["custom-card", "b"], to: ["external-card", "t"], style: "dashed", label: "syncs" },
      ],
      palette: {
        tints: {
          custom: "#faedc4",
          external: "#d0eddb",
          managed: "#e3ebfc",
          muted: "#e2e8f0",
        },
      },
      legend: {
        keys: [
          { color: "#ffffff", lines: ["Standard", "service"] },
          { color: "#faedc4", lines: "Custom module" },
          { color: "#d0eddb", lines: "External peer" },
          { color: "#e3ebfc", lines: "Managed tier" },
          { color: "#e2e8f0", lines: "Muted archive" },
        ],
      },
    };

    const converted = convertR7Scene(scene);
    const rendered = renderSceneSvg({
      ...converted,
      registry,
      bindings,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1440,
    });

    expect(validateState(createState(converted.document, [rendered.result.view]), { registry, bindings })).toEqual([]);
    expect(rendered.scene.r7Connectors).toBe(true);

    // Tinted cards paint pale DS tone surface fill, plus DS border and left accent bar.
    const customCard = extractByOccurrence(rendered.svg, "occurrence:e.custom-card");
    expect(customCard).toContain('data-tone="custom"');
    expect(extractCardRectFill(customCard)).toBe("var(--st-component-diagramTone-category6-zoneSurface, #fdfaed)");
    expect(customCard).toContain("var(--st-component-diagramTone-category6-accent");
    expect(customCard).toContain("var(--st-component-diagramTone-category6-border");

    const externalCard = extractByOccurrence(rendered.svg, "occurrence:e.external-card");
    expect(externalCard).toContain('data-tone="external"');
    expect(extractCardRectFill(externalCard)).toBe("var(--st-component-diagramTone-success-zoneSurface, #e8f6ed)");
    expect(externalCard).toContain("var(--st-component-diagramTone-success-accent");
    expect(externalCard).toContain("var(--st-component-diagramTone-success-border");

    const managedCard = extractByOccurrence(rendered.svg, "occurrence:e.managed-card");
    expect(managedCard).toContain('data-tone="managed"');
    expect(extractCardRectFill(managedCard)).toBe("var(--st-component-diagramTone-primary-zoneSurface, #e6f0f6)");
    expect(managedCard).toContain("var(--st-component-diagramTone-primary-accent");
    expect(managedCard).toContain("var(--st-component-diagramTone-primary-border");

    // Mid-grey neutral tint uses --st-semantic-border-subtle surface and neutral chrome.
    const mutedCard = extractByOccurrence(rendered.svg, "occurrence:e.muted-card");
    expect(mutedCard).toContain('data-tone="muted"');
    expect(extractCardRectFill(mutedCard)).toBe("var(--st-semantic-border-subtle, #e2e8f0)");
    expect(mutedCard).toContain("var(--st-component-diagramCard-border");

    // Untinted card on the plain raised key keeps the default card fill (theme override applies) and visible neutral chrome.
    const standardCard = extractByOccurrence(rendered.svg, "occurrence:e.standard-card");
    expect(standardCard).toContain('data-tone="untinted"');
    expect(extractCardRectFill(standardCard)).toBe("var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))");
    expect(standardCard).toContain("var(--st-component-diagramCard-border");

    // Untinted card in a tinted scene WITHOUT an untinted legend key keeps resting card surface fill.
    const noUntintedKeyScene = convertR7Scene({
      ...scene,
      legend: { keys: scene.legend!.keys.slice(1) },
    });
    const noUntintedKeyRendered = renderSceneSvg({
      ...noUntintedKeyScene,
      registry,
      bindings,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1440,
    });
    expect(extractCardRectFill(extractByOccurrence(noUntintedKeyRendered.svg, "occurrence:e.standard-card"))).toBe(
      "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised))",
    );
    expect(extractCardRectFill(extractByOccurrence(noUntintedKeyRendered.svg, "occurrence:e.custom-card"))).toBe(
      "var(--st-component-diagramTone-category6-zoneSurface, #fdfaed)",
    );

    // Authored legend frame and its 5 keys render with DS swatches and labels.
    expect(rendered.svg).toContain('data-scene-occurrence="occurrence:legend" data-authored-legend=""');
    const keyUntinted = extractByOccurrence(rendered.svg, "occurrence:key.untinted");
    expect(keyUntinted).toContain('data-legend-key-swatch=""');
    expect(keyUntinted).toContain("var(--st-semantic-surface-raised");
    expect(keyUntinted).toContain("Standard service");

    const keyCustom = extractByOccurrence(rendered.svg, "occurrence:key.custom");
    expect(keyCustom).toContain('data-legend-key-swatch=""');
    expect(keyCustom).toContain("var(--st-semantic-data-category6");
    expect(keyCustom).toContain("Custom module");

    const keyExternal = extractByOccurrence(rendered.svg, "occurrence:key.external");
    expect(keyExternal).toContain("var(--st-semantic-feedback-success");
    expect(keyExternal).toContain("External peer");

    const keyManaged = extractByOccurrence(rendered.svg, "occurrence:key.managed");
    expect(keyManaged).toContain("var(--st-semantic-action-primary");
    expect(keyManaged).toContain("Managed tier");

    const keyMuted = extractByOccurrence(rendered.svg, "occurrence:key.muted");
    expect(keyMuted).toContain("var(--st-semantic-border-subtle");
    expect(keyMuted).toContain("Muted archive");

    // Keys appear top-to-bottom in legend-key order.
    const keyY = (occ: string) => rendered.scene.nodes.find(n => n.occurrence === occ)!.rect.y;
    expect(keyY("occurrence:key.untinted")).toBeLessThan(keyY("occurrence:key.custom"));
    expect(keyY("occurrence:key.custom")).toBeLessThan(keyY("occurrence:key.external"));
    expect(keyY("occurrence:key.external")).toBeLessThan(keyY("occurrence:key.managed"));
    expect(keyY("occurrence:key.managed")).toBeLessThan(keyY("occurrence:key.muted"));

    // Folding the functional zone keeps the legend and visible tinted cards intact.
    const folded = renderSceneSvg({
      ...converted,
      registry,
      bindings,
      measureLines: cardLineMeasurer(),
      collapsed: [occurrenceRef("e.core")],
      targetWidth: 1440,
    });
    expect(folded.svg).toContain('data-scene-occurrence="occurrence:legend" data-authored-legend=""');
    expect(extractCardRectFill(extractByOccurrence(folded.svg, "occurrence:e.custom-card"))).toBe(
      "var(--st-component-diagramTone-category6-zoneSurface, #fdfaed)",
    );

    // A scene with zero links still renders tinted card fills and legend swatches.
    const edgeless = renderSceneSvg({
      ...convertR7Scene({ ...scene, links: [] }),
      registry,
      bindings,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1440,
    });
    const edgelessCustom = extractByOccurrence(edgeless.svg, "occurrence:e.custom-card");
    expect(extractCardRectFill(edgelessCustom)).toBe("var(--st-component-diagramTone-category6-zoneSurface, #fdfaed)");
    expect(edgelessCustom).toContain("var(--st-component-diagramTone-category6-accent");
    expect(extractByOccurrence(edgeless.svg, "occurrence:key.custom")).toContain('data-legend-key-swatch=""');
  });
});
