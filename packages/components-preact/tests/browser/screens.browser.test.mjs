/**
 * Visual-parity witness of the two Preact screens (PR 447, review r1 P1-2).
 *
 * WHAT IT PROVES
 * The Preact release shipped the DOM of ListReportPage and ObjectPage with no
 * stylesheet, so a consumer received unstyled pages. Both screens now carry the
 * Svelte baseline CSS (packages/components-preact/src/styles.css, composed by
 * scripts/build-styles.mjs, published as ./styles.css). This check renders the
 * two screens from the BUILT Preact package and from the Svelte baseline source
 * in one Chromium (CDP port 9333), at 1440 and 412 CSS px, and compares
 *   - the geometry of the key layout boxes (2 px tolerance) and
 *   - the computed style of those boxes (font size, padding, background),
 * then writes a PNG of every render for the human preview.
 *
 * WHY THE NEGATIVE CONTROL
 * A geometry check that passes is only worth something if it can fail: the same
 * Preact build is served a second time WITHOUT ./styles.css, and the check
 * asserts that this bare render diverges from the Svelte baseline on several
 * keys. That is the difference between proving parity and proving nothing.
 *
 * WHAT IT DOES NOT COVER
 * Only those two screens and the eleven components they render carry CSS today
 * (see the package README). Text rendering depends on the installed fonts, so a
 * geometry tolerance is used rather than pixel equality; the PNGs are there for
 * the human eye, which is what a preview is for.
 *
 * The Chromium is the one already listening on CDP 9333 (the owner's long-lived
 * headless browser): this script opens ONE about:blank target on it, drives it
 * over the page-level protocol and closes it again. It never launches a second
 * browser and never touches the existing pages.
 *
 * Run with:  npm run test:browser   (from packages/components-preact)
 * Env:       CHROME_BIN (used only when nothing listens on 9333),
 *            SMOKE_CDP_PORT (default 9333),
 *            PR447_PREVIEW_DIR (PNG destination)
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = resolve(HERE, "..", "..");
const REPO_ROOT = resolve(PACKAGE_DIR, "..", "..");
const FIXTURES = join(HERE, "fixtures");
const PREVIEW_DIR =
  process.env.PR447_PREVIEW_DIR ?? resolve(REPO_ROOT, "..", "..", "scratchpad", "previews", "pr447");
const THEME_CSS = join(REPO_ROOT, "packages", "themes", "css", "sent-tech.css");
const PORT = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const TOLERANCE = 2;

// Key layout boxes of each screen, measured by selector on both legs.
const KEYS = {
  list: {
    root: ".st-lrp",
    header: ".st-lrp__header",
    appTitle: ".st-lrp__appTitle",
    body: ".st-lrp__body",
    aside: ".st-lrp__aside",
    main: ".st-lrp__main",
    titlebar: ".st-lrp__titlebar",
    pageTitle: ".st-lrp__pageTitle",
    titleActions: ".st-lrp__titleActions",
    toolbar: ".st-lrp__toolbar",
    sidenav: ".st-sidenav",
    dataTable: ".st-dataTable",
  },
  object: {
    root: ".st-op",
    breadcrumb: ".st-breadcrumb",
    header: ".st-op__header",
    titleRow: ".st-op__titleRow",
    title: ".st-op__title",
    actions: ".st-op__actions",
    kpiRow: ".st-op__kpi-row",
    fields: ".st-op__fields",
    dl: ".st-op__dl",
    related: ".st-op__related",
    dataTable: ".st-dataTable",
  },
};

const failures = [];
function fail(label, detail = "") {
  failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
}
function ok(label) {
  console.log(`ok ${label}`);
}

function needBuild() {
  for (const file of ["dist/index.js", "dist/styles.css"]) {
    if (!existsSync(join(PACKAGE_DIR, file))) {
      throw new Error(`packages/components-preact/${file} is missing: run \`npm run build\` first.`);
    }
  }
  if (!existsSync(THEME_CSS)) {
    throw new Error("packages/themes/css/sent-tech.css is missing: it is a checked-in build output.");
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

function serve(roots) {
  const server = http.createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
    for (const [prefix, root] of Object.entries(roots)) {
      if (path !== prefix && !path.startsWith(`${prefix}/`)) continue;
      const relative = path.slice(prefix.length).replace(/^\//, "");
      const file = relative === "" ? join(root, "index.html") : join(root, relative);
      if (!file.startsWith(root) || !existsSync(file)) continue;
      response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      response.end(readFileSync(file));
      return;
    }
    response.writeHead(404, { "content-type": "text/plain" });
    response.end(`no route for ${path}`);
  });
  return new Promise((done) => {
    server.listen(0, "127.0.0.1", () => done({ server, port: server.address().port }));
  });
}

// --- DevTools protocol, page level ----------------------------------------

function httpJson(method, path) {
  return new Promise((done, reject) => {
    const request = http.request({ host: "127.0.0.1", port: PORT, path, method, timeout: 2000 }, (response) => {
      let body = "";
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try {
          done(JSON.parse(body));
        } catch {
          reject(new Error(`${method} ${path} answered ${body.slice(0, 200)}`));
        }
      });
    });
    request.on("error", reject);
    request.on("timeout", () => request.destroy(new Error(`timed out: ${path}`)));
    request.end();
  });
}

async function cdpBrowserAlive() {
  try {
    const version = await httpJson("GET", "/json/version");
    return typeof version.webSocketDebuggerUrl === "string";
  } catch {
    return false;
  }
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    "/snap/bin/chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ].filter(Boolean);
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    for (const entry of readdirSync(cache).filter((name) => name.startsWith("chromium-")).sort().reverse()) {
      for (const tail of ["chrome-linux/chrome", "chrome-linux64/chrome"]) candidates.push(join(cache, entry, tail));
    }
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("No Chromium binary found and nothing listens on the CDP port. Set CHROME_BIN.");
}

async function ensureBrowser(work) {
  if (await cdpBrowserAlive()) {
    console.log(`using the Chromium already listening on CDP ${PORT}`);
    return undefined;
  }
  const executable = findChrome();
  console.log(`starting ${executable} on CDP ${PORT}`);
  const child = spawn(
    executable,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${join(work, "chrome-profile")}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (await cdpBrowserAlive()) return child;
    await new Promise((done) => setTimeout(done, 100));
  }
  child.kill("SIGKILL");
  throw new Error(`Chromium did not open CDP on ${PORT}`);
}

class PageSession {
  static async open() {
    const target = await httpJson("PUT", "/json/new?about:blank");
    const session = new PageSession(target.id);
    await session.connect(target.webSocketDebuggerUrl);
    await session.send("Page.enable");
    await session.send("Runtime.enable");
    return session;
  }

  constructor(targetId) {
    this.targetId = targetId;
    this.nextId = 0;
    this.pending = new Map();
    this.exceptions = [];
  }

  connect(url) {
    return new Promise((done, reject) => {
      const socket = new WebSocket(url);
      this.socket = socket;
      socket.addEventListener("open", () => done());
      socket.addEventListener("error", (event) => reject(new Error(`CDP socket error: ${event?.message ?? "unknown"}`)));
      socket.addEventListener("message", (event) => {
        const message = JSON.parse(String(event.data));
        if (message.id !== undefined) {
          const entry = this.pending.get(message.id);
          this.pending.delete(message.id);
          if (message.error) entry.reject(new Error(`${message.error.message} (${message.error.code})`));
          else entry.resolve(message.result);
          return;
        }
        if (message.method === "Runtime.exceptionThrown") {
          this.exceptions.push(message.params?.exceptionDetails?.exception?.description ?? message.method);
        }
      });
    });
  }

  send(method, params = {}) {
    const id = (this.nextId += 1);
    return new Promise((done, reject) => {
      this.pending.set(id, { resolve: done, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, { awaitPromise = false } = {}) {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
    if (result.exceptionDetails !== undefined) {
      throw new Error(`evaluate failed: ${result.exceptionDetails.exception?.description ?? expression}`);
    }
    return result.result?.value;
  }

  async close() {
    try { this.socket.close(); } catch { /* already closed */ }
    try { await httpJson("GET", `/json/close/${this.targetId}`); } catch { /* already gone */ }
  }
}

