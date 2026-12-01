// Installed-browser worker check: runs the frozen byte vectors and the
// admission corpus through a real module worker. Codec vectors run inside a
// dedicated worker thread (not in the page); admission and limit checks run
// through the v1 compile worker. No thresholds here; the dedicated sampler
// enforces the owner bounds.

import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { resolveChromiumExecutable } from "./resolve-chromium.mjs";

const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const dist = join(root, "dist");
const fixturesDir = join(root, "fixtures", "preact-htm.v1");

const MIME = { ".js": "text/javascript", ".json": "application/json", ".mjs": "text/javascript" };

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

const executablePath = resolveChromiumExecutable();
if (executablePath !== undefined) console.log(`chromium: ${executablePath}`);
const browser = await chromium.launch({ ...(executablePath === undefined ? {} : { executablePath }), args: ["--no-sandbox"] });
const page = await browser.newPage();
const failures = [];
page.on("pageerror", (error) => failures.push(String(error)));

await page.goto(`http://127.0.0.1:${port}/`);

const head = 'import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n';
const probes = [
  ["probe svg factory", `${head}export default function Island() { return h("circle", { cx: 5 }); }`, "svg-hand-drawn-not-allowed"],
  ["probe second dynamic tag", `${head}import { Badge } from "@sentropic/design-system-preact";\nexport default function Island(props) { return html\`<div><\${Badge}>x<//><\${props.tag}>y<//></div>\`; }`, "import-not-allowed"],
  ["probe eval alias", `${head}export default function Island() { const e = eval; return html\`<div>\${e("1")}</div>\`; }`, "eval-not-allowed"],
  ["probe Function alias", `${head}export default function Island() { const F = Function; return html\`<div>\${F("return 1")()}</div>\`; }`, "eval-not-allowed"],
  ["probe computed sink", `${head}export default function Island() { const el = document.createElement("div"); el["inner" + "HTML"] = "x"; return html\`<div></div>\`; }`, "svg-hand-drawn-not-allowed"],
  ["probe script template", `${head}export default function Island() { return html\`<div><script>alert(1)<\/script></div>\`; }`, "svg-hand-drawn-not-allowed"],
  ["probe iframe template", `${head}export default function Island() { return html\`<div><iframe src="https://example.com"></iframe></div>\`; }`, "svg-hand-drawn-not-allowed"],
];
const refusedFixtures = [
  "refused-raw-html.mjs",
  "refused-svg.mjs",
  "refused-jsx.mjs",
  "refused-import.mjs",
  "refused-style.mjs",
  "refused-eval.mjs",
  "refused-dynamic-tag.mjs",
  "refused-spread.mjs",
];
const payload = {
  origin: `http://127.0.0.1:${port}`,
  okSources: ["ok-badge.mjs", "ok-kpicard.mjs", "ok-datatable.mjs"].map((name) => [name, readFileSync(join(fixturesDir, name), "utf8")]),
  refusedSources: refusedFixtures.map((name) => [name, readFileSync(join(fixturesDir, name), "utf8")]),
  probes,
  overBytes: `export default 1\n${"//".padEnd(65536, "x")}\n`,
  atLimitBytes: `export default ${"1".padStart(65536 - "export default \n".length, "1")}\n`,
  overImports: `${Array.from({ length: 21 }, (_, n) => `import { h as h${n} } from "preact";`).join("\n")}\nexport default 1\n`,
  overTemplates: `import { h } from "preact";\nimport htm from "htm";\nconst html = htm.bind(h);\n${Array.from({ length: 21 }, (_, n) => `const t${n} = html\`<div></div>\`;`).join("\n")}\nexport default function Island() { return html\`<div></div>\`; }\n`,
};

