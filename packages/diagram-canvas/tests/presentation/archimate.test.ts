import { readFileSync } from "node:fs";
import * as diagramCore from "@sentropic/diagram-core";
import {
  ARCHIMATE2_PROFILE_ID,
  ARCHIMATE_CATALOGUE,
  createDocument,
  DIAGRAM_NOTATION_V2_SHAPES,
  documentRef,
  entityRef,
  enumeration,
  relationRef,
  text,
  type Entity,
  type Relation,
} from "@sentropic/diagram-core";
import { describe, expect, it, vi } from "vitest";
import {
  measureArchimateBox,
  renderArchimateNodeSvg,
  renderArchimateTable,
} from "../../src/presentation/index.js";
import { ARCHIMATE_M1_SPECIMEN } from "../../src/presentation/archimate-symbols.js";

const profile = ARCHIMATE2_PROFILE_ID;
const empty = createDocument({ documentId: documentRef("archimate-elements"), profileRefs: [profile] });
const concepts = ARCHIMATE_CATALOGUE.map(({ id, name, layer }): Entity => ({
  id: entityRef(id),
  profile,
  type: id,
  attributes: id === "junction"
    ? { operator: enumeration("and") }
    : { name: text(name.replace(/([a-z])([A-Z])/g, "$1 $2")), ...(layer === "none" ? {} : { layer: enumeration(layer) }) },
}));
const junctionOr: Entity = {
  id: entityRef("junction-or"), profile, type: "junction", attributes: { operator: enumeration("or") },
};
const specimens = [...concepts, junctionOr];
const semantic = { ...empty, entities: Object.fromEntries(specimens.map(entity => [entity.id, entity])) };