// --- Renders and comparison ----------------------------------------------

// Runs inside the page: one measurement per selector, box plus the computed
// style a stylesheet is responsible for.
function measureInPage(keys) {
  const result = {};
  for (const [name, selector] of Object.entries(keys)) {
    const element = document.querySelector(selector);
    if (element === null) {
      result[name] = null;
      continue;
    }
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    result[name] = {
      x: Math.round(box.x * 100) / 100,
      y: Math.round(box.y * 100) / 100,
      width: Math.round(box.width * 100) / 100,
      height: Math.round(box.height * 100) / 100,
      fontSize: style.fontSize,
      paddingInlineStart: style.paddingInlineStart,
      backgroundColor: style.backgroundColor,
      display: style.display,
    };
  }
  return result;
}

async function render(page, url, keys, shot) {
  await page.send("Page.navigate", { url });
  const deadline = Date.now() + 30000;
  for (;;) {
    // The document is briefly absent while the navigation commits, so a failed
    // probe means "not ready yet", not "this page cannot be measured".
    let ready = false;
    try {
      ready = (await page.evaluate('document.documentElement?.dataset.ready === "1"')) === true;
    } catch {
      ready = false;
    }
    if (ready) break;
    if (Date.now() > deadline) throw new Error(`page never became ready: ${url}`);
    await new Promise((done) => setTimeout(done, 50));
  }
  await page.evaluate("document.fonts.ready.then(() => true)", { awaitPromise: true });
  const boxes = await page.evaluate(`(${measureInPage.toString()})(${JSON.stringify(keys)})`);
  if (shot !== undefined) {
    mkdirSync(dirname(shot), { recursive: true });
    const metrics = await page.send("Page.getLayoutMetrics");
    const size = metrics.cssContentSize ?? metrics.contentSize;
    const shotResult = await page.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 },
    });
    writeFileSync(shot, Buffer.from(shotResult.data, "base64"));
  }
  return boxes;
}

