import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { hashContent } from "@sentropic/diagram-core";
import example from "../example/greenhouse.json" with { type: "json" };
import nativeDiagram from "./fixtures/native-diagram.json" with { type: "json" };
import { build } from "../index.mjs";
import { labelFrame } from "../renderer/label-frames.js";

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

test("folded cards of one family share their type sizes and keep their boxes", async () => {
  const page = async titles => {
    const visual = structuredClone(nativeDiagram);
    const { scene } = visual;
    scene.entities = {};
    scene.relations = {};
    const entities = {};
    titles.forEach((title, index) => {
      const zone = "entity:zone" + index, leaf = "entity:leaf" + index;
      const entity = (id, type) => ({ id, profile: "generic@2", type, attributes: { name: { kind: "text", value: id } } });
      scene.entities[zone] = entity(zone, "container");
      scene.entities[leaf] = entity(leaf, "node");
      const relation = "relation:holds" + index;
      scene.relations[relation] = { id: relation, profile: "generic@2", type: "contains", attributes: {},
        endpoints: [{ role: "parent", target: zone }, { role: "child", target: leaf }] };
      entities[zone] = { form: "container", text: { kicker: "Store", title, body: "Pots, seeds and hand tools", footer: "2 tools" } };
      entities[leaf] = { form: "card", text: { title: "Tool" } };
    });
    const source = JSON.stringify({ anatomy: "v1", entities });
    scene.extensions = [{ ...scene.extensions[0], source, contentHash: hashContent(source) }];
    visual.collapsed = titles.map((_, index) => "occurrence:e.zone" + index);
    const input = structuredClone(example);
    input.root.document.context.visuals = [visual];
    const html = await build(input, { imageBaseDir: fileURLToPath(new URL("../example/", import.meta.url)) });
    return html.split('data-variant="phone"')[0].split('data-scene-kind="zone"').slice(1).map(card => ({
      box: card.match(/<rect x="1" y="1" width="[^"]+" height="[^"]+"/)[0],
      at: card.match(/transform="translate\([^)]+\)"/)[0],
      sizes: ["kicker", "title", "body", "footer"].map(role =>
        card.match(new RegExp(`<text[^>]*st-diagramCard-${role}[^>]*>`))[0].match(/font-size[=:]\s*"?([\d.]+)/)[1]),
    }));
  };
  const short = "Shed";
  const long = "Greenhouse workshop";
  const same = await page([short, short]);
  const mixed = await page([short, long]);
  assert.equal(mixed.length, 2);
  assert.deepEqual(mixed[0].sizes, mixed[1].sizes);
  assert.notDeepEqual(mixed[0].sizes, same[0].sizes, "the two-line title triggers the compact type");
  assert.equal(mixed[0].box, same[0].box);
  assert.deepEqual(mixed.map(card => card.at), same.map(card => card.at));
});
