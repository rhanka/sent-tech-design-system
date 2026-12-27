import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { render, cleanup } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDocument,
  createProcessFlowExtension,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  PROCESS_PROFILE_ID,
  quantity,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "../../diagram-core/dist/index.js";
import { renderProcessTable } from "../../diagram-canvas/dist/index.js";
import { renderSceneSvg } from "../../diagram-canvas/dist/presentation/renderSceneSvg.js";
import { cardLineMeasurer } from "./diagramCardModel.js";
import VueFigure from "./DiagramSceneFigure.vue";
import SvelteFigure from "../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.types.js";
import { withControlIconTokens } from "./test-support/control-icon-contract.js";

afterEach(cleanup);

function dom(node: Element): unknown {
  const attributes = [...node.attributes]
    .map((a) => {
      if (a.name === "class") {
        return [a.name, a.value.split(/\s+/).filter((c) => !c.startsWith("svelte-")).sort().join(" ")];
      }
      if (a.name === "style") {
        const s = (node as HTMLElement).style;
        return [a.name, Array.from({ length: s.length }, (_, i) => s.item(i)).sort().map((k) => [k, s.getPropertyValue(k).trim()])];
      }
      return [a.name, a.value.replace(/diagram-arrow-[^\s)]+/g, "diagram-arrow-instance")];
    })
    .filter(([name, value]) => !String(name).startsWith("data-v-") && !(name === "class" && !value))
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return {
    tag: node.tagName,
    attributes,
    children: [...node.childNodes].flatMap((n) =>
      n.nodeType === 1
        ? [dom(n as Element)]
        : n.nodeType === 3 && n.textContent?.trim()
          ? [n.textContent.replace(/\s+/g, " ").trim()]
          : [],
    ),
  };
}

