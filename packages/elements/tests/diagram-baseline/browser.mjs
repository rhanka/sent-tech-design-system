#!/usr/bin/env node
/**
 * Diagram baseline in a real Chromium: geometry, text, computed colours, events and pixels.
 *
 *   CHROME_BIN=... node packages/elements/tests/diagram-baseline/browser.mjs [--host svelte|vue|vue-numbered]
 *   ... --capture <dir>        write the digests instead of comparing (reference commit only)
 *   ... --shots <dir>          keep the screenshots
 *   ... --dump <dir>           write the full text behind each digest, to diff two worktrees
 *   ... --only <text>          scenes whose id contains the text
 *
 * The digests depend on the browser build and on the installed fonts, so the reference records
 * both. On another machine, capture the reference commit first, then compare against that
 * directory with --reference <dir>. One file per host: hosts can run in parallel processes.
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
import puppeteer from "puppeteer-core";
import { build } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const { values: args } = parseArgs({ options: {
  host: { type: "string", multiple: true }, capture: { type: "string" }, reference: { type: "string" },
  shots: { type: "string" }, dump: { type: "string" }, only: { type: "string" }, dist: { type: "string" }, "skip-build": { type: "boolean" },
} });
const hosts = args.host ?? ["svelte", "vue", "vue-numbered"];
const dist = resolve(args.dist ?? "tmp/diagram-baseline-dist");
/**
 * Two outcomes of a race the reference commit already has: when a click or Enter folds a Vue card,
 * the `select` of the same event reaches the card that replaces it, or not, from one run to the
 * next. A different interaction is therefore replayed, up to four times, on the Vue hosts. The pairs
 * are the scenes whose recorded outcome is the rare one; the reference commit produced both digests.
 */
const RACES = [
  ["interaction r7-contract/compact", "09a2f9748454aad49e31f71e", "de177decfab6ac30fbc0092d"],
  ["interaction r7-contract/request", "a8e096bea1641448e2e01dce", "eda4732e41af43bfd1866751"],
];
const sameRace = (host, key, ...values) => host !== "svelte" && RACES.some(([name, ...pair]) => name === key && values.every((value) => pair.includes(value)));
const WIDTHS = [[1440, 900], [412, 915], [390, 844]];
/** One scene per drawing rule: tones, nested zones, legends, folds, every ArchiMate silhouette and relation. */
const SHOTS = [
  "r7-contract/governance", "r7-contract/lab", "r7-contract/emphasis", "first-paint/r7-category-tone", "first-paint/r7-authored-legend", "first-paint/numbered-flows",
  "archimate-sheet/organization", "archimate-sheet/crossLayer", "archimate-loan/vp-23", "archimate-loan/vp-39", "archimate-loan/vp-40",
  "archimate/notation-sheet", "archimate/relation-sheet", "archimate/relation-fan",
  "erd/core-4", "process/stages-6", "state/example",
];

