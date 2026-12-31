import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { planView, type Graph, type ViewOptions } from "../../src/views/index.js";
import { overlaps } from "../../src/views/links.js";

const { scene, options, opening, unfolded } = JSON.parse(
  readFileSync(new URL("../fixtures/nested-cells.json", import.meta.url), "utf8"),
) as { scene: Graph; options: ViewOptions; opening: string[]; unfolded: string[] };

it("keeps explicitly seated nested frames and their children apart when unfolding", async () => {
  const parents = new Map(scene.cards.map(card => [card.id, card.parent]));
  const ancestors = (id: string) => {
    const result = new Set<string>();
    for (let parent = parents.get(id); parent !== undefined; parent = parents.get(parent)) result.add(parent);
    return result;
  };
  for (const collapsed of [opening, unfolded]) {
    const { facts } = await planView(scene, { ...options, title: "Nested cells", prefix: "cells-", collapsed });
    const boxes = new Map(facts.boxes.map(box => [box.id, box.rect]));
    for (const [id, box] of boxes) {
      const parent = parents.get(id);
      if (parent !== undefined) {
        const frame = boxes.get(parent)!;
        expect(box.x, id).toBeGreaterThanOrEqual(frame.x);
        expect(box.y, id).toBeGreaterThanOrEqual(frame.y);
        expect(box.x + box.width, id).toBeLessThanOrEqual(frame.x + frame.width);
        expect(box.y + box.height, id).toBeLessThanOrEqual(frame.y + frame.height);
      }
      for (const [other, rect] of boxes) {
        if (id < other && !ancestors(id).has(other) && !ancestors(other).has(id))
          expect(overlaps(box, rect), `${id} and ${other}`).toBe(false);
      }
    }
  }
});

it("seats the open ArchiMate type above the title and keeps the full minus glyph", async () => {
  for (const collapsed of [opening, unfolded]) {
    const { root } = await planView(scene, { ...options, locale: "fr", title: "Nested cells", prefix: "cells-", collapsed });
    const frames = root.children!.filter(shape => shape.attrs["data-container"] === "open");
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      const type = frame.children!.find(shape => shape.attrs["data-slot"] === "kicker")!;
      const title = frame.children!.find(shape => shape.attrs["data-slot"] === "title")!;
      expect(Number(title.attrs.y) - Number(title.attrs["font-size"]) * 0.8)
        .toBeGreaterThanOrEqual(Number(type.attrs.y) + Number(type.attrs["font-size"]) * 0.2);
      const button = frame.children!.find(shape => "data-fold-button" in shape.attrs)!;
      const sign = button.children!.find(shape => shape.tag === "g")!;
      expect(button.children!.find(shape => shape.tag === "rect")?.attrs.width).toBe(24);
      expect(sign.children?.map(path => path.attrs.d)).toEqual(["M5 12h14"]);
    }
  }
});

it.each(["simple", "atlas", "archimate"] as const)("seats %s phone cells by row then column, including frames", async notation => {
  const pins = { cell: true };
  const cards: Graph["cards"] = [
    { id: "later", title: "Lower left", type: "node", rank: 0, order: 3, pins },
    { id: "last", title: "Lower right", type: "node", rank: 3, order: 3, pins },
    { id: "frame", title: "Frame", type: "grouping", rank: 2, order: 1, pins },
    { id: "child-a", title: "Child A", type: "node", parent: "frame", rank: 0, order: 0, pins },
    { id: "child-b", title: "Child B", type: "node", parent: "frame", rank: 1, order: 0, pins },
    { id: "first", title: "First", type: "node", rank: 1, order: 1, pins },
    { id: "next", title: "Next", type: "node", rank: 4, order: 1, pins },
  ];
  const draw = (width: number, collapsed: string[] = [], input = cards) =>
    planView({ cards: input, links: [] }, { title: "Cells", prefix: "phone-cells-", notation, containerWidth: width, collapsed });
  const desktop = await draw(600);
  expect(desktop.root.attrs["data-portrait"]).toBeUndefined();
  for (const collapsed of [[], ["frame"]]) {
    const phone = await draw(599, collapsed);
    expect(phone.root.attrs["data-portrait"]).toBe("");
    const centre = (id: string) => {
      const box = phone.facts.boxes.find(box => box.id === id)!.rect;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    expect(centre("first").x).toBeLessThan(centre("frame").x);
    expect(centre("frame").y).toBe(centre("first").y);
    expect(centre("next").y).toBeGreaterThan(centre("first").y);
    expect(centre("next").y).toBe(centre("later").y);
    expect(centre("next").x).toBe(centre("first").x);
    expect(centre("last").y).toBeGreaterThan(centre("later").y);
  }
  const fitting = await draw(599, [], cards.filter(card => ["later", "frame", "child-a", "child-b"].includes(card.id)));
  const frame = fitting.facts.boxes.find(box => box.id === "frame")!;
  const later = fitting.facts.boxes.find(box => box.id === "later")!;
  expect(frame.rect.y + frame.rect.height).toBeLessThan(later.rect.y);
  expect(frame.rect.x + frame.rect.width / 2).toBeGreaterThan(later.rect.x + later.rect.width / 2);
});
