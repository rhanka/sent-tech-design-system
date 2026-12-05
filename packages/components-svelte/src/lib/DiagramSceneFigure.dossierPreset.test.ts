import { render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MAX_DISPLAY_SCALE,
  DEFAULT_MIN_READABLE_SCALE,
  type LayoutResult,
  type LineMeasurer,
} from "@sentropic/diagram-canvas";
// The profile registry and executor bindings are host inputs of the figure.
// The design-system layering guard keeps `@sentropic/diagram-core` out of this
// package's manifest and bare imports, so the test — acting as the host —
// reads them from the built sibling workspace.
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  relationRef,
  shippedExecutorBindings,
  validateLayoutHintsV2,
  type DsLayoutHintsV2,
  type EntityRef,
  type LayoutHintsContext,
} from "../../../diagram-core/dist/index.js";
import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";
import { cardLineMeasurer } from "./diagramCardModel.js";
import {
  dossierDiagramPreset,
  dossierLayoutComposition,
} from "./diagramDossierPreset.js";
// The package checker compiles the actual consumer-facing barrel types.
import { dossierDiagramPreset as barrelPreset, dossierLayoutComposition as barrelComposition } from "./index.js";
import type { SceneDocument, ScenePresentation } from "@sentropic/diagram-canvas/diagramSceneModel";

/* ── host stubs: viewW, windowH, tokens, matchMedia ──────────────── */

let viewW = 1280;
let tokens: Record<string, string> = {};
const TOKENS: Record<string, string> = {
  "--st-component-diagramScene-maxDisplayScale": String(DEFAULT_MAX_DISPLAY_SCALE),
  "--st-component-diagramScene-minReadableScale": String(DEFAULT_MIN_READABLE_SCALE),
  "--st-component-diagramScene-transitionDuration": "240ms",
  "--st-foundation-motion-easing": "cubic-bezier(0.25, 0.25, 0.75, 0.75)",
};

