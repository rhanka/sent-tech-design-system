// After running browser.mjs in editor mode for each library, compare the
// actual DOM focus, selection, controls, camera and SVG as well as the model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const [out, ...requested] = process.argv.slice(2);
const hosts = ["svelte", "react", "preact", "vue", "angular"];
if (requested[0] === "--gestures") {
  const { editorGestureParity } = await import("./editor-browser.mjs");
  const selected = process.env.EDITOR_HOSTS?.split(",") ?? hosts;
  assert(selected.every(host => hosts.includes(host)), "unknown DiagramView host");
  await editorGestureParity(selected, out, requested.length > 1 ? requested.slice(1).map(Number) : undefined);
} else {
const widths = requested.length ? requested : [1440, 1024, 390, 320];
let steps = 0;
for (const width of widths) for (const locale of ["en", "fr"]) for (const theme of ["light", "dark"]) {
  const file = [width, locale, theme, "frames.json"].join("-");
  const read = name => JSON.parse(readFileSync(resolve(out, name, file), "utf8"));
  const reference = read(hosts[0]);
  assert.equal(reference.length, 21);
  for (const name of hosts.slice(1)) {
    const frames = read(name);
    assert.equal(frames.length, reference.length);
    for (const [step, frame] of frames.entries()) {
      assert.deepEqual(frame, reference[step], [name, file, step].join(" "));
    }
  }
  steps += reference.length;
}
console.log(steps, "frames matched across all five hosts");
}
