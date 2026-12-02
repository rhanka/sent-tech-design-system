import { readFileSync } from "node:fs";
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
import { describe, expect, it } from "vitest";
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
const colorVariable = /var\((--st-component-diagramArchimate-[a-zA-Z]+), (#[\da-f]{6})\)/g;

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
      expect([...svg.matchAll(colorVariable)].length).toBeGreaterThan(0);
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
    const colors = new Map([...themeCss.matchAll(/(--st-component-diagramArchimate-[a-zA-Z]+): (#[\da-f]{6});/g)]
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
        const svg = renderArchimateNodeSvg(box).replace(colorVariable, (_match, key) => {
          const value = colors.get(key);
          expect(value, key).toBeDefined();
          return value!;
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