beforeEach(() => {
  viewW = 1280;
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 720 });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => viewW });
  tokens = { ...TOKENS };
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = computed(element, pseudo);
    return new Proxy(style, {
      get(target, key) {
        if (key === "getPropertyValue") {
          return (name: string): string => tokens[name] ?? target.getPropertyValue(name);
        }
        const value = Reflect.get(target, key) as unknown;
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

afterEach(() => {
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  vi.restoreAllMocks();
});

/* ── the governance scene: two stretched bodies across three stage columns ── */

const occurrence = (id: string) => occurrenceRef(`e.${id}`);

interface GovernanceCard {
  readonly id: string;
  readonly container?: boolean;
  readonly parent?: string;
  readonly title: string;
  readonly kicker: string;
}

function governanceScene(cards: readonly GovernanceCard[], links: readonly { readonly from: string; readonly to: string; readonly label: string; readonly style?: "solid" | "dashed" }[]) {
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  const forms: Record<string, unknown> = {};
  const relationForms: Record<string, unknown> = {};
  const parentOf = new Map<EntityRef, EntityRef | undefined>();
  const containers = new Set<EntityRef>();
  for (const card of cards) {
    const ref = entityRef(card.id);
    entities[ref] = {
      id: ref,
      profile: "generic@2",
      type: card.container === true ? "container" : "node",
      attributes: { name: { kind: "text", value: card.title } },
    };
    forms[occurrence(card.id)] = {
      form: card.container === true ? "container" : "card",
      anatomy: "v2",
      text: { kicker: card.kicker, title: card.title, body: "Does one governance thing" },
    };
    if (card.container === true) containers.add(ref);
    parentOf.set(ref, card.parent === undefined ? undefined : entityRef(card.parent));
    if (card.parent !== undefined) {
      const relId = relationRef(`contains.${card.parent}.${card.id}`);
      relations[relId] = {
        id: relId,
        profile: "generic@2",
        type: "contains",
        endpoints: [
          { role: "parent", target: entityRef(card.parent) },
          { role: "child", target: ref },
        ],
        attributes: {},
      };
    }
  }
  for (const link of links) {
    const relId = relationRef(`link.${link.from}.${link.to}`);
    relations[relId] = {
      id: relId,
      profile: "generic@2",
      type: "link",
      endpoints: [
        { role: "source", target: entityRef(link.from) },
        { role: "target", target: entityRef(link.to) },
      ],
      attributes: { label: { kind: "text", value: link.label } },
    };
    // Two distinct connector styles, so the automatic link-style legend shows.
    relationForms[relId] = { strokeStyle: link.style ?? "solid", arrowhead: link.style === "dashed" ? "diamond-filled" : "arrow" };
  }
  const hintsV2 = {
    vocabulary: "ds-layout-hints@2",
    mode: "stage-columns",
    ...dossierLayoutComposition,
    rootOrder: [entityRef("council"), entityRef("squad"), entityRef("board-report"), entityRef("escalation"), entityRef("audit")],
    grids: {
      root: {
        stage_columns: ["direct", "deliver", "measure"],
        transverse_bands: [
          { id: "bodies", items: [entityRef("council"), entityRef("squad")] },
          { id: "controls", items: [entityRef("board-report"), entityRef("escalation"), entityRef("audit")] },
        ],
        cells: {
          [entityRef("council")]: { column: "direct", justify: "stretch", align: "stretch" },
          [entityRef("squad")]: { column: "deliver", justify: "stretch", align: "stretch" },
          [entityRef("board-report")]: { column: "direct" },
          [entityRef("escalation")]: { column: "deliver" },
          [entityRef("audit")]: { column: "measure" },
        },
      },
    },
  } as unknown as DsLayoutHintsV2;
  const context: LayoutHintsContext = {
    profiles: ["generic@2"],
    diagramPresentation: true,
    containers,
    parentOf,
  };
  const document: SceneDocument = {
    documentId: documentRef("dossier-governance"),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    profileRefs: ["generic@2"],
    typeDefinitions: {},
    entities,
    relations,
    ports: {},
    resources: {},
    extensions: [],
  } as unknown as SceneDocument;
  const presentation: ScenePresentation = {
    contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    entities: forms,
    relations: relationForms,
    legends: {},
    categoryTokens: [],
  } as unknown as ScenePresentation;
  return { document, presentation, hintsV2, context };
}

const GOVERNANCE = governanceScene(
  [
    { id: "council", container: true, title: "Steering council", kicker: "BODY" },
    { id: "charter", parent: "council", title: "Decision charter", kicker: "ARTEFACT" },
    { id: "mandate", parent: "council", title: "Sponsor mandate", kicker: "ARTEFACT" },
    { id: "squad", container: true, title: "Delivery squad", kicker: "BODY" },
    { id: "build", parent: "squad", title: "Build increments", kicker: "FLOW" },
    { id: "board-report", title: "Board report", kicker: "CONTROL" },
    { id: "escalation", title: "Escalation path", kicker: "CONTROL" },
    { id: "audit", title: "Independent audit", kicker: "CONTROL" },
  ],
  [
    { from: "council", to: "squad", label: "delegates" },
    { from: "audit", to: "board-report", label: "informs", style: "dashed" },
  ],
);

const cardLines = cardLineMeasurer();
const measureLines: LineMeasurer = (request) =>
  request.role === "edge-label"
    ? { lines: [request.text], width: request.text.length * 9, height: 20, overflow: false }
    : cardLines(request);

/* ── the preset ──────────────────────────────────────────────────── */

describe("dossierDiagramPreset", () => {
  it("bundles the recommended dossier values, frozen", () => {
    expect(dossierDiagramPreset).toEqual({ fitToWindow: true, legend: "right", depthParityStart: 0 });
    expect(Object.isFrozen(dossierDiagramPreset)).toBe(true);
    expect(dossierLayoutComposition).toEqual({ aspect: "free", fanIn: "separate", fanOut: "separate" });
    expect(Object.isFrozen(dossierLayoutComposition)).toBe(true);
    // TODO(aspect-reserve-gutters): assert aspect "16:9" here once the 16:9
    // reserve moves to the outer gutters (fix/aspect-reserve-gutters).
    expect(dossierLayoutComposition.aspect).toBe("free");
  });

  it("is re-exported from the package barrel", () => {
    expect(barrelPreset).toBe(dossierDiagramPreset);
    expect(barrelComposition).toBe(dossierLayoutComposition);
  });

  it("keeps the merged declaration valid `ds-layout-hints@2`", () => {
    expect(validateLayoutHintsV2(GOVERNANCE.hintsV2, GOVERNANCE.context)).toEqual([]);
  });

  it("renders the governance scene with the preset and no layout refusal", async () => {
    expect(validateLayoutHintsV2(GOVERNANCE.hintsV2, GOVERNANCE.context)).toEqual([]);
    const lowered = lowerLayoutHintsV2(GOVERNANCE.hintsV2);
    expect(lowered.composition?.aspect).toBe("free");
    expect(lowered.composition?.legend).toBe("host");

    const layouts: LayoutResult[] = [];
    const props: DiagramSceneFigureProps = {
      ...dossierDiagramPreset,
      document: GOVERNANCE.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: GOVERNANCE.presentation,
      hints: lowered,
      measureLines,
      title: "Governance",
      onLayout: (result) => layouts.push(result),
    };
    const result = render(DiagramSceneFigure, { props });
    await tick();

    const figure = result.container.querySelector("figure") as HTMLElement;
    expect(figure).not.toBeNull();
    // The preset's fitToWindow framing is on the figure.
    expect(figure.classList.contains("st-diagramSceneFigure--fitToWindow")).toBe(true);
    expect(figure.dataset["fitToWindow"]).toBe("true");

    // No layout refusal: every pass the engine ran laid the scene out.
    expect(layouts.length).toBeGreaterThan(0);
    for (const layout of layouts) {
      expect(layout.status).toBe("laid-out");
    }
    const drawn = [...result.container.querySelectorAll<HTMLElement>("[data-scene-occurrence]")].map(
      (node) => node.dataset["sceneOccurrence"] ?? "",
    );
    for (const id of ["council", "squad", "board-report", "escalation", "audit", "charter", "build"]) {
      expect(drawn).toContain(occurrence(id));
    }
    // The preset's legend anchor adds the automatic link-style legend.
    const legend = result.container.querySelector<HTMLElement>("aside[data-scene-legend]");
    expect(legend).not.toBeNull();
    expect(legend?.dataset["legendAnchor"]).toBe("right");
  });
});
