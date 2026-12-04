/**
 * Chrome click-to-frame guard for both live hosts on the 23-container fixture.
 * Run after building diagram-canvas. CHROME_BIN points at a local Chromium.
 * The first frame budget includes feedback while layout is pending. A second
 * budget covers the frame that actually presents the completed geometry.
 */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const server = await createServer({
  configFile: false, envDir: false,
  root: fileURLToPath(new URL("../../../../", import.meta.url)),
  plugins: [svelte(), vue()],
  optimizeDeps: { noDiscovery: true, include: ["svelte", "svelte/internal/client", "vue", "@lucide/svelte"] },
  server: { host: "127.0.0.1", port: 0 },
});
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, args: ["--no-sandbox"] });
  for (const host of ["svelte", "vue"]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.evaluateOnNewDocument(() => {
      const NativeWorker = Worker;
      const completed = [];
      const started = [];
      window.foldWorkerTrace = { started, completed };
      window.Worker = class extends NativeWorker {
        #jobs = new Map();
        constructor(...args) {
          super(...args);
          this.addEventListener("message", ({ data }) => {
            if (data.kind === "result") completed.push(this.#jobs.get(data.id));
          });
        }
        postMessage(data) {
          if (data.kind === "layout") {
            this.#jobs.set(data.id, data.fold.collapsed.length);
            started.push(data.fold.collapsed.length);
          }
          super.postMessage(data);
        }
      };
    });
    await page.goto(`http://127.0.0.1:${address.port}/packages/diagram-canvas/tests/browser/fold-click.html?host=${host}`);
    try {
      await page.waitForFunction(() => window.foldTest?.layouts > 0, { timeout: 12_000 });
      // The first idle job is the preset. Click a different, uncached state
      // while the preset is still in flight to exercise foreground priority.
      await page.waitForFunction(() => window.foldWorkerTrace.started.includes(17), { timeout: 8_000 });
      const samples = {};
      const zone = '[data-scene-occurrence="occurrence:e.n063"] button[aria-expanded]';
      for (const [button, selector] of [
        ["open", zone], ["folded", "#folded"], ["components", "#components"], ["unfolded", "#unfolded"],
      ]) {
        if (button === "components") {
          await page.waitForFunction(() => window.foldWorkerTrace.completed.some(size => size === 17), { timeout: 10_000 });
        }
        const before = await page.evaluate(() => window.foldWorkerTrace.started.length);
        await page.click(selector);
        await page.waitForFunction(() => window.foldTest.click?.frame !== undefined
          && window.foldTest.click?.feedback !== undefined, { timeout: 8_000 });
        const sample = await page.evaluate(() => ({ ...window.foldTest.click, workerJobs: window.foldWorkerTrace.started.length }));
        if (button === "open") {
          assert.equal(await page.$eval(zone, element => element.getAttribute("aria-expanded")), "true");
        }
        if (button === "open" || button === "unfolded") {
          assert.ok(sample.workerJobs > before, `${host} cold click should request a worker layout`);
        }
        samples[button] = { feedback: Math.round(sample.feedback), frame: Math.round(sample.frame) };
        console.log(host, button, samples[button], `jobs before/after ${before}/${sample.workerJobs}`);
      }
      assert.deepEqual(errors, [], `${host} browser errors`);
      for (const [button, sample] of Object.entries(samples)) {
        assert.ok(sample.feedback <= 100, `${host} ${button} feedback ${sample.feedback} ms`);
        assert.ok(sample.frame < 1000, `${host} ${button} geometry ${sample.frame} ms`);
      }
      assert.ok(samples.components.frame <= 100, `${host} prewarmed preset ${samples.components.frame} ms`);
    } catch (error) {
      throw new Error(`${host}: ${errors.join("; ")}`, { cause: error });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
