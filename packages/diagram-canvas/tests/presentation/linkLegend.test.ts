import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entityRef,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  shippedExecutorBindings,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import {
  buildSceneLinkLegend,
  collectLegendEntityMarks,
  collectLinkLegendStyles,
  createLayoutCache,
  defaultLegendMarkLabel,
  defaultLegendTitle,
  defaultLinkStyleLabel,
  layoutMeasured,
  LINK_LEGEND_CORNER_RADIUS,
  LINK_LEGEND_GAP,
  LINK_LEGEND_HEADER_GAP,
  LINK_LEGEND_HEADER_HEIGHT,
  LINK_LEGEND_MIN_WIDTH,
  LINK_LEGEND_PADDING,
  LINK_LEGEND_ROW_GAP,
  LINK_LEGEND_ROW_HEIGHT,
  linkLegendSwatchGeometry,
  linkStyleKey,
  rectsIntersect,
  resolveLegendKeySwatch,
} from "../../src/index.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveScene, sceneFit, type ScenePresentation } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { r7AuthoredLegendFixture } from "../../test-support/r7AuthoredLegendFixture.js";

const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

function multiStyleFixture() {
  const document = {
    documentId: "document:auto-link-legend",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    entities: {
      "entity:zone": { id: "entity:zone", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Core" } } },
      "entity:a": { id: "entity:a", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Alpha" } } },
      "entity:b": { id: "entity:b", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Beta" } } },
      "entity:c": { id: "entity:c", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Gamma" } } },
      "entity:ext": { id: "entity:ext", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "External" } } },
    },
    relations: {
      "relation:contains.a": { id: "relation:contains.a", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:a" }], attributes: {} },
      "relation:contains.b": { id: "relation:contains.b", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:b" }], attributes: {} },
      "relation:contains.c": { id: "relation:contains.c", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:c" }], attributes: {} },
      "relation:r-dotted": { id: "relation:r-dotted", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:a" }, { role: "target", target: "entity:b" }], attributes: { label: { kind: "text", value: "observes" } } },
      "relation:r-emphasis": { id: "relation:r-emphasis", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:b" }, { role: "target", target: "entity:c" }], attributes: { label: { kind: "text", value: "critical" } } },
      "relation:r-default": { id: "relation:r-default", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:a" }, { role: "target", target: "entity:c" }], attributes: { label: { kind: "text", value: "calls" } } },
      "relation:r-proposed": { id: "relation:r-proposed", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:a" }, { role: "target", target: "entity:ext" }], attributes: { label: { kind: "text", value: "proposed" } } },
    },
    ports: {},
    resources: {},
    extensions: [],
  } as unknown as SemanticDocument;

  const presentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    entities: {
      "occurrence:e.zone": { form: "container", text: { title: "Core", subtitle: "Zone" }, anatomy: "v2" },
      "occurrence:e.a": { form: "card", text: { title: "Alpha", body: "Service A" }, anatomy: "v2" },
      "occurrence:e.b": { form: "card", text: { title: "Beta", body: "Service B" }, anatomy: "v2" },
      "occurrence:e.c": { form: "card", text: { title: "Gamma", body: "Service C" }, anatomy: "v2" },
      "occurrence:e.ext": { form: "card", text: { title: "External", body: "Peer" }, anatomy: "v2" },
    },
    relations: {
      "relation:r-dotted": { strokeStyle: "dotted", arrowhead: "arrow" },
      "relation:r-emphasis": { arrowhead: "none", emphasis: "emphasis" },
      "relation:r-default": { strokeStyle: "solid", arrowhead: "arrow" },
      "relation:r-proposed": { strokeStyle: "dashed", arrowhead: "arrow" },
    },
    legends: {},
    categoryTokens: [],
  } as unknown as ScenePresentation;

  return { document, presentation };
}

describe("automatic link-style legend (DE-2 step 4)", () => {
  it("omits the legend for zero edges or a single distinct link style", () => {
    expect(collectLinkLegendStyles([])).toEqual([]);
    expect(collectLinkLegendStyles([{}, { strokeStyle: "solid", arrowhead: "arrow" }, { arrowhead: "arrow", emphasis: "default" }])).toEqual([]);
    expect(collectLinkLegendStyles([{ strokeStyle: "dashed" }, { strokeStyle: "dashed", arrowhead: "arrow" }])).toEqual([]);

    // ERD and flow edges are not counted as link-style legend entries.
    expect(collectLinkLegendStyles([{ strokeStyle: "dashed", markers: "<path/>" }, { strokeStyle: "dotted", directed: true }])).toEqual([]);

    const contentBounds = { x: 0, y: 0, width: 800, height: 400 };
    expect(buildSceneLinkLegend({ edges: [{}], contentBounds, measureLines })).toBeUndefined();
    expect(
      buildSceneLinkLegend({
        edges: [{ strokeStyle: "solid" }, { strokeStyle: "dashed" }],
        contentBounds,
        measureLines,
        anchor: "none",
      }),
    ).toBeUndefined();
  });

  it("orders distinct styles in fixed canonical order regardless of edge order", () => {
    const forward = collectLinkLegendStyles([
      { strokeStyle: "dotted", arrowhead: "arrow" },
      { strokeStyle: "dashed", emphasis: "emphasis" },
      { strokeStyle: "solid", arrowhead: "none", emphasis: "emphasis" },
      { strokeStyle: "solid", arrowhead: "arrow" },
      { strokeStyle: "dashed" },
    ]);
    const reversed = collectLinkLegendStyles([
      { strokeStyle: "dashed" },
      { strokeStyle: "solid", arrowhead: "arrow" },
      { strokeStyle: "solid", arrowhead: "none", emphasis: "emphasis" },
      { strokeStyle: "dashed", emphasis: "emphasis" },
      { strokeStyle: "dotted", arrowhead: "arrow" },
    ]);
    expect(forward.map((e) => e.key)).toEqual([
      "solid:arrow:default",
      "solid:none:emphasis",
      "dashed:arrow:default",
      "dashed:arrow:emphasis",
      "dotted:arrow:default",
    ]);
    expect(reversed.map((e) => e.key)).toEqual(forward.map((e) => e.key));
    expect(defaultLinkStyleLabel(forward[0]!)).toBe("Link");
    expect(defaultLinkStyleLabel(forward[2]!)).toBe("Proposed (dashed)");
    expect(defaultLinkStyleLabel(forward[4]!)).toBe("Dotted");

    const swatch = linkLegendSwatchGeometry(forward[4]!);
    expect(swatch.dashArray).toBe("2 5");
    expect(swatch.stroke).toBe("var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))");
    expect(swatch.arrowFill).toBe("var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))");
    expect(swatch.strokeWidth).toBe(3.5);
    expect(swatch.arrowPath).toBeTruthy();
    expect(swatch.arrowStroke).toBeUndefined();
    const undirected = linkLegendSwatchGeometry(forward[1]!);
    expect(undirected.arrowPath).toBeUndefined();
    expect(undirected.strokeWidth).toBe(5);
  });

  it("anchors in the requested corner outside functional zones, joins bounds/fit, and recomputes across fold/unfold", () => {
    const { document, presentation } = multiStyleFixture();
    const baseInput = {
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      collapsed: [] as never[],
    };

    const unfoldedResult = layoutScene(baseInput);
    expect(unfoldedResult.status).toBe("laid-out");
    if (unfoldedResult.status !== "laid-out") return;

    const withLegend = resolveScene(unfoldedResult, { ...baseInput, legend: "top-right" });
    const suppressed = resolveScene(unfoldedResult, { ...baseInput, legend: "none" });

    expect(suppressed.linkLegend).toBeUndefined();
    expect(withLegend.linkLegend).toBeDefined();
    const legend = withLegend.linkLegend!;
    expect(legend.anchor).toBe("top-right");
    expect(legend.entries.map((e) => e.key)).toEqual([
      "solid:arrow:default",
      "solid:none:emphasis",
      "dashed:arrow:default",
      "dotted:arrow:default",
    ]);

    // Anchored in the top-right corner strictly outside every functional zone, card, edge and label.
    const functionalRight = suppressed.bounds!.x + suppressed.bounds!.width;
    expect(legend.rect.x + legend.rect.width).toBeCloseTo(functionalRight, 1);
    expect(legend.rect.y + legend.rect.height).toBeLessThanOrEqual(suppressed.bounds!.y + 0.1);
    for (const node of withLegend.nodes) {
      expect(rectsIntersect(node.rect, legend.rect)).toBe(false);
    }
    for (const label of withLegend.labels) {
      expect(rectsIntersect(label.box, legend.rect)).toBe(false);
    }

    // Legend is part of scene.bounds and camera fit.
    expect(withLegend.bounds!.x + withLegend.bounds!.width).toBeGreaterThanOrEqual(legend.rect.x + legend.rect.width - 1 / 64);
    expect(withLegend.bounds!.height).toBeGreaterThan(suppressed.bounds!.height);
    const fitWithLegend = sceneFit({ bounds: withLegend.bounds!, viewWidth: 1440, windowHeight: 900 });
    const fitWithout = sceneFit({ bounds: suppressed.bounds!, viewWidth: 1440, windowHeight: 900 });
    expect(fitWithLegend.zoomFit).toBeLessThanOrEqual(fitWithout.zoomFit);

    // Fold the zone: 3 internal styled links hide, only 1 cross-boundary dashed link remains -> single style -> NO legend!
    const foldedInput = { ...baseInput, collapsed: [occurrenceRef("e.zone")] };
    const foldedResult = layoutScene(foldedInput);
    expect(foldedResult.status).toBe("laid-out");
    if (foldedResult.status !== "laid-out") return;
    const foldedScene = resolveScene(foldedResult, foldedInput);
    expect(foldedScene.edges).toHaveLength(1);
    expect(foldedScene.linkLegend).toBeUndefined();

    // Unfold again from retained view: all 4 styles and right-anchored legend return deterministically.
    const refoldedInput = { ...baseInput, view: foldedResult.view, collapsed: [] as never[], legend: "top-right" as const };
    const refoldedResult = layoutScene(refoldedInput);
    expect(refoldedResult.status).toBe("laid-out");
    if (refoldedResult.status !== "laid-out") return;
    const refoldedScene = resolveScene(refoldedResult, refoldedInput);
    expect(refoldedScene.linkLegend?.entries.map((e) => e.key)).toEqual(legend.entries.map((e) => e.key));
    expect(refoldedScene.linkLegend?.rect).toEqual(legend.rect);
  });

  it("renders the legend group in renderSceneSvg and supports custom labels and each corner anchor", () => {
    const { document, presentation } = multiStyleFixture();
    const customKey = linkStyleKey({ strokeStyle: "dashed", arrowhead: "arrow", emphasis: "default" });
    const { svg, scene } = renderSceneSvg({
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      collapsed: [],
      legend: "top-right",
      legendMode: "expanded",
      legendTitle: "Connectors",
      legendLabels: { [customKey]: "Planned link" },
    });

    expect(scene.linkLegend?.title).toBe("Connectors");
    expect(svg).toContain('data-scene-legend=""');
    expect(svg).toContain('data-legend-anchor="top-right"');
    expect(svg).toContain('data-legend-mode="expanded"');
    expect(svg).toContain(">Connectors</text>");
    expect(svg).toContain(">Planned link</text>");
    expect(svg).toContain('data-legend-style="dotted:arrow:default"');
    expect(svg).toContain('stroke-dasharray="2 5"');

    // Expanded mode paints the full panel in place of the folded icon.
    const expanded = renderSceneSvg({
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      collapsed: [],
      legend: "top-right",
      legendMode: "expanded",
    });
    expect(expanded.scene.linkLegend?.mode).toBe("expanded");
    expect(expanded.svg).toContain('data-legend-mode="expanded"');
    expect(expanded.svg).not.toContain("data-legend-icon");

    // Every requested corner places the legend outside the content on that side.
    for (const corner of ["bottom-left", "bottom-right", "top-left", "top-right"] as const) {
      const placed = renderSceneSvg({
        document,
        presentation,
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureLines,
        collapsed: [],
        legend: corner,
      });
      expect(placed.scene.linkLegend?.anchor).toBe(corner);
      expect(placed.svg).toContain(`data-legend-anchor="${corner}"`);
    }

    // Single-style scene omits the legend entirely in SVG output.
    const single = renderSceneSvg({
      document,
      presentation: { ...presentation, relations: {} },
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      collapsed: [],
    });
    expect(single.scene.linkLegend).toBeUndefined();
    expect(single.scene.legend).toBeUndefined();
    expect(single.svg).not.toContain("data-scene-legend");
  });

  it("keeps lifted cross-zone edges with distinct strokeStyle, arrowhead, or emphasis separate on fold while bundling identical styles (REQ-R7-05 / REQ-R7-12)", () => {
    const document = {
      documentId: "document:lifted-bundle-styles",
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities: {
        "entity:zone": { id: "entity:zone", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Core" } } },
        "entity:a": { id: "entity:a", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Alpha" } } },
        "entity:b": { id: "entity:b", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Beta" } } },
        "entity:c": { id: "entity:c", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Gamma" } } },
        "entity:d": { id: "entity:d", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Delta" } } },
        "entity:ext": { id: "entity:ext", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "External" } } },
      },
      relations: {
        "relation:contains.a": { id: "relation:contains.a", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:a" }], attributes: {} },
        "relation:contains.b": { id: "relation:contains.b", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:b" }], attributes: {} },
        "relation:contains.c": { id: "relation:contains.c", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:c" }], attributes: {} },
        "relation:contains.d": { id: "relation:contains.d", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:d" }], attributes: {} },
        // Two identical dashed links should bundle together on fold.
        "relation:r-dash-1": { id: "relation:r-dash-1", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:a" }, { role: "target", target: "entity:ext" }], attributes: { label: { kind: "text", value: "d1" } } },
        "relation:r-dash-2": { id: "relation:r-dash-2", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:b" }, { role: "target", target: "entity:ext" }], attributes: { label: { kind: "text", value: "d2" } } },
        // Different strokeStyle (dotted) must NOT merge with dashed.
        "relation:r-dot": { id: "relation:r-dot", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:c" }, { role: "target", target: "entity:ext" }], attributes: { label: { kind: "text", value: "dot" } } },
        // Different arrowhead + emphasis (solid, none, emphasis) must NOT merge with either.
        "relation:r-emph": { id: "relation:r-emph", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:d" }, { role: "target", target: "entity:ext" }], attributes: { label: { kind: "text", value: "emph" } } },
      },
      ports: {},
      resources: {},
      extensions: [],
    } as unknown as SemanticDocument;

    const presentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: {
        "occurrence:e.zone": { form: "container", text: { title: "Core", subtitle: "Zone" }, anatomy: "v2" },
        "occurrence:e.a": { form: "card", text: { title: "Alpha", body: "A" }, anatomy: "v2" },
        "occurrence:e.b": { form: "card", text: { title: "Beta", body: "B" }, anatomy: "v2" },
        "occurrence:e.c": { form: "card", text: { title: "Gamma", body: "C" }, anatomy: "v2" },
        "occurrence:e.d": { form: "card", text: { title: "Delta", body: "D" }, anatomy: "v2" },
        "occurrence:e.ext": { form: "card", text: { title: "External", body: "Peer" }, anatomy: "v2" },
      },
      relations: {
        "relation:r-dash-1": { strokeStyle: "dashed" },
        "relation:r-dash-2": { strokeStyle: "dashed" },
        "relation:r-dot": { strokeStyle: "dotted" },
        "relation:r-emph": { strokeStyle: "solid", arrowhead: "none", emphasis: "emphasis" },
      },
      legends: {},
      categoryTokens: [],
    } as unknown as ScenePresentation;

    const foldedInput = {
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right" as const,
      collapsed: [occurrenceRef("e.zone")],
    };
    const foldedResult = layoutScene(foldedInput);
    expect(foldedResult.status).toBe("laid-out");
    if (foldedResult.status !== "laid-out") return;

    // 2 identical dashed links bundle into 1; dotted and solid/none/emphasis stay separate => 3 edges total.
    const foldedScene = resolveScene(foldedResult, foldedInput);
    expect(foldedScene.edges).toHaveLength(3);
    expect(Object.keys(foldedResult.edgeBundles ?? {})).toHaveLength(1);
    const [bundle] = Object.values(foldedResult.edgeBundles ?? {});
    expect(bundle?.members).toHaveLength(2);
    expect(foldedScene.linkLegend).toBeDefined();
    expect(foldedScene.linkLegend!.entries.map((e) => [e.strokeStyle, e.arrowhead, e.emphasis])).toEqual([
      ["solid", "none", "emphasis"],
      ["dashed", expect.any(String), "default"],
      ["dotted", expect.any(String), "default"],
    ]);
  });

  it("scales measured legend box width, headerHeight, headerGap, and rowHeight identically for HTML hosts and renderSceneSvg across edgeLabelSize values (REQ-R7-12)", () => {
    const { document, presentation } = multiStyleFixture();
    const baseInput = {
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right" as const,
      collapsed: [] as never[],
    };
    const defaultLayout = layoutScene(baseInput);
    expect(defaultLayout.status).toBe("laid-out");
    if (defaultLayout.status !== "laid-out") return;
    const defaultScene = resolveScene(defaultLayout, baseInput);

    for (const fontSize of [12, 18, 27]) {
      const input = fontSize === 18 ? { ...baseInput, legendMode: "expanded" as const } : { ...baseInput, legendMode: "expanded" as const, metrics: { edgeLabelSize: fontSize } };
      const laid = layoutScene(input);
      expect(laid.status).toBe("laid-out");
      if (laid.status !== "laid-out") return;
      const scene = resolveScene(laid, input);
      const legend = scene.linkLegend!;
      expect(legend).toBeDefined();
      expect(legend.fontSize).toBe(fontSize);
      expect(legend.headerGap).toBeGreaterThan(0);
      expect(legend.rowHeight).toBeGreaterThanOrEqual(legend.swatchHeight);
      // Every entry sits at padding + headerHeight + headerGap + i*(rowHeight + rowGap), and the last row + bottom padding equals rect.height exactly.
      legend.entries.forEach((entry, index) => {
        expect(entry.rowY).toBe(legend.padding + legend.headerHeight + legend.headerGap + index * (legend.rowHeight + legend.rowGap));
      });
      const last = legend.entries.at(-1)!;
      expect(last.rowY + last.rowHeight + legend.padding).toBe(legend.rect.height);

      // HTML host inline geometry variables match buildSceneLinkLegend 1:1.
      const { svg } = renderSceneSvg(input);
      const expectedFirstSwatchY = legend.entries[0]!.rowY + (legend.entries[0]!.rowHeight - legend.swatchHeight) / 2;
      expect(svg).toContain(`transform="translate(${legend.padding} ${expectedFirstSwatchY})"`);
    }

    const largeInput = { ...baseInput, metrics: { edgeLabelSize: 27 } };
    const largeLayout = layoutScene(largeInput);
    expect(largeLayout.status).toBe("laid-out");
    if (largeLayout.status !== "laid-out") return;
    const largeScene = resolveScene(largeLayout, largeInput);
    expect(largeScene.linkLegend!.rect.width).toBeGreaterThan(defaultScene.linkLegend!.rect.width);
    expect(largeScene.linkLegend!.rect.height).toBeGreaterThan(defaultScene.linkLegend!.rect.height);
    expect(largeScene.linkLegend!.headerHeight).toBeGreaterThan(defaultScene.linkLegend!.headerHeight);
    expect(largeScene.linkLegend!.headerGap).toBeGreaterThan(defaultScene.linkLegend!.headerGap);
    expect(largeScene.linkLegend!.entries[0]!.rowHeight).toBeGreaterThan(defaultScene.linkLegend!.entries[0]!.rowHeight);
  });

  it("keeps legend width bounded when a supported CardLineMeasure omits optional lineWidths (REQ-R7-12)", () => {
    const { document, presentation } = multiStyleFixture();
    // Supported CardLineMeasure returning lines + tooWide without optional lineWidths.
    const measureWithoutLineWidths = (text: string, role: "kicker" | "title" | "body" | "footer", availableWidth: number) => {
      const base = defaultCardMeasure(text, role, availableWidth);
      return { lines: base.lines, tooWide: base.tooWide };
    };
    const rendered = renderSceneSvg(
      {
        document,
        presentation,
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureLines: cardLineMeasurer(measureWithoutLineWidths),
        collapsed: [],
        legend: "right",
      },
      { measure: measureWithoutLineWidths },
    );
    const legend = rendered.scene.linkLegend;
    expect(legend).toBeDefined();
    expect(legend!.rect.width).toBeGreaterThanOrEqual(LINK_LEGEND_MIN_WIDTH);
    expect(legend!.rect.width).toBeLessThan(1000);
    expect(legend!.rect.x + legend!.rect.width).toBeCloseTo(rendered.scene.bounds!.x + rendered.scene.bounds!.width, 6);
  });

  it("keeps authored keys and link styles in one optional corner even when several legends are authored", () => {
    const fixture = r7AuthoredLegendFixture(false);
    const original = fixture.presentation.entities["occurrence:e.legend"]!;
    const extra = entityRef("guide");
    const document = { ...fixture.document, entities: { ...fixture.document.entities,
      [extra]: { ...fixture.document.entities[entityRef("legend")]!, id: extra },
    } };
    const presentation = {
      ...fixture.presentation,
      entities: { ...fixture.presentation.entities, "occurrence:e.guide": { ...original, text: { title: "Another heading" } } },
    };
    const input = {
      document, presentation, measureLines, collapsed: [],
      registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
    };
    const off = renderSceneSvg(input);
    expect(off.scene.legend).toBeUndefined();
    expect(off.scene.nodes.some(node => node.presentation?.form === "legend" || node.kind === "legend-key")).toBe(false);
    expect(off.svg).not.toContain("data-scene-legend");
    for (const collapsed of [[], [occurrenceRef("e.legend")], [occurrenceRef("e.zone-core")]]) {
      const on = renderSceneSvg({ ...input, collapsed, legend: "bottom-left", legendMode: "expanded" });
      expect(on.scene.nodes.map(node => node.occurrence)).not.toContain(occurrenceRef("e.legend"));
      expect(on.scene.legend?.swatches?.map(row => row.label)).toContain("Core Services");
      expect(on.scene.legend?.anchor).toBe("bottom-left");
      expect(on.svg.match(/data-scene-legend=/g)).toHaveLength(1);
      expect(on.svg).toContain("data-legend-key=");
      if (collapsed.length === 0) expect(on.scene.legend?.entries.length).toBeGreaterThanOrEqual(2);
      for (const node of on.scene.nodes) {
        expect(on.scene.legend!.rect.y).toBeGreaterThan(node.rect.y + node.rect.height);
      }
    }
  });

  it("DE3-L1a (PR #327 P2 #1): keeps enlarged overview labels clear of linkLegend and re-anchors non-free-cell legends under fitToWindow", () => {
    const { document, presentation } = multiStyleFixture();
    // Make the rightmost cross-zone relation carry a very long label so overview zoom enlargement would reach right-strip legend.
    const wideLabelDoc = {
      ...document,
      relations: {
        ...document.relations,
        "relation:r-proposed": {
          ...document.relations["relation:r-proposed"]!,
          attributes: { label: { kind: "text", value: "extremely long cross boundary edge label near right strip" } },
        },
      },
    } as unknown as SemanticDocument;

    const uncomposedInput = {
      document: wideLabelDoc,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right" as const,
      collapsed: [] as ReturnType<typeof occurrenceRef>[],
    };
    const uncomposedLayout = layoutScene(uncomposedInput);
    expect(uncomposedLayout.status).toBe("laid-out");
    if (uncomposedLayout.status !== "laid-out") return;
    const uncomposedOverview = resolveScene(uncomposedLayout, uncomposedInput, {
      viewWidth: 420,
      windowHeight: 280,
      fitToWindow: true,
    });
    expect(uncomposedOverview.overviewEdgeLabelSize).toBeDefined();
    expect(uncomposedOverview.linkLegend).toBeDefined();
    for (const label of uncomposedOverview.labels) {
      expect(rectsIntersect(label.box, uncomposedOverview.linkLegend!.rect)).toBe(false);
    }

    // Composed scene with a corner legend under fitToWindow overview zoom.
    for (const corner of ["top-right", "bottom-right"] as const) {
      const hints = lowerLayoutHintsV2({
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["s1", "s2"],
            transverse_bands: [
              { id: "b1", items: [entityRef("zone")] },
              { id: "b2", items: [entityRef("ext")] },
            ],
            cells: {
              [entityRef("zone")]: { column: "s1" },
              [entityRef("ext")]: { column: "s2" },
            },
          },
        },
      });
      const composedInput = { ...uncomposedInput, hints, legend: corner };
      const laid = layoutScene(composedInput);
      expect(laid.status).toBe("laid-out");
      if (laid.status !== "laid-out") continue;
      const overview = resolveScene(laid, composedInput, {
        viewWidth: 420,
        windowHeight: 280,
        fitToWindow: true,
      });
      expect(overview.overviewEdgeLabelSize).toBeDefined();
      expect(overview.linkLegend).toBeDefined();
      expect(overview.linkLegend?.anchor).toBe(corner);
      for (const label of overview.labels) {
        expect(rectsIntersect(label.box, overview.linkLegend!.rect), `${corner}:${label.occurrence}`).toBe(false);
      }
      expect(overview.linkLegend).toBeDefined();
      expect(overview.linkLegend!.rect.width).toBeGreaterThan(0);
    }
  });

  it("DE3-L1b: enforces compact anatomy (<= 154 px for 3 rows, rx=8) and localized labels", () => {
    expect(LINK_LEGEND_MIN_WIDTH).toBe(160);
    expect(LINK_LEGEND_PADDING).toBe(12);
    expect(LINK_LEGEND_HEADER_HEIGHT).toBe(24);
    expect(LINK_LEGEND_HEADER_GAP).toBe(6);
    expect(LINK_LEGEND_ROW_HEIGHT).toBe(24);
    expect(LINK_LEGEND_ROW_GAP).toBe(6);
    expect(LINK_LEGEND_CORNER_RADIUS).toBe(8);

    const { document, presentation } = multiStyleFixture();
    const threeStylePres = {
      ...presentation,
      relations: {
        "relation:r-default": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:r-proposed": { strokeStyle: "dashed", arrowhead: "arrow" },
        "relation:r-dotted": { strokeStyle: "dotted", arrowhead: "arrow" },
        "relation:r-emphasis": { strokeStyle: "solid", arrowhead: "arrow" },
      },
    } as ScenePresentation;
    const rendered = renderSceneSvg({
      document,
      presentation: threeStylePres,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right",
      legendMode: "expanded",
      collapsed: [],
    });
    const legend = rendered.scene.linkLegend!;
    expect(legend.entries).toHaveLength(3);
    expect(legend.rect.height).toBeLessThanOrEqual(154);
    expect(rendered.svg).toContain('data-scene-legend=""');
    expect(rendered.svg).toContain('rx="8"');

    // French localization preserves canonical meanings.
    expect(defaultLegendTitle("fr")).toBe("Légende");
    expect(defaultLinkStyleLabel({ strokeStyle: "solid", arrowhead: "arrow", emphasis: "default" }, "fr")).toBe("Lien");
    expect(defaultLinkStyleLabel({ strokeStyle: "dashed", arrowhead: "arrow", emphasis: "default" }, "fr")).toBe("Proposé (pointillés)");
    expect(defaultLinkStyleLabel({ strokeStyle: "dotted", arrowhead: "arrow", emphasis: "default" }, "fr")).toBe("Pointillés");
    expect(defaultLinkStyleLabel({ strokeStyle: "solid", arrowhead: "none", emphasis: "emphasis" }, "fr")).toBe("Principal · Non orienté");
    expect(defaultLegendMarkLabel("proposed", "fr")).toBe("Proposé");
    expect(defaultLegendMarkLabel("folded-zone", "fr")).toBe("Zone repliée [+]");

    const frRendered = renderSceneSvg({
      document,
      presentation: threeStylePres,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right",
      legendTitle: "Légende",
      collapsed: [],
    });
    expect(frRendered.scene.linkLegend!.title).toBe("Légende");
    expect(frRendered.scene.linkLegend!.entries.map((e) => e.label)).toEqual([
      "Lien",
      "Proposé (pointillés)",
      "Pointillés",
    ]);
  });

  it("DE3-L1b: emits conditional proposed/[+] marks only when >= 2 link styles exist, never on 1-style scenes", () => {
    const { document, presentation } = multiStyleFixture();
    const docWithSecondOutsideLink = {
      ...document,
      entities: {
        ...document.entities,
        "entity:ext2": { id: "entity:ext2", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "External 2" } } },
      },
      relations: {
        ...document.relations,
        "relation:r-ext-dotted": {
          id: "relation:r-ext-dotted",
          profile: "generic@2",
          type: "link",
          endpoints: [{ role: "source", target: "entity:ext" }, { role: "target", target: "entity:ext2" }],
          attributes: { label: { kind: "text", value: "sync" } },
        },
      },
    } as unknown as SemanticDocument;
    const proposedAndFoldedPres = {
      ...presentation,
      entities: {
        ...presentation.entities,
        "occurrence:e.zone": { ...presentation.entities["occurrence:e.zone"], collapsed: false },
        "occurrence:e.ext": { ...presentation.entities["occurrence:e.ext"], status: "proposed" },
        "occurrence:e.ext2": { form: "card", text: { title: "External 2", body: "Peer 2" }, anatomy: "v2" },
      },
      relations: {
        ...presentation.relations,
        "relation:r-ext-dotted": { strokeStyle: "dotted", arrowhead: "arrow" },
      },
    } as unknown as ScenePresentation;

    // Multiple link styles + collapsed zone + proposed entity => includes both marks cleanly inside linkLegend height.
    const multi = renderSceneSvg({
      document: docWithSecondOutsideLink,
      presentation: proposedAndFoldedPres,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right",
      legendMode: "expanded",
      collapsed: [occurrenceRef("e.zone")],
    });
    expect(multi.scene.linkLegend).toBeDefined();
    expect(multi.scene.linkLegend!.entityMarks?.map((m) => m.kind)).toEqual(["proposed", "folded-zone"]);
    expect(multi.svg).toContain('data-legend-mark="proposed"');
    expect(multi.svg).toContain('data-legend-mark="folded-zone"');

    // Pure collector check when 1 style vs >=2 styles: marks must never trigger a legend alone.
    const marks = collectLegendEntityMarks(multi.scene.nodes, proposedAndFoldedPres, "en");
    expect(marks.map((m) => m.kind)).toEqual(["proposed", "folded-zone"]);
    const oneStylePres = {
      ...proposedAndFoldedPres,
      relations: {
        "relation:r-solid": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:r-proposed": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:r-dotted": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:r-ext-dotted": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:r-emphasis": { strokeStyle: "solid", arrowhead: "arrow" },
        "relation:r-default": { strokeStyle: "solid", arrowhead: "arrow" },
      },
    } as unknown as ScenePresentation;
    const single = renderSceneSvg({
      document: docWithSecondOutsideLink,
      presentation: oneStylePres,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "top-right",
      collapsed: [occurrenceRef("e.zone")],
    });
    expect(single.scene.linkLegend).toBeUndefined();
    expect(single.svg).not.toContain("data-scene-legend");
  });

  it("DE3-L1b: deprecated 'auto' anchor joins the corner slot instead of parking inside the drawing", () => {
    const { document, presentation } = multiStyleFixture();
    const laid = layoutScene({
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      legend: "auto",
      collapsed: [],
    });
    expect(laid.status).toBe("laid-out");
    if (laid.status !== "laid-out") return;
    const resolved = resolveScene(laid, { document, presentation, measureLines, legend: "auto" });
    expect(resolved.linkLegend).toBeDefined();
    expect(resolved.linkLegend!.anchor).toBe("top-right");
    // Never between two significant components: the slot sits outside the content on the right.
    const contentRight = resolved.nodes.reduce((max, node) => Math.max(max, node.rect.x + node.rect.width), 0);
    expect(resolved.linkLegend!.rect.x + resolved.linkLegend!.rect.width).toBeGreaterThanOrEqual(contentRight);
    for (const node of resolved.nodes) {
      expect(rectsIntersect(node.rect, resolved.linkLegend!.rect)).toBe(false);
    }
  });

  it("PR #356 P1 #1: keeps the omitted legend off and the corner legend clear of overview labels under fitToWindow", () => {
    const { document, presentation } = multiStyleFixture();
    const input = {
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      collapsed: [] as ReturnType<typeof occurrenceRef>[],
    };
    const laid = layoutScene(input);
    expect(laid.status).toBe("laid-out");
    if (laid.status !== "laid-out") return;

    // Omitted option: no legend at all, so nothing can sit between two components.
    const off = resolveScene(laid, input);
    expect(off.linkLegend).toBeUndefined();
    expect(off.legend).toBeUndefined();

    // Opted in: the corner legend stays outside the content and clear of enlarged overview labels.
    const optedIn = { ...input, legend: "top-right" as const };
    const optedLaid = layoutScene(optedIn);
    expect(optedLaid.status).toBe("laid-out");
    if (optedLaid.status !== "laid-out") return;
    const overview = resolveScene(optedLaid, optedIn, { viewWidth: 390, windowHeight: 300, fitToWindow: true });
    expect(overview.overviewEdgeLabelSize).toBeDefined();
    expect(overview.linkLegend?.anchor).toBe("top-right");
    for (const label of overview.labels) {
      expect(rectsIntersect(label.box, overview.linkLegend!.rect), String(label.occurrence)).toBe(false);
    }
    for (const node of overview.nodes) {
      expect(rectsIntersect(node.rect, overview.linkLegend!.rect), String(node.occurrence)).toBe(false);
    }
  });

  it("keeps category-less keys neutral and measures custom legend labels", () => {
    expect(resolveLegendKeySwatch("accent.secondary").fill).toContain("--st-semantic-data-category2");
    expect(resolveLegendKeySwatch("st-feedback-warning").fill).toContain("--st-semantic-feedback-warning");
    expect(resolveLegendKeySwatch("st-feedback-positive").fill).toContain("--st-semantic-feedback-success");
    expect(resolveLegendKeySwatch("st-feedback-negative").fill).toContain("--st-semantic-feedback-error");

    const r7 = r7AuthoredLegendFixture(false);
    const document = {
      ...r7.document,
      entities: {
        ...r7.document.entities,
        "entity:key-core": {
          ...r7.document.entities[entityRef("key-core")]!,
          attributes: { name: { kind: "text", value: "Neutral Key" } },
        },
      },
    } as unknown as SemanticDocument;
    const input = { document, presentation: r7.presentation, registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings, measureLines, collapsed: [], legend: "top-right" as const, legendMode: "expanded" as const };
    const laid = layoutScene({ ...input, document: r7.document });
    expect(laid.status).toBe("laid-out");
    if (laid.status !== "laid-out") return;
    const base = resolveScene(laid, input).legend!;
    const long = resolveScene(laid, { ...input, legendLabels: {
      "solid:arrow:default": "A long label for the main synchronous service connector",
    } }).legend!;
    expect(base.swatches?.find(row => row.key === "entity:key-core")?.fill).toBe(resolveLegendKeySwatch(undefined).fill);
    expect(long.rect.width).toBeGreaterThan(base.rect.width);
  });

  it("entity status: a proposed card is dashed with the « Proposé » mark, an existing one stays solid", () => {
    const { document, presentation } = multiStyleFixture();
    const presWithStatus = {
      ...presentation,
      entities: {
        ...presentation.entities,
        "occurrence:e.ext": { form: "card", text: { title: "External", body: "Peer" }, status: "proposed" },
        "occurrence:e.b": { form: "card", text: { title: "Beta", body: "Service B" }, status: "existing" },
      },
    } as unknown as ScenePresentation;
    const rendered = renderSceneSvg({
      document,
      presentation: presWithStatus,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines,
      collapsed: [],
    });
    expect(rendered.svg).toContain('data-legend-mark="proposed"');
    const cardSvg = (entity: string): string => {
      const start = rendered.svg.indexOf(`data-entity="${entity}"`);
      expect(start, entity).toBeGreaterThan(-1);
      return rendered.svg.slice(start, rendered.svg.indexOf("</svg>", start));
    };
    // The proposed card carries the dash and the flag; the existing card neither.
    expect(cardSvg("entity:ext")).toContain('data-proposed="true"');
    expect(cardSvg("entity:ext")).toContain('stroke-dasharray="var(--st-component-diagramCard-proposedDashArray, 4 5)"');
    expect(cardSvg("entity:b")).not.toContain("data-proposed");
    expect(cardSvg("entity:b")).not.toContain("stroke-dasharray");
    expect(collectLegendEntityMarks(rendered.scene.nodes, presWithStatus, "fr").map((mark) => mark.label))
      .toEqual(["Proposé"]);
  });
});
