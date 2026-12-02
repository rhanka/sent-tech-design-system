import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  m3ProfileRegistry,
  shippedExecutorBindings,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveScene } from "../../src/presentation/diagramSceneModel.js";
import { renderCardSvg } from "../../src/presentation/renderCardSvg.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { renderZoneSvg } from "../../src/presentation/renderZoneSvg.js";
import { flowFixture } from "../../test-support/flowFixture.js";
import { nestedZoneFixture } from "../../test-support/nestedZoneFixture.js";
import { r7CategoryToneFixture } from "../../test-support/r7CategoryToneFixture.js";

const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

function extractByOccurrence(svg: string, occurrence: string): string {
  const escaped = occurrence.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`<g[^>]*data-scene-occurrence="${escaped}"[^>]*>[\\s\\S]*?</g>`).exec(svg);
  return match?.[0] ?? "";
}

describe("r7 category tones, configurable palette, and static SVG export", () => {
  it("paints card accents, border tints, and zone surfaces/frames from category tokens matching legend swatches", () => {
    const fixture = r7CategoryToneFixture();
    const { scene, svg } = renderSceneSvg({
      legend: "top-right",
      legendMode: "expanded",
      document: fixture.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: fixture.presentation,
      hints: fixture.hints,
      measureLines,
      collapsed: [],
      targetWidth: 800,
    });

    const nodeByOcc = new Map(scene.nodes.map((node) => [node.occurrence as string, node]));
    expect(nodeByOcc.get("occurrence:e.collecte")?.tone).toBe("outil-metier");
    expect(nodeByOcc.get("occurrence:e.zone-pilotage")?.tone).toBe("outil-metier");
    expect(nodeByOcc.get("occurrence:e.zone-stockage")?.tone).toBe("stockage-trace");

    const cardCollecte = extractByOccurrence(svg, "occurrence:e.collecte");
    expect(cardCollecte).toContain('data-tone="outil-metier"');
    expect(cardCollecte).toContain("var(--st-component-diagramTone-primary-accent");
    expect(cardCollecte).toContain("var(--st-component-diagramTone-primary-border");

    const cardPasserelle = extractByOccurrence(svg, "occurrence:e.passerelle");
    expect(cardPasserelle).toContain("var(--st-component-diagramTone-category2-accent");
    expect(cardPasserelle).toContain("var(--st-component-diagramTone-category2-border");

    const cardRecus = extractByOccurrence(svg, "occurrence:e.recus");
    expect(cardRecus).toContain("var(--st-component-diagramTone-warning-accent");

    const cardJournal = extractByOccurrence(svg, "occurrence:e.journal");
    expect(cardJournal).toContain("var(--st-component-diagramTone-success-accent");

    const cardScore = extractByOccurrence(svg, "occurrence:e.score");
    expect(cardScore).toContain("var(--st-component-diagramTone-error-accent");

    const zonePilotage = extractByOccurrence(svg, "occurrence:e.zone-pilotage");
    expect(zonePilotage).toContain('data-tone="outil-metier"');
    expect(zonePilotage).toContain("var(--st-component-diagramTone-primary-zoneSurface");
    expect(zonePilotage).toContain("var(--st-component-diagramTone-primary-zoneBorder");

    const zoneStockage = extractByOccurrence(svg, "occurrence:e.zone-stockage");
    expect(zoneStockage).toContain('data-tone="stockage-trace"');
    expect(zoneStockage).toContain("var(--st-component-diagramTone-success-zoneSurface");
    expect(zoneStockage).toContain("var(--st-component-diagramTone-success-zoneBorder");

    // Legend swatches must reference matching semantic/tone colours
    const keyOutil = /data-legend-key="entity:key-outil"><rect[^>]+/.exec(svg)?.[0];
    expect(keyOutil).toContain("#2563eb");
    const keyStockage = /data-legend-key="entity:key-stockage"><rect[^>]+/.exec(svg)?.[0];
    expect(keyStockage).toContain("var(--st-semantic-feedback-success");
  });

  it("retains category tone on folded zone summary cards", () => {
    const fixture = r7CategoryToneFixture({ folded: true });
    const { svg } = renderSceneSvg({
      document: fixture.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: fixture.presentation,
      hints: fixture.hints,
      measureLines,
      collapsed: fixture.defaultFolds,
    });

    const foldedZone = extractByOccurrence(svg, "occurrence:e.zone-pilotage");
    expect(foldedZone).toContain('data-tone="outil-metier"');
    expect(foldedZone).toContain("var(--st-component-diagramTone-primary-accent");
    expect(foldedZone).toContain("var(--st-component-diagramTone-primary-border");
  });

  it("overrides categoryTokens via view-level palette across legend swatches, cards, and zones", () => {
    const fixture = r7CategoryToneFixture({
      palette: {
        "outil-metier": "category5",
        "routage-flux": "info",
        "stockage-trace": "#0f766e",
      },
    });

    const { scene, svg } = renderSceneSvg({
      legend: "top-right",
      legendMode: "expanded",
      document: fixture.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: fixture.presentation,
      hints: fixture.hints,
      ...(fixture.palette === undefined ? {} : { palette: fixture.palette }),
      measureLines,
      collapsed: [],
    });

    const swatchOutil = scene.legend?.swatches?.find(row => row.key === "entity:key-outil");
    expect(swatchOutil?.fill).toContain("--st-semantic-data-category5");

    const cardCollecte = extractByOccurrence(svg, "occurrence:e.collecte");
    expect(cardCollecte).toContain("var(--st-component-diagramTone-category5-accent");

    const zonePilotage = extractByOccurrence(svg, "occurrence:e.zone-pilotage");
    expect(zonePilotage).toContain("var(--st-component-diagramTone-category5-zoneSurface");
    expect(zonePilotage).toContain("var(--st-component-diagramTone-category5-zoneBorder");

    const zoneRoutage = extractByOccurrence(svg, "occurrence:e.zone-routage");
    expect(zoneRoutage).toContain("var(--st-component-diagramTone-info-zoneSurface");

    const zoneStockage = extractByOccurrence(svg, "occurrence:e.zone-stockage");
    expect(zoneStockage).toContain("#0f766e");
    const swatchStockage = scene.legend?.swatches?.find(row => row.key === "entity:key-stockage");
    expect(swatchStockage?.fill).toBe("#0f766e");
  });

  it("preserves untoned zone depth surfaces and v1 REQ-R7-28 neutrality", () => {
    const v1 = nestedZoneFixture();
    const renderedV1 = renderSceneSvg({
      document: v1.document as unknown as SemanticDocument,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: v1.presentation,
      measureLines,
      collapsed: [],
    });
    expect(renderedV1.svg).not.toContain("diagramTone");
    expect(renderedV1.svg).toContain("svg:root{");

    // Legacy Card/Zone tones stay neutral chrome without diagramTone
    const legacyCard = renderCardSvg(
      { entityId: "entity:a", title: "Alpha", body: ["Line"], tone: "identity" },
    );
    expect(legacyCard.kind).toBe("rendered");
    if (legacyCard.kind === "rendered") {
      expect(legacyCard.svg).not.toContain("diagramTone");
    }

    const legacyZone = renderZoneSvg(
      { entityId: "entity:z", title: "Zone", depth: 1, tone: "proposal", collapsed: false },
    );
    expect(legacyZone.kind).toBe("rendered");
    if (legacyZone.kind === "rendered") {
      expect(legacyZone.svg).not.toContain("diagramTone");
      expect(legacyZone.svg).toContain("--st-component-diagramZone-surface2");
    }

    // Untitled r7 scene still renders cleanly without palette
    const f = flowFixture();
    const r7Presentation = {
      ...f.presentation,
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    };
    const layout = layoutScene({
      document: f.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: r7Presentation,
      measureLines,
      collapsed: [],
    });
    expect(layout.status).toBe("laid-out");
    if (layout.status === "laid-out") {
      const resolved = resolveScene(layout, {
        document: f.document,
        presentation: r7Presentation,
        measureLines,
      });
      expect(resolved.nodes.every((n) => n.tonePaint === undefined)).toBe(true);
    }
  });

  it("keeps world-unit r7 strokes and scopes tone defaults under the svg:root fallback", () => {
    const fixture = r7CategoryToneFixture();
    const { svg } = renderSceneSvg({
      document: fixture.document,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: fixture.presentation,
      hints: fixture.hints,
      measureLines,
      collapsed: [],
      targetWidth: 800,
    });

    const connectorTags = svg.match(/<path[^>]*(?:data-scene-edge|data-scene-leader|data-legend-swatch)[^>]*>/g) ?? [];
    expect(connectorTags.length).toBeGreaterThan(0);
    expect(connectorTags.some((tag) => tag.includes('vector-effect="non-scaling-stroke"'))).toBe(false);
    expect(svg).toContain("svg:root{");
    expect(svg).not.toContain(":where(svg:root");
    expect(svg).toContain("--st-component-diagramTone-primary-zoneSurface:");
    expect(svg).toContain("--st-component-diagramZone-surface1:");
  });
});