function compare(reference, candidate, { tolerance = TOLERANCE } = {}) {
  const details = [];
  for (const name of Object.keys(reference)) {
    const want = reference[name];
    const have = candidate[name];
    if (want === null || have === null) {
      if (want === null && have === null) continue;
      details.push(`${name}: missing on one leg (svelte ${want === null ? "absent" : "present"}, preact ${have === null ? "absent" : "present"})`);
      continue;
    }
    for (const property of ["x", "y", "width", "height"]) {
      if (Math.abs(want[property] - have[property]) > tolerance) {
        details.push(`${name}.${property}: svelte ${want[property]} vs preact ${have[property]} (tolerance ${tolerance} px)`);
      }
    }
    for (const property of ["fontSize", "paddingInlineStart", "backgroundColor", "display"]) {
      if (want[property] !== have[property]) {
        details.push(`${name}.${property}: svelte ${want[property]} vs preact ${have[property]}`);
      }
    }
  }
  return details;
}

// Vite writes absolute asset URLs by default; `base: "./"` keeps each variant
// self-contained, which is what lets the bare copy drop one <link> and work.
async function buildFixture(name, plugins, work) {
  const { build } = await import("vite");
  const outDir = join(work, name);
  await build({
    root: join(FIXTURES, name),
    base: "./",
    configFile: false,
    envDir: false,
    logLevel: "warn",
    plugins,
    build: { outDir, emptyOutDir: false, modulePreload: false },
  });
  return outDir;
}

function withThemeCss(outDir) {
  const html = readFileSync(join(outDir, "index.html"), "utf8");
  cpSync(THEME_CSS, join(outDir, "theme.css"));
  writeFileSync(
    join(outDir, "index.html"),
    html.replace("</head>", `    <link rel="stylesheet" href="./theme.css" />\n  </head>`),
  );
  return outDir;
}

