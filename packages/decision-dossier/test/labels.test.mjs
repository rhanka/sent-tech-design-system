import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { hashContent } from "@sentropic/diagram-core";
import { build, check } from "../index.mjs";
import { labelFrame } from "../renderer/label-frames.js";
import { foldedFamily } from "./fixtures/folded-family.mjs";

const bounds = { x: 0, y: 0, width: 1000, height: 400 };
const box = { x: 400, y: 100, width: 100, height: 28 };
const stroke = 3.5;

const holds = (frame, text) =>
  assert(text.width * frame.scale + stroke <= frame.width + 1e-9, "the text stays inside the stroke");

test("a label frame grows evenly to hold text painted wider than planned", () => {
  const text = { width: 130 };
  const frame = labelFrame(box, text, { bounds, stroke });
  holds(frame, text);
  assert.equal(frame.scale, 1);
  assert.equal(frame.x + frame.width / 2, 450);
  assert.deepEqual(labelFrame(box, { width: 60 }, { bounds, stroke }), { x: 400, width: 100, scale: 1 });
});

test("a label frame grows away from a card and ignores cards on other rows", () => {
  const text = { width: 130 };
  const card = { x: 503, y: 50, width: 200, height: 100 };
  const frame = labelFrame(box, text, { bounds, stroke, obstacles: [card, { x: 0, y: 200, width: 399, height: 90 }] });
  holds(frame, text);
  assert.equal(frame.scale, 1);
  assert(frame.x + frame.width + stroke / 2 <= card.x);
});

test("text shrinks only when its frame has no room left, and the frame stays in the drawing", () => {
  const text = { width: 130 };
  const edge = { ...box, x: 5 };
  const frame = labelFrame(edge, text, { bounds, stroke, obstacles: [{ x: 110, y: 50, width: 200, height: 100 }] });
  holds(frame, text);
  assert(frame.scale < 1);
  assert(frame.x >= bounds.x && frame.x + frame.width <= 110);
});

const images = { imageBaseDir: fileURLToPath(new URL("../example/", import.meta.url)) };
const roles = ["kicker", "title", "body", "footer"];
const numbers = text => text.match(/-?[\d.]+/g).map(Number);

/** Boxes and type sizes of the folded zones, as painted in one variant of the page. */
async function foldedZones(input, variant) {
  const html = await build(input, images);
  const drawing = html.split(`data-variant="${variant}"`)[1].split("data-drawing-error")[0];
  return drawing.split('data-scene-kind="zone"').slice(1).map(zone => ({
    box: numbers(zone.match(/<rect x="1" y="1" (width="[^"]+" height="[^"]+")/)[1]),
    at: numbers(zone.match(/transform="translate\(([^)]+)\)"/)[1]),
    sizes: roles.flatMap(role => {
      const tag = zone.match(new RegExp(`<text[^>]*st-diagramCard-${role}[^>]*>`))?.[0];
      return tag ? [Number(tag.match(/font-size="([\d.]+)/)[1])] : [];
    }),
    words: [...zone.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, text]) => text).join(" "),
  }));
}

const same = ["Shed", "Barn", "Shed", "Barn"];
const mixed = ["Shed", "Greenhouse workshop", "Barn", "Greenhouse storeroom"];

for (const variant of ["wide", "phone"]) {
  test(`folded zones share their type sizes and keep their boxes, two across, in the ${variant} drawing`, async () => {
    const plain = await foldedZones(foldedFamily(same), variant);
    const family = await foldedZones(foldedFamily(mixed), variant);
    assert.equal(family.length, 4);
    if (variant === "wide") for (const zone of plain) assert.deepEqual(zone.sizes, [22, 32, 24, 24], "titles on one line keep the normal type");
    for (const [index, zone] of family.entries()) {
      if (variant === "wide") {
        assert.deepEqual(zone.sizes, [18, 24, 20, 18], "a title on two lines brings the family to the compact type");
        assert.equal(zone.words, `Store ${mixed[index]} Pots, seeds and hand tools 2 tools`);
      } else {
        assert.equal(zone.sizes.length, 2);
        assert.deepEqual(zone.sizes, plain[index].sizes);
        assert.equal(zone.words, `Store ${mixed[index]}`);
      }
      assert.deepEqual(zone.box, [458, 198]);
      assert.deepEqual(zone.at, plain[index].at);
    }
    const columns = [...new Set(family.map(zone => zone.at[0]))];
    const rows = [...new Set(family.map(zone => zone.at[1]))];
    assert.deepEqual([columns.length, rows.length], [2, 2]);
    assert(columns[1] - columns[0] >= 460 && rows[1] - rows[0] >= 200, "the cards do not touch");
  });
}

test("check names the card whose text does not fit the shared box", async () => {
  const input = foldedFamily(["Shed", "Barn"]);
  const extension = input.root.document.context.visuals[0].scene.extensions[0];
  const stored = JSON.parse(extension.source);
  stored.entities["entity:leaf1"].text = { title: "Seed barn", body: "A very long description ".repeat(12) };
  extension.source = JSON.stringify(stored);
  extension.contentHash = hashContent(extension.source);
  const { ok, refusals } = await check(input);
  assert.equal(ok, false);
  assert.match(refusals[0].message, /card-text-overflow: Shorten the text of the card "Seed barn"/);
});
