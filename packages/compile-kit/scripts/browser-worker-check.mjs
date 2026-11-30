// Installed-browser worker check: runs the frozen vectors and the admission
// corpus through a real module worker. No thresholds here; the dedicated
// sampler enforces the owner bounds.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");

const MIME = { ".js": "text/javascript", ".json": "application/json" };

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;
    if (path === "/") {
      res.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><meta charset="utf8"><title>check</title>`);
      return;
    }
    const data = await readFile(join(dist, path.replace(/^\//, "")));
    res.writeHead(200, { "Content-Type": MIME[path.slice(path.lastIndexOf("."))] ?? "application/octet-stream" }).end(data);
  } catch {
    res.writeHead(404).end("no");
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const SHELL_1243 = "/home/antoinefa/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell";
const { existsSync } = await import("node:fs");
const browser = await chromium.launch(existsSync(SHELL_1243) ? { executablePath: SHELL_1243, args: ["--no-sandbox"] } : { args: ["--no-sandbox"] });
const page = await browser.newPage();
const failures = [];
page.on("pageerror", (error) => failures.push(String(error)));

await page.goto(`http://127.0.0.1:${port}/`);

const report = await page.evaluate(async (origin) => {
  const results = [];
  const check = (name, ok, detail = "") => results.push({ name, ok, detail });
  const mod = await import(`${origin}/index.js`);
  const fromHex = (s) => Uint8Array.from(s.match(/../g).map((b) => parseInt(b, 16)));

  const sd1 = await mod.sourceDigestOf("export default 1\n");
  check("codec sourceDigest LF", sd1 === "7f91f377ddf291164013ac18d6e2098b2a9f02bacc02cfb6fc191cc205474858", sd1);
  const key = await mod.inputKeyOf({
    allowListDigest: "11".repeat(32),
    format: "htm",
    kitDigest: "22".repeat(32),
    profileId: "preact-htm.v1",
    runtimePackDigest: "33".repeat(32),
    sourceDigest: sd1,
    target: "client",
    typeBundleDigest: "44".repeat(32),
  });
  check("codec inputKey", key === "a75401a7c8a051a779b30a38b16af0f51dbb03bef6a3f1918d4a647a9716b38b", key);
  const framed = mod.frameFiles([["main.mjs", fromHex("410a")]]);
  check(
    "codec frame",
    [...framed].map((b) => b.toString(16).padStart(2, "0")).join("") === "00000001000000086d61696e2e6d6a730000000000000002410a",
  );
  check("codec frame hash", (await mod.sha256Hex(framed)) === "b15d586e7a007712a1ba6d074da718eb6962303b1bfe3f839db4b916645a8eab");

  const callWorker = (worker, id, message) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`worker timeout id ${id}`)), 10000);
      const listener = (event) => {
        if (event.data?.id === id) {
          clearTimeout(timer);
          worker.removeEventListener("message", listener);
          resolve(event.data);
        }
      };
      worker.addEventListener("message", listener);
      worker.postMessage(message);
    });

  const worker = new Worker(`${origin}/worker.js`, { type: "module" });
  try {
    const ok = await callWorker(worker, 1, { v: 1, id: 1, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    check("worker ok + id echo", ok?.id === 1 && ok?.result?.status === "ok", JSON.stringify(ok?.result?.status));
    const refused = await callWorker(worker, 2, { v: 1, id: 2, op: "compile", request: { source: "export default 1\n", profileId: "svelte-runes.v1" } });
    check("worker profile-unavailable", refused?.result?.code === "profile-unavailable", refused?.result?.code);
    const bad = await callWorker(worker, 3, { v: 1, id: 3, op: "compile", request: { source: "export default 1\n", profileId: "nope" } });
    check("worker profile-unknown", bad?.result?.code === "profile-unknown", bad?.result?.code);
  } finally {
    worker.terminate();
  }
  return results;
}, `http://127.0.0.1:${port}`);

await browser.close();
server.close();

let failed = 0;
for (const row of report) {
  console.log(`${row.ok ? "ok" : "FAIL"} browser/${row.name}${row.detail && !row.ok ? ` :: ${row.detail}` : ""}`);
  if (!row.ok) failed += 1;
}
if (failures.length > 0 || failed > 0) {
  for (const f of failures) console.error(`pageerror: ${f}`);
  process.exit(1);
}
console.log("browser worker check passed");