function processFixture(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("process-parity"), profileRefs: [PROCESS_PROFILE_ID] });
  return {
    ...base,
    entities: {
      "entity:l1": { id: entityRef("l1"), profile: PROCESS_PROFILE_ID, type: "lane", attributes: { name: text("Intake Desk"), order: quantity(0, "index") } },
      "entity:l2": { id: entityRef("l2"), profile: PROCESS_PROFILE_ID, type: "lane", attributes: { name: text("Review Desk"), order: quantity(1, "index") } },
      "entity:s1": { id: entityRef("s1"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Submit"), kind: enumeration("start") } },
      "entity:s2": { id: entityRef("s2"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Decision"), kind: enumeration("decision") } },
      "entity:s3": { id: entityRef("s3"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Done"), kind: enumeration("end") } },
    },
    relations: {
      "relation:l1.s1": { id: relationRef("l1.s1"), profile: PROCESS_PROFILE_ID, type: "inLane", endpoints: [{ role: "lane", target: entityRef("l1") }, { role: "step", target: entityRef("s1") }], attributes: {} },
      "relation:l2.s2": { id: relationRef("l2.s2"), profile: PROCESS_PROFILE_ID, type: "inLane", endpoints: [{ role: "lane", target: entityRef("l2") }, { role: "step", target: entityRef("s2") }], attributes: {} },
      "relation:l2.s3": { id: relationRef("l2.s3"), profile: PROCESS_PROFILE_ID, type: "inLane", endpoints: [{ role: "lane", target: entityRef("l2") }, { role: "step", target: entityRef("s3") }], attributes: {} },
      "relation:s1.s2": { id: relationRef("s1.s2"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s1") }, { role: "target", target: entityRef("s2") }], attributes: { label: text("Route") } },
      "relation:s2.s1": { id: relationRef("s2.s1"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s2") }, { role: "target", target: entityRef("s1") }], attributes: { label: text("Retry"), kind: enumeration("retry") } },
      "relation:s2.s3": { id: relationRef("s2.s3"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s2") }, { role: "target", target: entityRef("s3") }], attributes: { label: text("Approve"), emphasis: enumeration("emphasis") } },
    },
    extensions: [createProcessFlowExtension({ direction: "LR" })],
  };
}

describe("process@1 Svelte / Vue / static SVG parity (L1e)", () => {
  it.each([
    { lang: "fr", summary: "Étapes et transitions du processus", roles: "Rôles" },
    { lang: "fr-CA", summary: "Cheminement <local>", roles: "Rôles", labels: { processTableSummary: "Cheminement <local>" } },
  ])("renders the process table summary and roles in a $lang page", async ({ lang, summary, roles, labels }) => {
    const parent = document.createElement("main");
    parent.lang = lang;
    document.body.append(parent);
    const base = processFixture();
    const entities = Object.fromEntries(Object.entries(base.entities).map(([id, entity]) => [
      id,
      entity.type === "step"
        ? { ...entity, attributes: { ...entity.attributes, category: text(id === "entity:s1" ? "reception" : "examen") } }
        : entity,
    ]));
    const props = {
      document: { ...base, entities },
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
      ...(labels === undefined ? {} : { labels }),
    };
    const vue = mount(VueFigure, { props, attachTo: parent });
    const svelte = render(SvelteFigure, { props, target: parent });
    try {
      await nextTick();
      await tick();
      const figures = parent.querySelectorAll("figure");
      expect(figures).toHaveLength(2);
      for (const figure of figures) {
        expect(figure.getAttribute("data-scene-refused")).toBeNull();
        expect(figure.querySelector(".st-diagramProcessTable summary")?.textContent).toBe(summary);
        expect(figure.querySelector("[data-process-legend]")?.getAttribute("aria-label")).toBe(roles);
      }
    } finally {
      vue.unmount();
      svelte.unmount();
      parent.remove();
    }
  });

  it("renders identical DOM, geometry, and step table across Svelte, Vue, and renderSceneSvg", async () => {
    const doc = processFixture();
    const presentation = {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {},
      legends: {},
      categoryTokens: [],
    };
    const props = {
      document: doc,
      presentation,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
      title: "Parity process",
    };

    const vue = mount(VueFigure, { props, attachTo: document.body });
    const svelte = render(SvelteFigure, props);
    try {
      await nextTick();
      await tick();

      expect(vue.findAll('[data-scene-kind="process"]')).toHaveLength(5);
      expect(dom(vue.element)).toEqual(dom(withControlIconTokens(svelte.container.querySelector("figure")!)));
      expect(vue.find(".st-diagramProcess-fallback").html()).toContain("Process steps and transitions");
      expect(vue.findAll(".st-diagramProcess-fallback tbody tr")).toHaveLength(3);

      const staticRendered = renderSceneSvg({
        document: doc,
        presentation,
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureLines: cardLineMeasurer(),
        collapsed: [],
      });
      const svgParser = new DOMParser().parseFromString(staticRendered.svg, "image/svg+xml");
      const staticBoxes = [...svgParser.querySelectorAll(".st-diagramProcessBox")];
      const staticLanes = [...svgParser.querySelectorAll(".st-diagramProcessLane")];
      const hostBoxes = [...vue.element.querySelectorAll(".st-diagramProcessBox")];
      const hostLanes = [...vue.element.querySelectorAll(".st-diagramProcessLane")];
      expect(hostBoxes).toHaveLength(staticBoxes.length);
      expect(hostLanes).toHaveLength(staticLanes.length);
      expect(vue.findAll("[data-scene-edge]")).toHaveLength(staticRendered.scene.edges.length);
      expect(staticRendered.svg).toContain('data-edge-stroke="dashed"');
      expect(vue.find('[data-edge-stroke="dashed"]').exists()).toBe(true);
      expect(renderProcessTable(doc)).toContain("Intake Desk");
      expect(svgParser.documentElement.getAttribute("data-display-scale")).toBe("1");
      expect(vue.element.getAttribute("data-zoom")).toBe("1");
      expect(svelte.container.querySelector("figure")!.getAttribute("data-zoom")).toBe("1");
      expect(vue.element.getAttribute("data-zoom-readout")).toBe("100");
      expect(svelte.container.querySelector("figure")!.getAttribute("data-zoom-readout")).toBe("100");
    } finally {
      vue.unmount();
    }
  });

  it("renders process@1 at 1:1 (maxDisplayScale: 1 and non-16:9 height) even with theme 0.62 token and tall TB flows", async () => {
    const base = createDocument({ documentId: documentRef("process-tb-tall"), profileRefs: [PROCESS_PROFILE_ID] });
    const tbDoc: SemanticDocument = {
      ...base,
      entities: {
        "entity:s1": { id: entityRef("s1"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Step 1") } },
        "entity:s2": { id: entityRef("s2"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Step 2") } },
        "entity:s3": { id: entityRef("s3"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Step 3") } },
        "entity:s4": { id: entityRef("s4"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Step 4") } },
        "entity:s5": { id: entityRef("s5"), profile: PROCESS_PROFILE_ID, type: "step", attributes: { name: text("Step 5") } },
      },
      relations: {
        "relation:s1.s2": { id: relationRef("s1.s2"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s1") }, { role: "target", target: entityRef("s2") }], attributes: {} },
        "relation:s2.s3": { id: relationRef("s2.s3"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s2") }, { role: "target", target: entityRef("s3") }], attributes: {} },
        "relation:s3.s4": { id: relationRef("s3.s4"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s3") }, { role: "target", target: entityRef("s4") }], attributes: {} },
        "relation:s4.s5": { id: relationRef("s4.s5"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s4") }, { role: "target", target: entityRef("s5") }], attributes: {} },
      },
      extensions: [createProcessFlowExtension({ direction: "TB" })],
    };
    const presentation = {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {},
      legends: {},
      categoryTokens: [],
    };
    const prevToken = document.documentElement.style.getPropertyValue("--st-component-diagramScene-maxDisplayScale");
    document.documentElement.style.setProperty("--st-component-diagramScene-maxDisplayScale", "0.62");
    const props = {
      document: tbDoc,
      presentation,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
      targetWidth: 640,
      title: "Tall TB process",
    };
    const vue = mount(VueFigure, { props, attachTo: document.body });
    const svelte = render(SvelteFigure, props);
    try {
      await nextTick();
      await tick();
      expect(vue.element.getAttribute("data-zoom")).toBe("1");
      expect(svelte.container.querySelector("figure")!.getAttribute("data-zoom")).toBe("1");
      expect(vue.element.getAttribute("data-zoom-readout")).toBe("100");
      expect(svelte.container.querySelector("figure")!.getAttribute("data-zoom-readout")).toBe("100");
      expect(vue.vm.getCamera().maxZoom).toBe(1);
    } finally {
      vue.unmount();
      if (prevToken) document.documentElement.style.setProperty("--st-component-diagramScene-maxDisplayScale", prevToken);
      else document.documentElement.style.removeProperty("--st-component-diagramScene-maxDisplayScale");
    }
  });

  it("keeps existing v1/v2 scenes byte-unchanged with no process table fallback", async () => {
    const base = createDocument({ documentId: documentRef("legacy-v1-v2"), profileRefs: ["generic@2"] });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        "entity:a": { id: entityRef("a"), profile: "generic@2", type: "node", attributes: { name: text("Alpha") } },
        "entity:b": { id: entityRef("b"), profile: "generic@2", type: "node", attributes: { name: text("Beta") } },
      },
      relations: {
        "relation:a.b": { id: relationRef("a.b"), profile: "generic@2", type: "link", endpoints: [{ role: "source", target: entityRef("a") }, { role: "target", target: entityRef("b") }], attributes: { label: text("calls") } },
      },
    };
    const presentation = {
      contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN,
      entities: {
        "occurrence:e.a": { form: "card" as const, text: { title: "Alpha" } },
        "occurrence:e.b": { form: "card" as const, text: { title: "Beta" } },
      },
      legends: {},
      categoryTokens: [],
    };
    const props = {
      document: doc,
      presentation,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
    };
    const vue = mount(VueFigure, { props, attachTo: document.body });
    const svelte = render(SvelteFigure, props);
    try {
      await nextTick();
      await tick();
      expect(vue.find(".st-diagramProcess-fallback").exists()).toBe(false);
      expect(svelte.container.querySelector(".st-diagramProcess-fallback")).toBeNull();
      const domNorm = (node: Element) => JSON.parse(JSON.stringify(dom(node)).replace(/"(?:c\d+|v-\d+)(?=["-])/g, '"host'));
      expect(domNorm(vue.element)).toEqual(domNorm(withControlIconTokens(svelte.container.querySelector("figure")!)));
      const svg1 = renderSceneSvg({ ...props, collapsed: [] }).svg;
      const svg2 = renderSceneSvg({ ...props, collapsed: [] }).svg;
      expect(svg1).toBe(svg2);
      expect(svg1).not.toContain("st-diagramProcessBox");
    } finally {
      vue.unmount();
    }
  });

  it("paints the same 16:9 tinted process cards, corner numbers included, in Svelte and Vue", async () => {
    const base = createDocument({ documentId: documentRef("process-tinted-parity"), profileRefs: [PROCESS_PROFILE_ID] });
    const step = (id: string, name: string, category: string) => ({
      id: entityRef(id),
      profile: PROCESS_PROFILE_ID,
      type: "step" as const,
      attributes: { name: text(name), category: text(category) },
    });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        "entity:s1": step("s1", "Règles figées", "cadrage"),
        "entity:s2": step("s2", "Relecture aveugle", "revue"),
        "entity:s3": step("s3", "Arbitrage", "revue"),
      },
      relations: {
        "relation:s1.s2": { id: relationRef("s1.s2"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s1") }, { role: "target", target: entityRef("s2") }], attributes: { label: text("consignes") } },
        "relation:s2.s3": { id: relationRef("s2.s3"), profile: PROCESS_PROFILE_ID, type: "transition", endpoints: [{ role: "source", target: entityRef("s2") }, { role: "target", target: entityRef("s3") }], attributes: { label: text("à trancher") } },
      },
    };
    const props = {
      document: doc,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
        entities: {},
        legends: {},
        categoryTokens: [
          { legendRef: entityRef("cadrage"), category: "cadrage", token: "category1" },
          { legendRef: entityRef("revue"), category: "revue", token: "category2" },
        ],
      },
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
      targetWidth: 1280,
      title: "Archify process cards",
    };
    const vue = mount(VueFigure, { props, attachTo: document.body });
    const svelte = render(SvelteFigure, props);
    try {
      await nextTick();
      await tick();
      const vueCards = [...vue.element.querySelectorAll(".st-diagramProcessBox")];
      const svelteCards = [...svelte.container.querySelectorAll(".st-diagramProcessBox")];
      expect(vueCards).toHaveLength(3);
      expect(svelteCards).toHaveLength(3);
      for (const cards of [vueCards, svelteCards]) {
        // Option B: the declared palette tints every card of the view.
        expect(cards.filter((card) => card.getAttribute("data-process-surface") === "tint")).toHaveLength(3);
        for (const card of cards) {
          const svg = card.closest("svg")!;
          const [width, height] = svg
            .getAttribute("viewBox")!
            .split(/\s+/)
            .slice(2)
            .map(Number) as [number, number];
          expect(width).toBeGreaterThanOrEqual(144);
          // `PROCESS_CARD_BOUNDS.maxWidth`: 160, the card cap since r3, not the
          // 224 px bound the pre-card geometry allowed.
          expect(width).toBeLessThanOrEqual(160);
          expect(height).toBe((width * 9) / 16);
          // The corner number is a bare text run, never a pill rect.
          expect(card.querySelectorAll('[data-process-step-badge=""]')).toHaveLength(1);
          expect(card.querySelector("rect[data-process-step-badge]")).toBeNull();
        }
      }
      // Same DOM on both hosts, corner numbers and tints included.
      expect(dom(vue.element)).toEqual(dom(withControlIconTokens(svelte.container.querySelector("figure")!)));
    } finally {
      vue.unmount();
    }
  });

  it("paints the same lettered, multiline, partial-palette and unnumbered cards on both hosts", async () => {
    const base = createDocument({ documentId: documentRef("process-card-states"), profileRefs: [PROCESS_PROFILE_ID] });
    const step = (id: string, name: string, extra: Record<string, unknown>) => ({
      id: entityRef(id),
      profile: PROCESS_PROFILE_ID,
      type: "step" as const,
      attributes: { name: text(name), ...extra },
    });
    const transition = (from: string, to: string, label: string) => ({
      id: relationRef(`${from}.${to}`),
      profile: PROCESS_PROFILE_ID,
      type: "transition" as const,
      endpoints: [
        { role: "source" as const, target: entityRef(from) },
        { role: "target" as const, target: entityRef(to) },
      ],
      attributes: { label: text(label) },
    });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        // A lettered step with a subtitle: the multiline card.
        "entity:s1": step("s1", "Qualification des demandes entrantes", {
          category: text("analyse"),
          stepNumber: text("A"),
          subtitle: text("48 h"),
        }),
        // A second category nobody declared in the palette below.
        "entity:s2": step("s2", "Arbitrage", { category: text("demande"), stepNumber: text("B") }),
        "entity:s3": step("s3", "Notification", { category: text("analyse"), stepNumber: text("C") }),
      },
      relations: {
        "relation:s1.s2": transition("s1", "s2", "instruire"),
        "relation:s2.s3": transition("s2", "s3", "notifier"),
      },
      extensions: [createProcessFlowExtension({ direction: "LR" })],
    };
    const presentation = {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {},
      legends: {},
      // Partial palette: `analyse` is declared, `demande` is left to the engine.
      categoryTokens: [{ legendRef: entityRef("analyse"), category: "analyse", token: "category2" }],
    };
    const props = {
      document: doc,
      presentation,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
      targetWidth: 1280,
      title: "Archify card states",
    };
    const vue = mount(VueFigure, { props, attachTo: document.body });
    const svelte = render(SvelteFigure, props);
    try {
      await nextTick();
      await tick();
      for (const root of [vue.element, svelte.container as HTMLElement]) {
        const cards = [...root.querySelectorAll(".st-diagramProcessBox")];
        expect(cards).toHaveLength(3);
        // Only the declared category tints: `analyse` twice, `demande` never.
        expect(cards.map((card) => card.getAttribute("data-process-surface"))).toEqual(["tint", "neutral", "tint"]);
        expect(cards.map((card) => card.querySelector('[data-process-step-badge=""]')?.textContent)).toEqual(["A", "B", "C"]);
        // The multiline card wraps its title and keeps its subtitle.
        expect(cards[0]!.querySelectorAll("text[text-anchor='middle']").length).toBeGreaterThan(2);
        for (const card of cards) {
          const svg = card.closest("svg")!;
          const [width, height] = svg
            .getAttribute("viewBox")!
            .split(/\s+/)
            .slice(2)
            .map(Number) as [number, number];
          expect(width).toBeGreaterThanOrEqual(144);
          expect(width).toBeLessThanOrEqual(160);
          expect(height).toBe((width * 9) / 16);
          // The corner number clears the outline: never painted on the border.
          const badge = card.querySelector('[data-process-step-badge=""]')!;
          expect(Number(badge.getAttribute("x"))).toBeGreaterThanOrEqual(8);
          expect(Number(badge.getAttribute("y"))).toBeLessThan(height / 2);
        }
      }
      expect(dom(vue.element)).toEqual(dom(withControlIconTokens(svelte.container.querySelector("figure")!)));
    } finally {
      vue.unmount();
    }
    // Unnumbered: the same document, numbered off, paints no badge on either host.
    const unnumberedProps = { ...props, document: { ...doc, extensions: [createProcessFlowExtension({ direction: "LR", numbered: false })] } };
    const vueOff = mount(VueFigure, { props: unnumberedProps, attachTo: document.body });
    const svelteOff = render(SvelteFigure, unnumberedProps);
    try {
      await nextTick();
      await tick();
      expect(vueOff.element.querySelectorAll(".st-diagramProcessBox")).toHaveLength(3);
      expect(vueOff.element.querySelectorAll('[data-process-step-badge=""]')).toHaveLength(0);
      expect(svelteOff.container.querySelectorAll('[data-process-step-badge=""]')).toHaveLength(0);
      expect(dom(vueOff.element)).toEqual(dom(withControlIconTokens(svelteOff.container.querySelector("figure")!)));
    } finally {
      vueOff.unmount();
    }
  });
});
