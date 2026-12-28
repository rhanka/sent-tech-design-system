// @vitest-environment node
/**
 * DC-2a lot L4 — the scene host renders on a server: no `window`, no
 * `document`, no observer at module or init time. This file runs in the
 * `node` environment, where any of those names is a ReferenceError.
 */
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { convertR7Scene } from "@sentropic/diagram-canvas/r7-scene";
import { shippedSceneRegistry, shippedSceneBindings } from "@sentropic/diagram-canvas/diagramSceneModel";
import { DEFAULT_MAX_DISPLAY_SCALE, FIT_ASPECT } from "@sentropic/diagram-canvas";
// Host inputs, read from the built sibling workspace (see the jsdom test).
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  m3ProfileRegistry,
  shippedExecutorBindings,
} from "../../../diagram-core/dist/index.js";
import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

describe("DiagramSceneFigure on the server", () => {
  it("paints the authored geometry on a narrow viewport", () => {
    const props = {
      ...convertR7Scene({ schema: "r7-scene/1", id: "demo", zones: [], links: [],
        cards: [{ id: "a", x: 127, y: 85, w: 508, h: 222, title: "Store" }] }),
      registry: shippedSceneRegistry, bindings: shippedSceneBindings, targetWidth: 390, title: "Scene",
    };
    const { body } = render(DiagramSceneFigure, { props });
    expect(body).toContain("left:127px;top:85px;width:508px;height:222px");
    expect(body).toMatch(/class="st-diagramCard[^>]+height:222px[^>]+width:508px/);
  });
  it("renders the scene at its fit in a nominal 16:9 box without touching the DOM globals", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
    const props = {
      document: {
        documentId: "document:ssr",
        schemaVersion: CURRENT_SCHEMA_VERSION,
        revision: 1,
        profileRefs: ["generic@2"],
        typeDefinitions: {},
        entities: {
          "entity:solo": {
            id: "entity:solo",
            profile: "generic@2",
            type: "node",
            attributes: { name: { kind: "text", value: "solo" } },
          },
        },
        relations: {},
        ports: {},
        resources: {},
        extensions: [],
      },
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
        entities: { "occurrence:e.solo": { form: "card", text: { title: "Card solo", body: "Does one thing" } } },
        legends: {},
        categoryTokens: [],
      },
      title: "Scene",
    } as unknown as DiagramSceneFigureProps;
    const { body } = render(DiagramSceneFigure, { props });
    expect(body).toContain("Card solo");
    expect(body).toContain('data-scene-occurrence="occurrence:e.solo"');
    // One card fits: readout 100 % at the maximum display scale.
    expect(body).toContain(`data-zoom="${DEFAULT_MAX_DISPLAY_SCALE}"`);
    expect(body).toContain('data-zoom-readout="100"');
    expect(body).toContain(`aspect-ratio:${FIT_ASPECT}`);
    expect(body).toContain('aria-label="Zoom in"');
    expect(body).toContain('aria-label="Zoom out"');
    const localized = render(DiagramSceneFigure, { props: { ...props, hostLocale: "fr_CA" } as DiagramSceneFigureProps }).body;
    expect(localized).toContain('aria-label="Zoom avant"');
    expect(localized).toMatch(/<figure[^>]+lang="fr"/);
  });
  it("renders no Edit control on the server even with an enabled editing capability", () => {
    // hydrated starts false and $effect does not run on the server, so the
    // Edit control is gated off during SSR: the server output stays
    // byte-identical to a figure without the capability.
    const props = {
      document: {
        documentId: "document:ssr-editing",
        schemaVersion: CURRENT_SCHEMA_VERSION,
        revision: 1,
        profileRefs: ["generic@2"],
        typeDefinitions: {},
        entities: {
          "entity:solo": {
            id: "entity:solo",
            profile: "generic@2",
            type: "node",
            attributes: { name: { kind: "text", value: "solo" } },
          },
        },
        relations: {},
        ports: {},
        resources: {},
        extensions: [],
      },
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
        entities: { "occurrence:e.solo": { form: "card", text: { title: "Card solo", body: "Does one thing" } } },
        legends: {},
        categoryTokens: [],
      },
      title: "Scene",
      editing: {
        enabled: true,
        profile: "generic@2",
        binding: { project: "p1" },
        load: () => Promise.reject(new Error("never called on the server")),
      },
    } as unknown as DiagramSceneFigureProps;
    const { body } = render(DiagramSceneFigure, { props });
    expect(body).not.toContain("st-diagramSceneFigure-edit");
    expect(body).not.toContain("st-diagramSceneFigure-done");
    expect(body).not.toContain("st-diagramSceneFigure-editorSlot");
    // The reader output is intact.
    expect(body).toContain("Card solo");
  });
});

describe("DC-2c A14 static flow output", () => {
  it("renders arrows and numbered badge text on the server", async () => {
    const { flowFixture } = await import("../../../diagram-canvas/test-support/flowFixture.js");
    const fixture = flowFixture(1);
    const { body } = render(DiagramSceneFigure, { props: { document: fixture.document, registry: fixture.options.registry, bindings: fixture.options.bindings, presentation: fixture.presentation, measureLines: fixture.options.measureLines } });
    expect(body).toContain('data-flow-arrow="occurrence:r.z"');
    expect(body).toMatch(/data-flow-badge="occurrence:r.z"[^>]*>1<\/button>/);
    expect(body).not.toContain("data-flow-pulse");
  });
  it("retains the normalized no-flow DOM contract including complete accessible text", async () => {
    const { readFileSync, writeFileSync } = await import("node:fs");
    const { flowFixture } = await import("../../../diagram-canvas/test-support/flowFixture.js");
    const f = flowFixture(0);
    const { body } = render(DiagramSceneFigure, { props: { document: f.document, registry: f.options.registry, bindings: f.options.bindings, presentation: f.presentation, measureLines: f.options.measureLines } });
    // Conditional ERD markup can add inter-element whitespace without changing the DOM.
    const normalize = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/\bsvelte-[a-z0-9]+/g, "").replace(/\s+/g, " ").replace(/>\s+</g, "><").trim();
    const baseline = new URL("./flow-fixtures/before.html", import.meta.url);
    if (process.env.UPDATE_DIAGRAM_SSR === '1') writeFileSync(baseline, body);
    expect(normalize(body)).toBe(normalize(readFileSync(baseline, "utf8")));
  });
});