// The negative control: same build, component stylesheet removed. The theme
// variables stay, so only the component layout is gone - exactly the defect the
// review reported for consumers.
function withoutComponentCss(outDir, target) {
  cpSync(outDir, target, { recursive: true });
  const html = readFileSync(join(target, "index.html"), "utf8");
  const stripped = html.replace(/\s*<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]*"[^>]*>/g, "");
  if (stripped === html) throw new Error("no component stylesheet link found in the Preact build");
  writeFileSync(join(target, "index.html"), stripped);
  return target;
}

async function main() {
  needBuild();
  const work = mkdtempSync(join(tmpdir(), "pr447-parity-"));
  mkdirSync(PREVIEW_DIR, { recursive: true });

  let chrome;
  let server;
  let page;
  try {
    console.log("building the two fixtures");
    const preactDir = withThemeCss(await buildFixture("preact", [], work));
    const sveltePlugin = (await import("@sveltejs/vite-plugin-svelte")).svelte({ configFile: false });
    const svelteDir = withThemeCss(await buildFixture("svelte", [sveltePlugin], work));
    const bareDir = withoutComponentCss(preactDir, join(work, "preact-bare"));

    const listening = await serve({ "/preact-bare": bareDir, "/preact": preactDir, "/svelte": svelteDir });
    server = listening.server;
    const origin = `http://127.0.0.1:${listening.port}`;
    ok(`served the three builds on ${origin}`);

    chrome = await ensureBrowser(work);
    page = await PageSession.open();

    let mismatches = 0;
    let negativeControlDivergences = 0;
    for (const [width, height] of [[1440, 900], [412, 900]]) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      for (const screen of ["list", "object"]) {
        const query = `?screen=${screen}`;
        const keys = KEYS[screen];
        const label = `${screen}@${width}`;
        const reference = await render(page, `${origin}/svelte/${query}`, keys, join(PREVIEW_DIR, `svelte-${label}.png`));
        const candidate = await render(page, `${origin}/preact/${query}`, keys, join(PREVIEW_DIR, `preact-${label}.png`));
        if (process.env.PR447_DEBUG === "1") {
          console.log(`debug ${label} svelte ${JSON.stringify(reference, null, 1)}`);
          console.log(`debug ${label} preact ${JSON.stringify(candidate, null, 1)}`);
        }
        const details = compare(reference, candidate);
        mismatches += details.length;
        if (details.length === 0) {
          ok(`${label}: key boxes and computed styles match the Svelte baseline`);
        } else {
          for (const detail of details) fail(label, detail);
        }

        // The bare render (no ./styles.css) must FAIL the same comparison: a
        // passing check that cannot fail would prove nothing.
        const bare = await render(page, `${origin}/preact-bare/${query}`, keys);
        const bareDetails = compare(reference, bare);
        negativeControlDivergences += bareDetails.length;
        if (bareDetails.length >= 3) {
          ok(`${label}: negative control diverges without ./styles.css (${bareDetails.length} keys)`);
        } else {
          fail(`${label}/negative-control`, `the bare render only diverged on ${bareDetails.length} keys`);
        }
      }
    }

    if (page.exceptions.length > 0) fail("page", page.exceptions.join(" | "));
    if (mismatches === 0) ok(`both screens match the Svelte baseline at 1440 and 412 (PNGs in ${PREVIEW_DIR})`);
    if (negativeControlDivergences === 0) fail("negative-control", "dropping ./styles.css changed nothing");
    if (failures.length > 0) {
      console.error(`FAILED visual parity: ${failures.length} difference(s)`);
      process.exitCode = 1;
    } else {
      console.log("Visual parity passed (Preact screens vs Svelte baselines)");
    }
  } finally {
    try { if (page !== undefined) await page.close(); } catch { /* already closed */ }
    try { if (chrome !== undefined) chrome.kill("SIGKILL"); } catch { /* already dead */ }
    try { if (server !== undefined) server.close(); } catch { /* already closed */ }
    if (process.env.KEEP_PR447_WORK !== "1") rmSync(work, { recursive: true, force: true });
  }
}

await main();
