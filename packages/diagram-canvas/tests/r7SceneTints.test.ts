import { describe, expect, it } from "vitest";
import {
  createState, entityRef, occurrenceRef, validateState,
} from "@sentropic/diagram-core";
import {
  convertR7Scene, nearestTintToken, R7_TINT_TOKEN_CANDIDATES, type R7Scene,
} from "../src/r7Scene.js";
import { cardLineMeasurer } from "../src/presentation/diagramCardModel.js";
import {
  shippedSceneBindings as bindings, shippedSceneRegistry as registry,
} from "../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../src/presentation/renderSceneSvg.js";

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

function extractByOccurrence(svg: string, occurrence: string): string {
  const escaped = occurrence.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`<g[^>]*data-scene-occurrence="${escaped}"[^>]*>[\\s\\S]*?</g>`).exec(svg);
  return match?.[0] ?? "";
}

describe("convertR7Scene card tints and legend", () => {
  it("keeps byte-identical output when palette and legend are omitted or empty", () => {
    const plain = convertR7Scene(baseScene);
    const plainJson = JSON.stringify(plain);
    expect(plain.presentation.legends).toEqual({});
    expect(plain.presentation.categoryTokens).toEqual([]);
    expect(plain.presentation.entities["occurrence:e.api"]?.categoryRef).toBeUndefined();
    expect(plain.document.entities["entity:legend"]).toBeUndefined();
    expect(validateState(createState(plain.document, [plain.view]), { registry, bindings })).toEqual([]);

    expect(JSON.stringify(convertR7Scene({ ...baseScene, palette: {} }))).toBe(plainJson);
    expect(JSON.stringify(convertR7Scene({ ...baseScene, palette: { tints: {} }, legend: { keys: [] } }))).toBe(plainJson);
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
          custom: "#FEF3C7",
          external: "#e8f6ed",
          managed: "#dbeafe",
        },
      },
      legend: {
        keys: [
          { color: "#DBEAFE", lines: "Managed service" },
          { color: "#fef3c7", lines: ["Custom", "extension"] },
          { color: "#E8F6ED", lines: ["External", "provider"] },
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

    // Tinted cards get categoryRef; untinted cards and zones do not when no untinted key exists.
    expect(converted.presentation.entities["occurrence:e.api"]?.categoryRef).toBe(entityRef("key.managed"));
    expect(converted.presentation.entities["occurrence:e.worker"]?.categoryRef).toBe(entityRef("key.custom"));
    expect(converted.presentation.entities["occurrence:e.partner"]?.categoryRef).toBe(entityRef("key.external"));
    expect(converted.presentation.entities["occurrence:e.plain"]?.categoryRef).toBeUndefined();
    expect(converted.presentation.entities["occurrence:e.core"]?.categoryRef).toBeUndefined();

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

  it("maps tints without a legend using tint names as labels, and appends unmatched tints after legend keys", () => {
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
      palette: { tints: { custom: "#fef3c7", external: "#e8f6ed" } },
      legend: { keys: [{ color: "#e8f6ed", lines: "External" }] },
    });
    expect(validateState(createState(partialLegend.document, [partialLegend.view]), { registry, bindings })).toEqual([]);
    expect(partialLegend.presentation.legends["occurrence:legend"]?.order).toEqual([
      entityRef("key.external"),
      entityRef("key.custom"),
    ]);
    expect(partialLegend.presentation.entities["occurrence:key.external"]?.text.title).toBe("External");
    expect(partialLegend.presentation.entities["occurrence:key.custom"]?.text.title).toBe("custom");
  });

  it("applies an untinted legend key (#ffffff) to untinted cards only", () => {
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
    expect(converted.presentation.entities["occurrence:e.worker"]?.categoryRef).toBe(entityRef("key.custom"));
    expect(converted.presentation.entities["occurrence:e.core"]?.categoryRef).toBeUndefined();
    expect(converted.presentation.categoryTokens).toEqual([
      { legendRef: entityRef("legend"), category: "untinted", token: "semantic.surface.raised" },
      { legendRef: entityRef("legend"), category: "custom", token: "semantic.data.category3" },
    ]);
  });

  it("validates unknown tints, invalid hex values, and the 12-tint limit", () => {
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
    }

    const twelveTints = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`tier-${i + 1}`, `#${(i + 1).toString(16)}080c0`]),
    );
    const okTwelve = convertR7Scene({ ...baseScene, palette: { tints: twelveTints } });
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

  it("maps exact and pastel hexes deterministically through nearestTintToken", () => {
    expect(nearestTintToken("#FFFFFF")).toBe("semantic.surface.raised");
    expect(nearestTintToken("#2563eb")).toBe("semantic.action.primary");
    expect(nearestTintToken("#16a34a")).toBe("semantic.feedback.success");
    expect(nearestTintToken("#d97706")).toBe("semantic.feedback.warning");
    expect(nearestTintToken("#dc2626")).toBe("semantic.feedback.error");
    expect(nearestTintToken("#dbeafe")).toBe("semantic.action.primary");
    expect(nearestTintToken("#e8f5e9")).toBe("semantic.feedback.success");
    expect(nearestTintToken("#fef3c7")).toBe("semantic.data.category6");
    expect(nearestTintToken("#f3e8ff")).toBe("semantic.data.category7");
  });

  it("renders tinted card tones and the authored legend in SVG, including when a zone folds or there are no links", () => {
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
      ],
      links: [
        { id: "l1", from: ["standard-card", "r"], to: ["custom-card", "l"], label: "calls" },
        { id: "l2", from: ["custom-card", "b"], to: ["external-card", "t"], style: "dashed", label: "syncs" },
      ],
      palette: {
        tints: {
          custom: "#fef3c7",
          external: "#e8f6ed",
          managed: "#dbeafe",
        },
      },
      legend: {
        keys: [
          { color: "#ffffff", lines: ["Standard", "service"] },
          { color: "#fef3c7", lines: "Custom module" },
          { color: "#e8f6ed", lines: "External peer" },
          { color: "#dbeafe", lines: "Managed tier" },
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

    // Tinted cards paint DS tone accents and borders.
    const customCard = extractByOccurrence(rendered.svg, "occurrence:e.custom-card");
    expect(customCard).toContain('data-tone="custom"');
    expect(customCard).toContain("var(--st-component-diagramTone-category6-accent");
    expect(customCard).toContain("var(--st-component-diagramTone-category6-border");

    const externalCard = extractByOccurrence(rendered.svg, "occurrence:e.external-card");
    expect(externalCard).toContain('data-tone="external"');
    expect(externalCard).toContain("var(--st-component-diagramTone-success-accent");
    expect(externalCard).toContain("var(--st-component-diagramTone-success-border");

    const managedCard = extractByOccurrence(rendered.svg, "occurrence:e.managed-card");
    expect(managedCard).toContain('data-tone="managed"');
    expect(managedCard).toContain("var(--st-component-diagramTone-primary-accent");
    expect(managedCard).toContain("var(--st-component-diagramTone-primary-border");

    // Untinted card carries the untinted category tone with visible neutral chrome.
    const standardCard = extractByOccurrence(rendered.svg, "occurrence:e.standard-card");
    expect(standardCard).toContain('data-tone="untinted"');
    expect(standardCard).toContain("var(--st-component-diagramCard-border");

    // Authored legend frame and its 4 keys render with DS swatches and labels.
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

    // Keys appear top-to-bottom in legend-key order.
    const keyY = (occ: string) => rendered.scene.nodes.find(n => n.occurrence === occ)!.rect.y;
    expect(keyY("occurrence:key.untinted")).toBeLessThan(keyY("occurrence:key.custom"));
    expect(keyY("occurrence:key.custom")).toBeLessThan(keyY("occurrence:key.external"));
    expect(keyY("occurrence:key.external")).toBeLessThan(keyY("occurrence:key.managed"));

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
    expect(extractByOccurrence(folded.svg, "occurrence:e.custom-card")).toContain('data-tone="custom"');

    // A scene with zero links still renders card tones and legend swatches.
    const edgeless = renderSceneSvg({
      ...convertR7Scene({ ...scene, links: [] }),
      registry,
      bindings,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1440,
    });
    expect(extractByOccurrence(edgeless.svg, "occurrence:e.custom-card")).toContain("var(--st-component-diagramTone-category6-accent");
    expect(extractByOccurrence(edgeless.svg, "occurrence:key.custom")).toContain('data-legend-key-swatch=""');
  });
});