const css = readFileSync(new URL("../../../themes/css/sent-tech.css", import.meta.url), "utf8");
const themes = {
  light: css.slice(0, css.indexOf("@media (prefers-color-scheme: dark)")),
  dark: css.slice(css.indexOf(':root[data-color-mode="dark"]')),
};
const colorVariable = /^var\(--st-component-diagramArchimate-([a-zA-Z]+), (#[\da-f]{6})\)$/;
// AN-L3's unthemed light palette.
const colorFallbacks: Readonly<Record<string, string>> = {
  businessFill: "#fef3b5", businessBorder: "#a1840e", businessText: "#1e1a05", businessIcon: "#6b5500",
  applicationFill: "#cfe9fc", applicationBorder: "#2b7cb3", applicationText: "#0b2239", applicationIcon: "#165a8a",
  technologyFill: "#c9f2c9", technologyBorder: "#3d8b40", technologyText: "#0d2912", technologyIcon: "#236126",
  physicalFill: "#d6ebd4", physicalBorder: "#4a7c59", physicalText: "#102818", physicalIcon: "#2f5d3e",
  motivationFill: "#e5d8fc", motivationBorder: "#7050b8", motivationText: "#201242", motivationIcon: "#523694",
  strategyFill: "#f5dec4", strategyBorder: "#ac6e2a", strategyText: "#2b1905", strategyIcon: "#825017",
  implementationFill: "#fde0e0", implementationBorder: "#b85258", implementationText: "#331013", implementationIcon: "#8a3339",
  groupingFill: "#f8fafc", groupingBorder: "#64748b", groupingText: "#1e293b", groupingIcon: "#475569",
  locationFill: "#f5e6d8", locationBorder: "#a6632a", locationText: "#291708", locationIcon: "#7c471b",
  groupingTabFill: "#e2e8f0", junctionFill: "#ffffff", junctionBorder: "#0f172a",
};

describe("ArchiMate element SVG", () => {
  it("covers the complete catalogue and the closed silhouette vocabulary", () => {
    expect(concepts).toHaveLength(61);
    const shapes = concepts.map(entity => {
      const box = measureArchimateBox(semantic, entity.id)!;
      const svg = renderArchimateNodeSvg(box);
      expect(svg).toContain(`data-archimate-shape="${box.shape}"`);
      if (entity.type !== "grouping" && entity.type !== "junction") {
        expect(svg).toContain('data-archimate-icon=');
        expect(svg).toContain('viewBox="0 0 16 16"');
      }
      expect(svg).toMatch(/(?:fill|stroke)="var\(--st-component-diagramArchimate-[a-zA-Z]+, #[\da-f]{6}\)"/);
      return box.shape;
    });
    expect(new Set(shapes)).toEqual(new Set(DIAGRAM_NOTATION_V2_SHAPES));
    const component = measureArchimateBox(semantic, entityRef("application-component"))!;
    expect(renderArchimateNodeSvg(component)).toContain(ARCHIMATE_M1_SPECIMEN.componentIconPath);
    const gap = measureArchimateBox(semantic, entityRef("gap"))!;
    expect(gap.shape).toBe("rect-square");
    expect(renderArchimateNodeSvg(gap)).toContain('stroke-dasharray="6 4"');
  });

  describe.each(Object.entries(themes))("%s theme", (_theme, themeCss) => {
    const colors = new Map([...themeCss.matchAll(/--st-component-diagramArchimate-([a-zA-Z]+): (#[\da-f]{6});/g)]
      .map(([, key, value]) => [key, value]));
    it.each(specimens.map(entity => [entity.id, entity] as const))("renders %s expanded and collapsed", (id, entity) => {
      const group = entity.type === "grouping";
      const boxes = [
        measureArchimateBox(semantic, id, { container: true, height: 160 })!,
        measureArchimateBox(semantic, id, { collapsed: true, childCount: group ? 3 : 0 })!,
      ];
      const width = boxes[0]!.width + 12;
      const height = boxes[0]!.height + boxes[1]!.height + 24;
      const fragments = boxes.map((box, index) => {
        const svg = renderArchimateNodeSvg(box).replace(/\b(fill|stroke)="([^"]+)"/g, (attribute, name, paint) => {
          if (paint === "none") return attribute;
          const raw = colorVariable.exec(paint);
          expect(raw, attribute).not.toBeNull();
          const [, key, fallback] = raw!;
          expect(fallback, key).toBe(colorFallbacks[key!]);
          const value = colors.get(key!);
          expect(value, key).toBeDefined();
          return `${name}="${value}"`;
        });
        const y = index === 0 ? 6 : boxes[0]!.height + 18;
        return `<g transform="translate(6 ${y})">${svg.replaceAll("><", ">\n<")}</g>`;
      });
      expect(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">\n${fragments.join("\n")}\n</svg>`).toMatchSnapshot();
    });
  });

  it("grows for wrapped titles and honours the bounds of the requested state", () => {
    const id = entityRef("business-process");
    const entity = semantic.entities[id]!;
    const title = "Coordinate international orders and verify outstanding reservations";
    const longName = { ...semantic, entities: { [id]: { ...entity, attributes: { name: text(title) } } } };
    const box = measureArchimateBox(longName, id, { width: 130, subtitle: "Operations", detail: "Optional detail" })!;
    expect(box.titleLines.join(" ")).toBe(title);
    expect(box.titleLines.length).toBeGreaterThan(3);
    expect(box.width).toBe(220);
    expect(box.height).toBeGreaterThan(96);
    expect(renderArchimateNodeSvg(box)).toContain("Optional detail");
    expect(measureArchimateBox(semantic, id)).toMatchObject({ width: 260, height: 96 });
    expect(measureArchimateBox(semantic, id, { collapsed: true, height: 160 })).toMatchObject({ width: 260, height: 84 });
    expect(measureArchimateBox(semantic, junctionOr.id, { width: 300, height: 160 })).toMatchObject({ width: 20, height: 20 });
    expect(measureArchimateBox(semantic, entityRef("absent"))).toBeUndefined();
  });

  it("uses the active stroke for a container header or a selected outline", () => {
    const id = entityRef("node");
    const expanded = renderArchimateNodeSvg(measureArchimateBox(semantic, id, { container: true })!);
    expect(expanded).toMatch(/<path d="M0 10L10 0[^>]+stroke-width="2"\/>/);
    expect(expanded).toMatch(/<path d="M0 \d+H250"[^>]+stroke-width="2.5"\/>/);
    const selected = renderArchimateNodeSvg(measureArchimateBox(semantic, id, { selected: true })!);
    expect(selected).toMatch(/<path d="M0 10L10 0[^>]+stroke-width="2.5"\/>/);
  });
});

describe("ArchiMate accessible table", () => {
  it("shares one type resolver across measurement, rows and endpoints for 25 refined entities", () => {
    const type = "partner-actor";
    const actors = Array.from({ length: 25 }, (_, index): Entity => ({
      id: entityRef(`actor-${index}`), profile, type, attributes: { name: text(`Actor ${index}`) },
    }));
    const first = actors[0]!;
    const last = actors[24]!;
    const association: Relation = {
      id: relationRef("partners"), profile, type: "association", attributes: {},
      endpoints: [{ role: "source", target: first.id }, { role: "target", target: last.id }],
    };
    const document = {
      ...empty,
      typeDefinitions: { [type]: { id: type, profile, baseType: "business-actor", attributes: [] } },
      entities: Object.fromEntries(actors.map(actor => [actor.id, actor])),
      relations: { [association.id]: association },
    };
    // Each fresh resolver hashes the ArchiMate profile. Count creations to avoid a timing threshold.
    const createResolver = vi.spyOn(diagramCore, "createTypeResolver");
    try {
      expect(measureArchimateBox(document, first.id)).toMatchObject({ layer: "business", title: "Actor 0" });
      const html = renderArchimateTable(document);
      expect(html.split(`<td>${type}</td><td>business</td>`)).toHaveLength(26);
      expect(html).toContain('<th scope="row">association</th><td>Actor 0</td><td>Actor 24</td>');
      expect(measureArchimateBox(document, last.id)).toMatchObject({ layer: "business", title: "Actor 24" });
      expect(createResolver).toHaveBeenCalledTimes(1);

      const revision = {
        ...document,
        revision: document.revision + 1,
        typeDefinitions: { [type]: { ...document.typeDefinitions[type], baseType: "application-component" } },
      };
      expect(measureArchimateBox(revision, first.id)).toMatchObject({ layer: "application" });
      expect(createResolver).toHaveBeenCalledTimes(2);
    } finally {
      createResolver.mockRestore();
    }
  });

  it("escapes names and labels and preserves containment and relation endpoints", () => {
    const child = entityRef("business-actor");
    const parent = entityRef("grouping");
    const member: Entity = { ...semantic.entities[child]!, attributes: { name: text('Orders & <Partners> "EU"') } };
    const contains: Relation = {
      id: relationRef("contains"), profile, type: "groupingContainment", attributes: {},
      endpoints: [{ role: "child", target: child }, { role: "parent", target: parent }],
    };
    const association: Relation = {
      id: relationRef("mentions"), profile, type: "association", attributes: { label: text("<coverage>") },
      endpoints: [{ role: "target", target: contains.id }, { role: "source", target: child }],
    };
    const html = renderArchimateTable({
      ...empty,
      entities: { [parent]: semantic.entities[parent]!, [child]: member },
      relations: { [association.id]: association, [contains.id]: contains },
    });
    expect(html).toContain("<details");
    expect(html).toContain("<caption>Elements</caption>");
    expect(html).toContain("<caption>Relationships</caption>");
    expect(html).toContain("Orders &amp; &lt;Partners&gt; &quot;EU&quot;");
    expect(html).toContain("&lt;coverage&gt;");
    expect(html).toContain("groupingContainment");
    expect(html).toContain(contains.id);
    expect(html).not.toContain("<Partners>");
    expect(html).not.toContain("<coverage>");
    const svg = renderArchimateNodeSvg(measureArchimateBox({ ...empty, entities: { [child]: member } }, child)!);
    expect(svg).toContain("<title>Orders &amp; &lt;Partners&gt; &quot;EU&quot;</title>");
  });
});
