import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { build } from "../index.mjs";
import { unpackStates } from "../renderer/fold-states.js";
import { nestedZones } from "./fixtures/nested-zones.mjs";

const page = await build(nestedZones(), { imageBaseDir: fileURLToPath(new URL("../example/", import.meta.url)) });
const { folds, envelope } = JSON.parse(/<script id="dossier-data"[^>]*>([^\n]+)<\/script>/.exec(page)[1]);
const { collapsed: zones, scene } = envelope.root.document.context.visuals.find(visual => visual.id === "garden-sheet");
const nameOf = id => id.slice(id.lastIndexOf(".") + 1).replace(/^entity:/, "");
const inside = new Map(Object.values(scene.relations).filter(relation => relation.type === "groupingContainment").map(({ endpoints }) => {
  const [parent, child] = ["parent", "child"].map(role => nameOf(endpoints.find(end => end.role === role).target));
  return [child, parent];
}));
const subtitles = new Map(Object.entries(JSON.parse(scene.extensions[0].source).entities)
  .flatMap(([id, { text }]) => text.subtitle ? [[nameOf(id), text.subtitle]] : []));

/** The states a page stores: everything folded, everything open, and every single click. */
const drawings = ["wide", "phone"].flatMap(variant => {
  const states = unpackStates(JSON.parse(gunzipSync(Buffer.from(folds[`dossier-drawing-garden-sheet-${variant}`], "base64"))));
  return [...states].map(([key, svg]) => ({ name: `${variant} ${key}`, svg, open: zones.filter((_, index) => key[index] === "0").map(nameOf) }));
});

test("open ArchiMate zones draw their subtitles on wide screens", () => {
  for (const { name, svg, open } of drawings) {
    const shown = [...svg.matchAll(/data-archimate-role="subtitle"[^>]*>([^<]+)</g)].map(match => match[1]);
    assert.deepEqual(shown.toSorted(), name.startsWith("wide") ? open.map(zone => subtitles.get(zone)).toSorted() : [], name);
    // Each fixture grouping has a one-line title and a one-line subtitle.
    // The phone painter removes the subtitle ink but keeps the tab geometry.
    const heights = [...svg.matchAll(/data-archimate-tab="\d+x(\d+)"/g)].map(match => Number(match[1]));
    assert.deepEqual(heights, open.map(() => 76), name);
  }
});

test("a link goes through the frame of a zone only to reach what the zone holds", () => {
  for (const { name, svg, open } of drawings) {
    const frames = [...svg.matchAll(/<g data-scene-occurrence="([^"]+)"[^>]*transform="translate\(([-\d.]+)[ ,]([-\d.]+)\)"/g)].flatMap(({ 1: id, 2: x, 3: y, index }) => {
      if (!open.includes(nameOf(id))) return [];
      const [, width, height] = /<rect width="([\d.]+)" height="([\d.]+)"/.exec(svg.slice(index));
      return [{ zone: nameOf(id), left: +x + 1, top: +y + 1, right: +x + +width - 1, bottom: +y + +height - 1 }];
    });
    assert.equal(frames.length, open.length, name);
    const links = [...svg.matchAll(/<path[^>]*data-scene-edge="([^"]+)"[^>]*>/g)];
    assert(links.length, name);
    for (const [tag, id] of links) {
      const ends = scene.relations["relation:" + nameOf(id)].endpoints.map(end => inside.get(nameOf(end.target)));
      // The corners of the path, without the round of each bend.
      const points = [...(/ d="([^"]+)"/.exec(tag)[1]).matchAll(/[ML]\s*([-\d.]+)[ ,]([-\d.]+)|Q\s*([-\d.]+)[ ,]([-\d.]+)[^A-Z]*/g)]
        .map(match => ({ x: +(match[1] ?? match[3]), y: +(match[2] ?? match[4]) }));
      for (const { zone, left, top, right, bottom } of frames) {
        let crossings = 0;
        let before;
        for (const [index, to] of points.entries()) for (let step = index ? 1 : 100; step <= 100; step++) {
          const from = points[Math.max(0, index - 1)];
          const x = from.x + (to.x - from.x) * step / 100, y = from.y + (to.y - from.y) * step / 100;
          const now = x > left && x < right && y > top && y < bottom;
          if (before !== undefined && now !== before) crossings++;
          before = now;
        }
        const needed = ends.filter(end => end === zone).length === 1 ? 1 : 0;
        assert(crossings <= needed, `${name}: ${id} goes ${crossings} times through the frame of ${zone}`);
      }
    }
  }
});