if (!args["skip-build"]) await build({
  configFile: false, envFile: false, root: here, logLevel: "error", plugins: [svelte(), vue()],
  resolve: { dedupe: ["svelte", "vue"] },
  build: { outDir: dist, emptyOutDir: true, minify: false, rollupOptions: { input: join(here, "page.html") } },
  define: { __VUE_OPTIONS_API__: true, __VUE_PROD_DEVTOOLS__: false, __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false },
});

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((request, response) => {
  try {
    const path = new URL(request.url, "http://localhost").pathname;
    const body = readFileSync(join(dist, path));
    response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN, headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text"],
});
const failures = [];
const sha = (content) => createHash("sha256").update(content).digest("hex").slice(0, 24);
const fileOf = (key) => key.replace(/[^\w.@-]+/g, "_");
const keep = (dir, name, content) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, name), content); };
let failed = false;
try {
  for (const host of hosts) {
    const digests = {};
    const expected = args.capture === undefined && args.dump === undefined ? referenceOf(host).digests : undefined;
    let environment;
    const page = await browser.newPage();
    page.setDefaultTimeout(120_000);
    page.setDefaultNavigationTimeout(120_000);
    page.on("pageerror", (error) => failures.push(`${host}: ${error}`));
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }, { name: "prefers-color-scheme", value: "light" }]);
    await page.exposeFunction("pressEnter", () => page.keyboard.press("Enter"));
    for (const [width, height] of WIDTHS) {
      if (host === "vue-numbered" && width !== 1440) continue;
      await page.setViewport({ width, height, deviceScaleFactor: 1 });
      await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
      await page.waitForFunction(() => window.baseline !== undefined);
      environment ??= { chrome: (await browser.version()), fonts: await page.evaluate(() => window.baseline.fontProbe()) };
      const ids = (await page.evaluate(() => window.baseline.scenes)).filter((id) => args.only === undefined || id.includes(args.only));
      for (const id of ids) {
        for (const state of await page.evaluate((...a) => window.baseline.states(...a), id, width)) {
          const key = `${id} ${state}@${width}`;
          const run = (...a) => page.evaluate((...b) => window.baseline.capture(...b), host, id, state, width, ...a);
          const result = await run(args.dump !== undefined);
          digests[key] = args.dump === undefined ? result : sha(result);
          if (args.dump !== undefined) keep(args.dump, `${fileOf(`${host} ${key}`)}.txt`, result);
          if (!SHOTS.includes(id) || width === 390 || host === "vue-numbered") continue;
          for (const mode of ["light", "dark"]) {
            await page.evaluate((value) => { document.documentElement.dataset.colorMode = value; return window.baseline.settle(); }, mode);
            const png = await (await page.$("#app")).screenshot({ type: "png" });
            digests[`pixels ${key} ${mode}`] = sha(png);
            if (args.shots !== undefined) keep(args.shots, `${fileOf(`${host} ${key} ${mode}`)}.png`, png);
          }
          await page.evaluate(() => { delete document.documentElement.dataset.colorMode; return window.baseline.settle(); });
        }
        if (width !== 1440) continue;
        const key = `interaction ${id}`;
        const interact = () => page.evaluate((h, i, d) => window.baseline.interact(h, i, window.pressEnter, d), host, id, args.dump !== undefined);
        let result = await interact();
        for (let replay = 0; expected !== undefined && host !== "svelte" && replay < 4 && result !== expected[key] && !sameRace(host, key, result, expected[key]); replay += 1) result = await interact();
        digests[key] = args.dump === undefined ? result : sha(result);
        if (args.dump !== undefined) keep(args.dump, `${fileOf(`interaction ${host} ${id}`)}.txt`, result);
      }
    }
    await page.close();
    report(host, environment, digests);
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length > 0) console.error(failures.join("\n"));
process.exit(failures.length > 0 || failed ? 1 : 0);

function referenceOf(host) {
  return JSON.parse(readFileSync(join(args.reference ?? join(here, "digests"), `chromium-${host}.json`), "utf8"));
}

function report(host, environment, digests) {
  const count = Object.keys(digests).length;
  if (args.capture !== undefined) {
    const sorted = Object.fromEntries(Object.entries(digests).sort(([a], [b]) => a < b ? -1 : 1));
    keep(args.capture, `chromium-${host}.json`, `${JSON.stringify({ environment, digests: sorted }, null, 1)}\n`);
    console.log(`${host}: captured ${count} drawings`);
    return;
  }
  const reference = referenceOf(host);
  if (JSON.stringify(reference.environment) !== JSON.stringify(environment)) {
    failures.push(`${host}: not comparable, the reference was captured with ${JSON.stringify(reference.environment)}, this run uses ${JSON.stringify(environment)}`);
    return;
  }
  const missing = Object.keys(reference.digests).filter((key) => (args.only === undefined || key.includes(args.only)) && digests[key] === undefined);
  const changed = Object.keys(digests).filter((key) => digests[key] !== reference.digests[key] && !sameRace(host, key, digests[key], reference.digests[key]));
  for (const key of changed) console.error(`changed  ${host} ${key}`);
  for (const key of missing) console.error(`missing  ${host} ${key}`);
  console.log(`${host}: ${count - changed.length} of ${count} drawings identical, ${missing.length} missing`);
  failed ||= changed.length + missing.length > 0;
}
