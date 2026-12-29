import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { atlases, slashLabel } from "./atlas-label-fixtures.mjs";

const dir = resolve(process.argv[2]);
await mkdir(dir, { recursive: true });
const source = process.argv[3] === "--source";
const api = source ? undefined : await import(process.argv[3]
  ? pathToFileURL(resolve(process.argv[3]))
  : "../../../../tools/skills/decision-dossier/assemble.mjs");
const tokens = text => (text.match(/[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu) ?? []).join(" ");
const figure = ".st-diagramSceneFigure";
const label = "[data-scene-label]";
const failures = [];
const measurements = {};
const widths = [320, 360, 390, 393, 412, 480, 481, 600, 768, 900, 1024, 1440];
// Painted shaft lengths in world units, from origin/main a5d73d2f1.
const reference = JSON.parse(await readFile(new URL("atlas-label-arrow-lengths.json", import.meta.url), "utf8"));
// Crowded fixed routes use a bounded fallback after exhausting clear nearby seats.
const fallbacks = JSON.parse(await readFile(new URL("atlas-label-fallbacks.json", import.meta.url), "utf8"));
const usedFallbacks = new Set();
// The browser can shift the fitted origin and quantized zoom by subpixels.
const placementTolerance = 0.1;
function checkArrowLengths(key, actual) {
  const baseline = reference[key];
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(baseline).sort(), key + " arrows");
  for (const [id, length] of Object.entries(actual)) {
    if (length > 1.25 * baseline[id] + 0.01) {
      failures.push(key + " " + id + ": arrow length " + length + " exceeds 1.25 × " + baseline[id]);
    }
  }
}
function checkPlacement(key, result) {
  for (const issue of result.issues) {
    const known = fallbacks[key]?.[issue.id];
    const measured = result.labels.find(pill => pill.id === issue.id);
    if (known?.reasons.includes(issue.reason)) usedFallbacks.add(key + "/" + issue.id);
    if (!known?.reasons.includes(issue.reason) || measured.leaderLength > known.leaderLength + placementTolerance
      || measured.distance > known.distance + placementTolerance) {
      failures.push(key + " " + issue.text + ": " + issue.reason
        + ` (gap ${measured.distance.toFixed(2)} px, leader ${measured.leaderLength.toFixed(2)} px`
        + (known ? `, limits ${known.distance} and ${known.leaderLength} px)` : ")"));
    }
  }
}
let server;
let browser;
try {
  if (source) {
    const { createServer } = await import("vite");
    const { svelte } = await import("@sveltejs/vite-plugin-svelte");
    const canvas = new URL("../../", import.meta.url);
    const manifest = JSON.parse(await readFile(new URL("package.json", canvas), "utf8"));
    const alias = Object.entries(manifest.exports).flatMap(([key, target]) => target.import
      ? [{
          find: new RegExp("^" + manifest.name + key.slice(1).replaceAll("/", "\/") + "$"),
          replacement: fileURLToPath(new URL(target.import.replace("./dist/", "src/").replace(/\.js$/, ".ts"), canvas)),
        }]
      : []);
    server = await createServer({
      resolve: { alias },
      root: fileURLToPath(new URL("../../../../", import.meta.url)),
      configFile: false,
      cacheDir: resolve(dir, "vite-cache"),
      envDir: false,
      plugins: [svelte({ configFile: false })],
      optimizeDeps: { noDiscovery: true },
      server: { host: "127.0.0.1", port: 0, watch: null },
    });
    await server.listen();
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ["--no-sandbox"],
  });

  const page = await browser.newPage({ offline: !source, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const waitForLayout = () => page.locator(figure + '-viewport[aria-busy="false"]').waitFor();
  const inspect = (fitted = true, allowSubpixel = false, checkBankShafts = false) => page.locator(figure).evaluate((fig, { fitted, allowSubpixel, checkBankShafts }) => {
    const rect = el => el.getBoundingClientRect().toJSON();
    const takeRects = selector => [...fig.querySelectorAll(selector)].map(rect);
    const viewport = rect(fig.querySelector(".st-diagramSceneFigure-viewport"));
    const cards = takeRects('[data-scene-kind="card"], [data-scene-kind="zone"]:has([data-collapsed="true"])');
    const blockers = [...cards, ...takeRects('[data-head-for]')];
    const narrowest = Math.min(...cards.map(box => box.width));
    const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.25
      && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.25;
    const shafts = [...fig.querySelectorAll("path[data-scene-edge]")];
    const list = [...fig.querySelectorAll("[data-scene-label]")].map(el => ({
      id: el.dataset.sceneLabel,
      lines: [...el.querySelectorAll(":scope > span")].map(span => span.textContent),
      box: el.style.cssText,
      rect: rect(el),
      spans: [...el.querySelectorAll(":scope > span")].map(rect),
      wrap: getComputedStyle(el).overflowWrap,
      whiteSpace: getComputedStyle(el).whiteSpace,
      onRoute: el.hasAttribute("data-on-route"),
      repaired: el.hasAttribute("data-repaired-label"),
      distance: 0,
      leaderLength: 0,
    }));
    const issues = list.flatMap(({ id, rect, spans, onRoute, repaired, lines }, index) => {
      const result = [];
      const zoom = Number(fig.dataset.zoom);
      if (spans.some(span => span.width + 8 * zoom > rect.width + 0.25)) result.push("missing label padding");
      if (!onRoute && lines.length) {
        const leader = fig.querySelector('[data-scene-leader="' + CSS.escape(id) + '"]');
        const shaft = fig.querySelector('[data-scene-edge="' + CSS.escape(id) + '"]');
        if (!shaft) result.push("label detached from its arrow");
        else {
          const point = (path, offset) => path.getPointAtLength(offset).matrixTransform(path.getScreenCTM());
          const length = shaft.getTotalLength();
          const steps = Math.max(1, Math.ceil(length * zoom));
          const shaftPoints = Array.from({ length: steps + 1 }, (_, step) => point(shaft, length * step / steps));
          const gap = Math.min(...shaftPoints.map(sample => Math.hypot(
            Math.max(rect.left - sample.x, 0, sample.x - rect.right),
            Math.max(rect.top - sample.y, 0, sample.y - rect.bottom),
          )));
          list[index].distance = gap;
          if (!leader || Number(getComputedStyle(leader).opacity) === 0) {
            if (!(gap < 1 && (repaired || (allowSubpixel && lines.join(" ") === "puis")))) {
              result.push("label detached from its arrow");
            }
          } else {
            const start = point(leader, 0), end = point(leader, leader.getTotalLength());
            const reachesShaft = shaftPoints.some(sample => Math.hypot(sample.x - start.x, sample.y - start.y) <= 1);
            if (fitted && gap > 5) result.push("label more than 5 CSS px from its shaft");
            const leaderLength = leader.getTotalLength();
            list[index].leaderLength = leaderLength * zoom;
            const segments = Math.max(2, Math.ceil(leaderLength * zoom / 0.4));
            const interior = Array.from({ length: segments }, (_, step) =>
              point(leader, leaderLength * (step + 0.5) / segments));
            if (Math.abs(leaderLength * zoom - Math.hypot(start.x - end.x, start.y - end.y)) > 0.25) {
              result.push("leader is not straight");
            }
            if (fitted && leaderLength * zoom > 5.25) result.push("leader longer than 5 CSS px");
            if ([...blockers, ...list.filter(other => other.id !== id).map(other => other.rect)].some(box =>
              interior.some(sample => sample.x > box.left && sample.x < box.right && sample.y > box.top && sample.y < box.bottom))) {
              result.push("leader overlaps a card, head or label");
            }
            if (shafts.some(other => {
              if (other === shaft) return false;
              const inverse = other.getScreenCTM().inverse();
              return Array.from({ length: segments }, (_, step) => point(leader, leaderLength * (step + 1) / segments))
                .some(sample => other.isPointInStroke(sample.matrixTransform(inverse)));
            })) result.push("leader overlaps another shaft");
            const reachesLabel = end.x >= rect.left - 1 && end.x <= rect.right + 1
              && end.y >= rect.top - 1 && end.y <= rect.bottom + 1;
            if (!reachesShaft || !reachesLabel) result.push("invalid label leader");
          }
        }
      }
      if ([...blockers, ...list.slice(0, index).map(label => label.rect)].some(box => overlaps(rect, box))) result.push("label overlap");
      if (checkBankShafts && onRoute && ["cible", "recadre"].includes(lines.join(" "))) {
        const contains = point => point.x > rect.left && point.x < rect.right
          && point.y > rect.top && point.y < rect.bottom;
        for (const shaft of shafts) {
          const length = shaft.getTotalLength();
          const steps = Math.max(1, Math.ceil(length * zoom * 2));
          const covered = Array.from({ length: steps + 1 }, (_, i) =>
            contains(shaft.getPointAtLength(length * i / steps).matrixTransform(shaft.getScreenCTM())));
          if (shaft.dataset.sceneEdge === id) {
            const hidden = covered.filter(Boolean).length;
            if (!hidden || hidden > steps / 2 || covered[0] || covered.at(-1)) {
              result.push("on-shaft label must leave ink visible on both sides");
            }
          } else if (covered.includes(true)) result.push("on-shaft label covers another shaft");
        }
      }
      if (fitted && (rect.x < viewport.x - 1 || rect.right > viewport.right + 1
        || rect.y < viewport.y - 1 || rect.bottom > viewport.bottom + 1)) result.push("label outside fitted drawing");
      if (lines.length === 1 && /\s|[·/_.-](?=\S)/u.test(lines[0]) && rect.width > 1.2 * narrowest + 0.25) {
        result.push("breakable label wider than 1.2 cards");
      }
      return result.map(reason => ({ id, text: lines.join(" "), reason }));
    });
    return {
      labels: list,
      zoom: Number(fig.dataset.zoom),
      nodes: [...fig.querySelectorAll("[data-scene-occurrence]")].map(el => [el.dataset.sceneOccurrence, el.style.cssText]),
      routes: [...fig.querySelectorAll("svg path[data-scene-edge]")].map(el => el.getAttribute("d")),
      lengths: Object.fromEntries(shafts.map(path => [path.dataset.sceneEdge, path.getTotalLength()])),
      issues,
    };
  }, { fitted, allowSubpixel, checkBankShafts });
  page.on("pageerror", error => console.error(error));
  page.on("console", message => { if (message.type() === "error") console.error(message.text()); });
  for (const name of ["small", "banks", "slash", "leaders"]) {
    const { document, labels } = atlases[name];
    const file = resolve(dir, name + ".html");
    if (api) await writeFile(file, api.build(document));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const url = server
        ? `http://127.0.0.1:${server.httpServer.address().port}/packages/diagram-canvas/tests/browser/atlas-label-host.html?case=${name}`
        : pathToFileURL(file).href;
      await page.emulateMedia({ colorScheme: name === "banks" && width === 390 ? "dark" : "light" });
      await page.goto(url);
      try {
        await page.locator(figure + '[data-view-all="true"]').waitFor();
        await page.locator(label).first().waitFor();
      } catch (error) {
        console.error(name, width, url, (await page.locator("body").innerText()).slice(0, 500));
        throw error;
      }
      await page.evaluate(async () => { await document.fonts.ready; });
      await waitForLayout();
      const key = name + "-" + width;
      const allowSubpixel = name === "small" && width <= 393;
      const result = await inspect(true, allowSubpixel, name === "banks" && width === 360);
      measurements[key] = result;
      checkArrowLengths(key, result.lengths);
      const onShaft = name === "small" ? ["puis"] : [];
      for (const text of onShaft) {
        const matches = result.labels.filter(pill => pill.lines.join(" ") === text);
        if (matches.length === 0 || matches.some(pill => !pill.onRoute
          && !(allowSubpixel && pill.distance < 1 && pill.leaderLength === 0))) {
          failures.push(name + " " + width + ": " + text + " must sit on its shaft or within 1 px without a leader at narrow widths");
        }
      }
      const expected = labels.map(tokens).sort();
      const actual = result.labels.map(x => tokens(x.lines.join(" "))).sort();
      if (process.env.ATLAS_CAPTURES && [320, 360, 390, 900, 1440].includes(width)) {
        await page.locator(figure).screenshot({ path: resolve(dir, name + "-" + width + ".png") });
      }
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        failures.push(name + " " + width + " @ " + result.zoom + ": " + actual.join(" | "));
      }
      checkPlacement(key, result);
      if (width === 360) {
        await page.locator(figure + "-fullscreen").first().click();
        await page.locator(figure + "[data-fullscreen]").waitFor();
        const zoomIn = page.locator(figure + "-controls button:nth-child(3)");
        for (let step = 0; step < 16 && await zoomIn.isEnabled(); step++) {
          await zoomIn.click();
          await waitForLayout();
        }
        assert.equal(await page.locator(figure).getAttribute("data-zoom-readout"), "100");
        const fullscreen = await inspect(false);
        checkArrowLengths(name + "-fullscreen", fullscreen.lengths);
        assert.deepEqual(fullscreen.labels.map(pill => tokens(pill.lines.join(" "))).sort(), expected);
        measurements[name + "-fullscreen"] = fullscreen;
        checkPlacement(name + "-fullscreen", fullscreen);
        await page.locator(figure + "-fullscreen").first().click();
      }
      if (name === "banks" || name === "slash") {
        await page.getByRole("button", { name: "Tout replier", exact: true }).click();
        const rows = page.locator("[data-bundle-relation] > div");
        await rows.first().waitFor();
        await waitForLayout();
        const rowLines = await rows.evaluateAll(rows => rows.map(row =>
          [...row.querySelectorAll("span")].map(span => span.textContent).join(" ")));
        assert.deepEqual(rowLines.map(tokens).sort(),
          (name === "banks" ? ["cible", "compare", "propose", "recadre"] : ["Confirme le relevé", slashLabel]).map(tokens).sort());
        const folded = await inspect();
        checkArrowLengths(name + "-" + width + "-folded", folded.lengths);
        measurements[name + "-" + width + "-folded"] = folded;
        checkPlacement(key + "-folded", folded);
      }
    }
  }
  assert.deepEqual(measurements["small-360"].routes, measurements["small-1440"].routes);
  for (const [key, entries] of Object.entries(fallbacks)) {
    for (const id of Object.keys(entries)) {
      if (!usedFallbacks.has(key + "/" + id)) failures.push(key + " " + id + ": unused placement exception");
    }
  }
} finally {
  await writeFile(resolve(dir, "measurements.json"), JSON.stringify(measurements, null, 2));
  await browser?.close();
  await server?.close();
}
assert.deepEqual(failures, []);
