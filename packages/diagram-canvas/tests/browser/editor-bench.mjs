// Serve a single page from memory, without a framework, server, installation or build tree.
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { strict as assert } from "node:assert";
import { chromium } from "playwright-core";
import { rolldown } from "rolldown";

const file = path => resolve(import.meta.dirname, path);
const out = resolve(process.argv[2]);
const font = process.env.INTER_FONT ?? createRequire(import.meta.url).resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
const files = new Map([
  ["/", ["text/html", readFileSync(file("editor-bench.html"))]],
  ["/theme.css", ["text/css", readFileSync(file("../../../themes/css/sent-tech.css"))]],
  ["/inter.woff2", ["font/woff2", readFileSync(font)]],
  ["/trace-input.json", ["application/json", readFileSync(file("../editor/trace-input.json"))]],
]);
const bundle = await rolldown({ input: {
  reader: file("../../src/views/host.ts"), serialize: file("../../src/presentation/renderSceneSvg.ts"), trace: file("../editor/trace.ts"),
}, platform: "browser", preserveEntrySignatures: "strict" });
const { output } = await bundle.generate({ format: "es", minify: true });
await bundle.close();
const editor = new Set();
for (const item of output) {
  if (item.type !== "chunk") continue;
  const path = "/" + item.fileName;
  files.set(path, ["text/javascript", item.code]);
  if (item.moduleIds.some(id => id.includes("/editor/"))) editor.add(path);
}
assert(editor.size);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const width of [1440, 390]) for (const [lang, theme] of [["en", "light"], ["fr", "dark"]]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    const requests = [], errors = [];
    page.on("pageerror", error => { console.error(error); errors.push(error); });
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      const asset = files.get(path);
      if (!asset) return route.abort();
      return route.fulfill({ contentType: asset[0], body: asset[1] });
    });
    await page.goto("https://bench.invalid/?lang=" + lang + "&theme=" + theme);
    await page.waitForFunction(() => typeof window.advance === "function", undefined, { timeout: 5000 });
    await page.evaluate(() => document.fonts.ready);
    assert(!requests.some(path => editor.has(path)), "A reader loaded the editor");
    let step = "open", count = 0, first, saved;
    while (step) {
      const drawing = await page.locator("main > svg").evaluate(el => el.outerHTML);
      if (step === "open") first = drawing;
      if (step === "edit") assert.equal(drawing, first);
      if (step === "save") saved = drawing;
      if (step === "reopen") assert.equal(drawing, saved);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: resolve(out, [width, lang, theme, String(++count).padStart(2, "0"), step].join("-") + ".png") });
      step = await page.evaluate(() => window.advance());
    }
    assert.equal(count, 12);
    assert(requests.some(path => editor.has(path)));
    assert.deepEqual(errors, []);
    console.log(browser.version(), width, lang, theme, count, "frames, reader never fetched editor, open/edit and save/reopen matched");
    await page.close();
  }
} finally {
  await browser.close();
}