const report = await page.evaluate(async ({ origin, okSources, refusedSources, probes: probeCases, overBytes, atLimitBytes, overImports, overTemplates }) => {
  const results = [];
  const check = (name, ok, detail = "") => results.push({ name, ok, detail });

  const workerCode = `
    import * as mod from "${origin}/index.js";
    const results = [];
    const check = (name, ok, detail = "") => results.push({ name, ok, detail });
    const fromHex = (s) => Uint8Array.from(s.match(/../g).map((b) => parseInt(b, 16)));
    const base = {
      allowListDigest: "11".repeat(32),
      format: "htm",
      kitDigest: "22".repeat(32),
      profileId: "preact-htm.v1",
      runtimePackDigest: "33".repeat(32),
      target: "client",
      typeBundleDigest: "44".repeat(32),
    };
    const sd1 = await mod.sourceDigestOf("export default 1\\n");
    check("codec sourceDigest LF", sd1 === "7f91f377ddf291164013ac18d6e2098b2a9f02bacc02cfb6fc191cc205474858", sd1);
    const crlf = String.fromCharCode(101, 120, 112, 111, 114, 116, 32, 100, 101, 102, 97, 117, 108, 116, 32, 49, 13, 10);
    const sd2 = await mod.sourceDigestOf(crlf);
    check("codec sourceDigest CRLF", sd2 === "eede6dd1b6f8172640b8a7f67395d0c8e6396530b58ea084b226157aa7d5566c", sd2);
    check("codec inputKey 1", (await mod.inputKeyOf({ ...base, sourceDigest: sd1 })) === "a75401a7c8a051a779b30a38b16af0f51dbb03bef6a3f1918d4a647a9716b38b");
    check("codec inputKey 2", (await mod.inputKeyOf({ ...base, sourceDigest: sd2 })) === "673e61d5b5fc5c1908340e3d070cb884805bd7efb36c0fbfeedb3a888274b722");
    const bom = String.fromCharCode(0xfeff, 0xe9, 0x0d, 0x0a);
    const sd3 = await mod.sourceDigestOf(bom);
    check("codec inputKey 3", (await mod.inputKeyOf({ ...base, sourceDigest: sd3 })) === "f4dae576af1f4fade5be57a50b8325c7f29c9de7c5f5172392124a724880d5f7", sd3);
    let rejected = 0;
    try { await mod.inputKeyOf({ ...base, sourceDigest: sd1, host: "a" }); } catch { rejected += 1; }
    try { await mod.inputKeyOf({ ...base, sourceDigest: sd1, tenant: "t" }); } catch { rejected += 1; }
    try { await mod.inputKeyOf({ ...base, sourceDigest: sd1, filename: "Island.mjs" }); } catch { rejected += 1; }
    check("codec inputKey rejects extras", rejected === 3, String(rejected));
    const empty = mod.frameFiles([]);
    check("codec frame empty", Buffer_fromHex(empty) === "00000000");
    const jsOnly = mod.frameFiles([["main.mjs", fromHex("410a")]]);
    check("codec frame js", Buffer_fromHex(jsOnly) === "00000001000000086d61696e2e6d6a730000000000000002410a");
    check("codec frame js hash", (await mod.sha256Hex(jsOnly)) === "b15d586e7a007712a1ba6d074da718eb6962303b1bfe3f839db4b916645a8eab");
    const bothA = mod.frameFiles([["main.mjs", fromHex("410a")], ["main.css", new Uint8Array(0)]]);
    const bothB = mod.frameFiles([["main.css", new Uint8Array(0)], ["main.mjs", fromHex("410a")]]);
    check("codec frame order-stable", Buffer_fromHex(bothA) === Buffer_fromHex(bothB));
    check("codec frame both hash", (await mod.sha256Hex(bothA)) === "55cc50464e651e5ec6184732b4ebbfa100efdadf5e3d93c16d16203f0e18a80b");
    function Buffer_fromHex(u8) { return [...u8].map((b) => b.toString(16).padStart(2, "0")).join(""); }
    postMessage(results);
  `;
  const codecResults = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("codec worker timeout")), 30000);
    const worker = new Worker(URL.createObjectURL(new Blob([workerCode], { type: "text/javascript" })), { type: "module" });
    worker.addEventListener("message", (event) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(event.data);
    });
    worker.addEventListener("error", (event) => {
      clearTimeout(timer);
      reject(event.error ?? new Error(`codec worker error: ${event.message} @${event.lineno}`));
    });
  });
  for (const row of codecResults) check(`worker/${row.name}`, row.ok, row.detail);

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
    let nextId = 1;
    for (const [name, source] of okSources) {
      const reply = await callWorker(worker, nextId, { v: 1, id: nextId, op: "compile", request: { source, profileId: "preact-htm.v1" } });
      nextId += 1;
      check(`worker admits ${name}`, reply?.result?.status === "ok", reply?.result?.code ?? "");
    }
    const expectedRefusals = {
      "refused-raw-html.mjs": "svg-hand-drawn-not-allowed",
      "refused-svg.mjs": "svg-hand-drawn-not-allowed",
      "refused-jsx.mjs": "syntax-not-erasable",
      "refused-import.mjs": "import-not-allowed",
      "refused-style.mjs": "style-not-allowed",
      "refused-eval.mjs": "eval-not-allowed",
      "refused-dynamic-tag.mjs": "import-not-allowed",
      "refused-spread.mjs": "eval-not-allowed",
    };
    for (const [name, source] of refusedSources) {
      const reply = await callWorker(worker, nextId, { v: 1, id: nextId, op: "compile", request: { source, profileId: "preact-htm.v1" } });
      nextId += 1;
      check(`worker refuses ${name}`, reply?.result?.code === expectedRefusals[name], reply?.result?.code);
    }
    for (const [name, source, code] of probeCases) {
      const reply = await callWorker(worker, nextId, { v: 1, id: nextId, op: "compile", request: { source, profileId: "preact-htm.v1" } });
      nextId += 1;
      check(`worker ${name}`, reply?.result?.code === code, reply?.result?.code);
    }
    const limits = [
      ["worker refuses over-bytes", overBytes, "limit-exceeded"],
      ["worker refuses over-imports", overImports, "limit-exceeded"],
      ["worker refuses over-templates", overTemplates, "limit-exceeded"],
    ];
    for (const [name, source, code] of limits) {
      const reply = await callWorker(worker, nextId, { v: 1, id: nextId, op: "compile", request: { source, profileId: "preact-htm.v1" } });
      nextId += 1;
      check(name, reply?.result?.code === code, reply?.result?.code);
    }
    const atLimit = await callWorker(worker, nextId, { v: 1, id: nextId, op: "compile", request: { source: atLimitBytes, profileId: "preact-htm.v1" } });
    nextId += 1;
    check("worker admits at-limit bytes", atLimit?.result?.status === "ok", atLimit?.result?.code ?? "");
    const dropped = await callWorker(worker, nextId, { v: 2, id: nextId, op: "compile", request: { source: "export default 1\n", profileId: "preact-htm.v1" } });
    check("worker echoes valid id on unknown version", dropped?.id === nextId && dropped?.result?.code === "invalid-request");
    nextId += 1;
  } finally {
    worker.terminate();
  }
  return results;
}, payload);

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
