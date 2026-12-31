import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it as test } from "vitest";
import { planView, type Graph, type ViewOptions } from "../../src/views/index.js";
import { overlaps } from "../../src/views/links.js";
import { labelSize, LABEL, textWidth } from "../../src/views/text.js";

const cell = { cell: true };

test("three open frame levels leave room for the next column and row", async () => {
  const scene: Graph = {
    cards: [
      { id: "outer", type: "grouping", title: "Outer", container: true, pins: cell },
      { id: "middle", type: "grouping", title: "Middle", container: true, parent: "outer", pins: cell },
      { id: "inner", type: "grouping", title: "Inner", container: true, parent: "middle", pins: cell },
      { id: "leaf", type: "node", title: "Inside", parent: "inner", rank: 0, order: 1, pins: cell },
      { id: "right", type: "node", title: "Right", rank: 1, order: 1, pins: cell },
      { id: "above", type: "node", title: "Above", rank: 0, order: 0, pins: cell },
      { id: "below", type: "node", title: "Below", rank: 0, order: 2, pins: cell },
    ],
    links: [],
  };
  const { facts } = await planView(scene, { title: "Nested frames", prefix: "nested-", layout: "architecture", notation: "archimate", collapsed: [] });
  const boxes = new Map(facts.boxes.map(({ id, rect }) => [id, rect]));
  for (const [parent, child] of [["outer", "middle"], ["middle", "inner"], ["inner", "leaf"]] as const) {
    const frame = boxes.get(parent)!;
    const box = boxes.get(child)!;
    assert.ok(box.x >= frame.x && box.x + box.width <= frame.x + frame.width);
    assert.ok(box.y >= frame.y && box.y + box.height <= frame.y + frame.height);
  }
  const outer = boxes.get("outer")!;
  for (const id of ["right", "above", "below"]) {
    assert.equal(overlaps(outer, boxes.get(id)!), false, id);
  }
  assert.ok(boxes.get("right")!.x > outer.x + outer.width);
  assert.ok(boxes.get("above")!.y < outer.y);
  assert.ok(boxes.get("below")!.y > outer.y + outer.height);
});

const reproduction = JSON.parse(readFileSync(new URL("../fixtures/grille-1.json", import.meta.url), "utf8")) as {
  scene: Graph;
  options: ViewOptions;
  opening: string[];
  failing: string[];
  unfolded: string[];
};

for (const state of ["opening", "failing", "unfolded"] as const) {
  test(`grille-1 keeps the authored cells clear in the ${state} state`, async () => {
    const { scene, options } = reproduction;
    const { facts } = await planView(scene, { ...options, locale: "fr", collapsed: reproduction[state] });
    const cards = new Map(scene.cards.map(card => [card.id, card]));
    const columns = new Map<number, number>();
    const rows = new Map<number, number>();
    for (const [index, { id, rect, parents }] of facts.boxes.entries()) {
      for (const other of facts.boxes.slice(index + 1)) {
        if (!parents.includes(other.id) && !other.parents.includes(id))
          assert.equal(overlaps(rect, other.rect), false, `${id} and ${other.id}`);
      }
      for (const parent of parents) {
        const frame = facts.boxes.find(box => box.id === parent)!.rect;
        assert.ok(rect.x >= frame.x && rect.x + rect.width <= frame.x + frame.width, `${id} inside ${parent} horizontally`);
        assert.ok(rect.y >= frame.y && rect.y + rect.height <= frame.y + frame.height, `${id} inside ${parent} vertically`);
      }
      const { rank, order } = cards.get(id)!;
      if (rank !== undefined) {
        const x = rect.x + rect.width / 2;
        assert.equal(x, columns.get(rank) ?? x, `${id} in column ${rank}`);
        columns.set(rank, x);
      }
      if (order !== undefined) {
        const y = rect.y + rect.height / 2;
        assert.equal(y, rows.get(order) ?? y, `${id} in row ${order}`);
        rows.set(order, y);
      }
    }
    const expectedColumns = state === "opening" ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5];
    assert.deepEqual([...columns].sort((a, b) => a[1] - b[1]).map(([rank]) => rank), expectedColumns);
  });
}

test("open ArchiMate groups reserve room for a full type line and title", async () => {
  const type = "Wide group classification ".repeat(4).trim();
  const title = "W".repeat(100);
  const scene: Graph = {
    cards: [
      { id: "product", type: "product", title: "Product", pins: cell },
      { id: "group", type: "grouping", title, pins: cell },
      { id: "inside-product", type: "node", title: "Inside", parent: "product", rank: 0, order: 0, pins: cell },
      { id: "inside-group", type: "node", title: "Inside", parent: "group", rank: 1, order: 0, pins: cell },
    ],
    links: [],
  };
  const { root, facts } = await planView(scene, {
    title: "Wide headings", prefix: "wide-", layout: "architecture", notation: "archimate", label: 18, collapsed: [],
    labels: { archimateElementTypes: { product: type } },
  });
  const headerText = (id: string, slot: string) => root.children!
    .find(shape => shape.attrs["data-card"] === id)!.children!
    .filter(shape => shape.attrs["data-slot"] === slot).map(shape => shape.content).join(" ");
  assert.equal(headerText("product", "kicker"), type.toUpperCase());
  assert.equal(headerText("group", "title"), title);
  const product = facts.boxes.find(box => box.id === "product")!.rect;
  const group = facts.boxes.find(box => box.id === "group")!.rect;
  assert.ok(product.x + product.width <= group.x);
});

test("tight link labels keep their longest word intact at the requested size", async () => {
  const word = "Interoperabilitybetweenindependentorganizations";
  const label = `Via ${word} today`;
  const text = 24;
  const width = textWidth(word, "edge-label", text);
  const tight = labelSize(label, text, 50);
  assert.deepEqual(tight.lines, ["Via", word, "today"]);
  assert.equal(tight.width, Math.ceil(width + 2 * LABEL.padX * text / LABEL.size));

  const scene: Graph = {
    cards: [
      { id: "from", type: "node", title: "From", rank: 0, order: 0, pins: cell },
      { id: "to", type: "node", title: "To", rank: 0, order: 1, pins: cell },
    ],
    links: [{ id: "link", type: "flow", from: "from", to: "to", label }],
  };
  const { facts } = await planView(scene, {
    title: "Tight labels", prefix: "tight-", layout: "architecture", notation: "archimate", label: text,
  });
  const drawn = facts.links[0]!.label!;
  assert.equal(drawn.lines.join(" "), label);
  assert.ok(drawn.box.width >= width);
});
