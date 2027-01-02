/**
 * Two-origin browser witness for the Pages pinned-comments bridge PR 2.
 *
 * The parent page runs the installed `@sentropic/design-system-svelte@0.79.0`
 * archive (with its exact `@sentropic/design-system-review-core@0.2.1` pin)
 * under a strict parent CSP (`script-src 'self'; style-src 'self'`, no
 * `unsafe-inline`): the `CommentLayer` virtual frame source drives pins from
 * child viewport geometry through SVG geometry attributes and external
 * classes only. A sandboxed cross-origin frame loads the installed core
 * `agent.js` asset. The test proves pin coordinates within 2 CSS px of an
 * independent child measurement, two picks in one section, keyboard
 * activation, open/resolved states, clipping, the compact layout, and zero
 * CSP violations with zero inline styles.
 *
 * Run with:  node packages/components-svelte/tests/browser/frame-layer.browser.test.mjs
 * (optionally CHROME_BIN set). Exit 0 on pass, 1 otherwise.
 */
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import https from "node:https";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const REPO_ROOT = path.resolve(PACKAGE_DIR, "..", "..");
const DIST_DIR = path.join(PACKAGE_DIR, "dist");
const FIXTURES_DIR = path.join(HERE, "fixtures");
const CONSUMER_FIXTURE = path.join(REPO_ROOT, "scripts", "fixtures", "review-consumer");

const failures = [];
function fail(label, detail = "") {
  failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
}
function ok(label) {
  console.log(`ok ${label}`);
}

function needDist() {
  for (const file of ["index.js", "CommentLayer.svelte", "comment-frame-source.js"]) {
    try {
      readFileSync(path.join(DIST_DIR, file));
    } catch {
      fail("build", `packages/components-svelte/dist/${file} missing — run npm run build first`);
      process.exitCode = 1;
      throw new Error("missing svelte build output");
    }
  }
  // Check that the checkout archives will include their main entry points.
  for (const workspace of ["graph", "diagram-core", "diagram-canvas", "themes", "tokens", "carousel-core"]) {
    try {
      readFileSync(path.join(REPO_ROOT, "packages", workspace, "dist", "index.js"));
    } catch {
      fail("build", `packages/${workspace}/dist/index.js missing — run its build first`);
      process.exitCode = 1;
      throw new Error(`missing ${workspace} build output`);
    }
  }
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function toolVersion(name) {
  return readJson(path.join(REPO_ROOT, "package-lock.json")).packages[`node_modules/${name}`].version;
}

function makeCert(work) {
  const key = path.join(work, "key.pem");
  const cert = path.join(work, "cert.pem");
  execFileSync(
    "openssl",
    [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-keyout", key, "-out", cert, "-days", "2",
      "-subj", "/CN=localhost",
      "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".map": "application/json",
};

function serve(routes, log, credentials, headers = {}) {
  const server = https.createServer(credentials, (req, res) => {
    const url = new URL(req.url ?? "/", "https://x");
    log.push(`${req.method} ${url.pathname}`);
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204, { "content-type": "image/x-icon" });
      res.end();
      return;
    }
    const route = routes[url.pathname];
    if (route === undefined) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("no such fixture");
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[path.extname(url.pathname)] ?? "text/html",
      ...headers,
    });
    res.end(route);
  });
  return server;
}

function collectRoutes(dir, base = "") {
  const routes = {};
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      Object.assign(routes, collectRoutes(full, `${base}/${entry.name}`));
    } else {
      routes[`${base}/${entry.name}`] = readFileSync(full);
    }
  }
  return routes;
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });
}

function findChrome() {
  const candidates = [process.env.CHROME_BIN, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].filter(Boolean);
  candidates.push(...findCachedChromium());
  for (const candidate of candidates) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch { /* next */ }
  }
  throw new Error("No Chromium binary found. Set CHROME_BIN.");
}

function findCachedChromium() {
  const found = [];
  const cache = path.join(homedir(), ".cache", "ms-playwright");
  let entries = [];
  try {
    entries = readdirSync(cache);
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (!entry.startsWith("chromium-")) continue;
    for (const tail of ["chrome-linux/chrome", "chrome-linux64/chrome", "chrome-linux/headless_shell"]) {
      found.push(path.join(cache, entry, tail));
    }
  }
  return found;
}

async function main() {
  needDist();

  // 1. Pack the local workspace archives and install them in an isolated host.
  const work = mkdtempSync(path.join(tmpdir(), "frame-layer-pr2-"));
  const pack = (workspace) =>
    execFileSync("npm", ["pack", "--workspace", workspace, "--ignore-scripts", "--pack-destination", work], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
  // Review-core is deliberately not packed: the workspace is 0.3.0, but
  // Svelte pins exactly 0.2.1, which is published, so it comes from npm.
  // Canvas needs the checkout's Diagram Core, which has yet to be published.
  // Carousel core 0.1.0 likewise has yet to be published, so — like Diagram
  // Core — its checkout tarball is installed directly at Svelte's exact pin.
  // Rich-text 0.1.1 resolves from npm.
  pack("packages/graph");
  pack("packages/diagram-core");
  pack("packages/diagram-canvas");
  pack("packages/themes");
  pack("packages/tokens");
  pack("packages/carousel-core");
  pack("packages/components-svelte");
  const svelteTgz = readdirSync(work).find((name) => name.startsWith("sentropic-design-system-svelte-"));
  const graphTgz = readdirSync(work).find((name) => name.startsWith("sentropic-graph-"));
  const diagramCoreTgz = readdirSync(work).find((name) => name.startsWith("sentropic-diagram-core-"));
  const canvasTgz = readdirSync(work).find((name) => name.startsWith("sentropic-diagram-canvas-"));
  const themesTgz = readdirSync(work).find((name) => name.startsWith("sentropic-design-system-themes-"));
  const tokensTgz = readdirSync(work).find((name) => name.startsWith("sentropic-design-system-tokens-"));
  const carouselCoreTgz = readdirSync(work).find((name) => name.startsWith("sentropic-design-system-carousel-core-"));
  if (!svelteTgz || !graphTgz || !diagramCoreTgz || !canvasTgz || !themesTgz || !tokensTgz || !carouselCoreTgz) {
    fail("pack", "workspace tarballs missing");
    process.exitCode = 1;
    return;
  }
  ok(`packed ${svelteTgz}, ${graphTgz}, ${diagramCoreTgz}, ${canvasTgz}, ${themesTgz}, ${tokensTgz} and ${carouselCoreTgz}`);

  const host = mkdtempSync(path.join(tmpdir(), "frame-layer-host-"));
  const tools = ["svelte", "vite", "@sveltejs/vite-plugin-svelte", "jsdom", "typescript"];
  const dependencies = Object.fromEntries(tools.map((name) => [name, toolVersion(name)]));
  const core = "@sentropic/design-system-review-core";
  const components = "@sentropic/design-system-svelte";
  dependencies[core] = "0.2.1";
  dependencies[components] = `file:${path.join(work, svelteTgz)}`;
  dependencies["@sentropic/graph"] = `file:${path.join(work, graphTgz)}`;
  dependencies["@sentropic/diagram-core"] = `file:${path.join(work, diagramCoreTgz)}`;
  dependencies["@sentropic/diagram-canvas"] = `file:${path.join(work, canvasTgz)}`;
  dependencies["@sentropic/design-system-themes"] = `file:${path.join(work, themesTgz)}`;
  dependencies["@sentropic/design-system-tokens"] = `file:${path.join(work, tokensTgz)}`;
  dependencies["@sentropic/design-system-carousel-core"] = `file:${path.join(work, carouselCoreTgz)}`;
  writeFileSync(path.join(host, "package.json"), JSON.stringify({ private: true, type: "module", dependencies }, null, 2));
  execFileSync("npm", ["install", "--workspaces=false", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: host,
    stdio: "pipe",
  });
  ok("installed workspace archives in an isolated host");

  // 2. One effective review-core version: exact pin 0.2.1, no nested copy.
  const installed = readJson(path.join(host, "package-lock.json")).packages;
  const canvas = "@sentropic/diagram-canvas";
  const diagramCore = "@sentropic/diagram-core";
  const diagramCorePath = `node_modules/${diagramCore}`;
  const installedDiagramCore = installed[diagramCorePath];
  const canvasCorePin = installed[`node_modules/${canvas}`]?.dependencies?.[diagramCore];
  if (installedDiagramCore?.version !== canvasCorePin ||
      !installedDiagramCore?.resolved?.startsWith("file:") ||
      !installedDiagramCore.resolved.endsWith(`/${diagramCoreTgz}`) ||
      Object.keys(installed).some((entry) => entry.endsWith(`/${diagramCorePath}`))) {
    fail("diagram-core", `expected a single checkout archive matching Canvas's exact pin ${canvasCorePin}`);
  } else {
    ok(`Canvas resolves the checkout Diagram Core ${canvasCorePin}`);
  }
  const installedCore = installed[`node_modules/${core}`];
  const installedSvelte = installed[`node_modules/${components}`];
  if (installedCore?.version !== "0.2.1") fail("core-version", `expected 0.2.1, got ${installedCore?.version}`);
  else ok("one effective review-core version (0.2.1)");
  if (installedSvelte?.version !== "0.79.0") fail("svelte-version", `expected 0.79.0, got ${installedSvelte?.version}`);
  else ok("installed svelte archive is 0.79.0");
  if (installed[`node_modules/${components}/node_modules/${core}`] !== undefined) {
    fail("core-version", "nested review-core copy under the svelte package");
  } else {
    ok("no nested review-core copy under the svelte package");
  }
  const svelteManifest = readJson(path.join(host, "node_modules", components, "package.json"));
  if (svelteManifest.dependencies?.[core] !== "0.2.1") {
    fail("core-version", `svelte pin is ${svelteManifest.dependencies?.[core]}, want exact 0.2.1`);
  } else {
    ok("svelte pins exact review-core 0.2.1");
  }
  const carouselCoreName = "@sentropic/design-system-carousel-core";
  const installedCarouselCore = installed[`node_modules/${carouselCoreName}`];
  if (installedCarouselCore?.version !== "0.1.0" ||
      !installedCarouselCore?.resolved?.startsWith("file:") ||
      !installedCarouselCore.resolved.endsWith(`/${carouselCoreTgz}`)) {
    fail("carousel-core", `expected the checkout carousel-core 0.1.0 archive, got ${installedCarouselCore?.version}`);
  } else {
    ok("Svelte resolves the checkout Carousel Core 0.1.0");
  }
  if (installed[`node_modules/${components}/node_modules/${carouselCoreName}`] !== undefined) {
    fail("carousel-core", "nested carousel-core copy under the svelte package");
  } else {
    ok("no nested carousel-core copy under the svelte package");
  }

  // 3. Installed archives in SSR and client builds with a single core graph.
  // The consumer fixture lives at the host root (like upstream): its type
  // check requires every resolved file to sit inside its own directory.
  for (const file of ["check-exports.mjs", "verify.mjs", "review-exports.ts", "client.mjs", "server.mjs"]) {
    cpSync(path.join(CONSUMER_FIXTURE, file), path.join(host, file));
  }
  try {
    execFileSync(process.execPath, ["check-exports.mjs"], { cwd: host, stdio: "pipe" });
  } catch (error) {
    console.error(String(error.stderr ?? error.stdout ?? error.message ?? error));
    throw error;
  }
  ok("installed review props typecheck (eight public components)");
  let verifyLog = "";
  try {
    verifyLog = execFileSync(process.execPath, ["verify.mjs"], {
      cwd: host,
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (error) {
    console.error(String(error.stderr ?? error.stdout ?? error.message ?? error));
    throw error;
  }
  for (const line of verifyLog.split("\n").filter((l) => l.startsWith("OK"))) ok(`consumer: ${line}`);

  // 4. Build the parent shell app against the installed archives.
  const parentApp = path.join(host, "parent-app");
  cpSync(path.join(FIXTURES_DIR, "parent"), parentApp, { recursive: true });
  const { build } = await import("vite");
  const { svelte, vitePreprocess } = await import("@sveltejs/vite-plugin-svelte");
  await build({
    root: parentApp,
    configFile: false,
    envDir: false,
    logLevel: "warn",
    plugins: [svelte({ configFile: false, preprocess: vitePreprocess({ script: true }) })],
    build: { outDir: path.join(parentApp, "dist"), emptyOutDir: true },
  });
  const parentDist = path.join(parentApp, "dist");
  const parentHtml = readFileSync(path.join(parentDist, "index.html"), "utf8");
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(parentHtml)) fail("parent-csp", "built parent HTML has an inline script");
  else if (/<style/i.test(parentHtml)) fail("parent-csp", "built parent HTML has an inline style tag");
  else if (/\sstyle=/i.test(parentHtml)) fail("parent-csp", "built parent HTML has a style attribute");
  else ok("built parent HTML carries no inline script, style tag, or style attribute");

  const credentials = makeCert(work);
  const logA = [];
  const logB = [];
  const routesA = collectRoutes(parentDist);
  // Single-page fallback: the shell loads from `/`.
  routesA["/"] = routesA["/index.html"];
  const coreDist = path.join(host, "node_modules", core, "dist");
  // Bind the child origin first (random port), then serve the parent with a
  // strict CSP that allowlists exactly that frame origin.
  const serverB = serve(
    {
      "/child.html": readFileSync(path.join(FIXTURES_DIR, "child.html")),
      "/agent.js": readFileSync(path.join(coreDist, "agent.js")),
    },
    logB,
    credentials,
  );
  const portB = await listen(serverB);
  const childOrigin = `https://localhost:${portB}`;
  // Strict parent CSP: external files only, no unsafe-inline anywhere.
  const parentCsp = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    `frame-src ${childOrigin}`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
  const serverA = serve(routesA, logA, credentials, { "content-security-policy": parentCsp });

  const portA = await listen(serverA);
  const originA = `https://127.0.0.1:${portA}`;

  let browser;
  const cleanup = async () => {
    try { if (browser !== undefined) await browser.close(); } catch { /* closed */ }
    for (const server of [serverA, serverB]) {
      try { server.close(); } catch { /* closed */ }
    }
    try { rmSync(work, { recursive: true, force: true }); } catch { /* removed */ }
    try { rmSync(host, { recursive: true, force: true }); } catch { /* removed */ }
  };

  const failRun = (error) => {
    const extra = [error?.stdout, error?.stderr].filter(Boolean).map(String).join("\n").slice(0, 4000);
    fail("run", [String(error?.message ?? error), extra].filter(Boolean).join("\n"));
  };

  try {
    const { chromium } = await import("playwright-core");
    const executablePath = findChrome();
    console.log(`browser ${executablePath}`);
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
    await context.addInitScript(() => {
      window.__csp = [];
      window.__pageErrors = [];
      window.addEventListener("error", (event) => {
        window.__pageErrors.push(`error: ${event.message}`);
      });
      window.addEventListener("unhandledrejection", (event) => {
        window.__pageErrors.push(`unhandled: ${String(event.reason?.message ?? event.reason)}`);
      });
      document.addEventListener("securitypolicyviolation", (event) => {
        window.__csp.push(`${event.violatedDirective} ${event.blockedURI}`);
      });
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(String(error?.message ?? error)));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(`console: ${message.text()}`);
    });

    await page.goto(`${originA}/?${new URLSearchParams({ child: childOrigin })}`, { waitUntil: "load", timeout: 30000 });
    try {
      await page.waitForFunction(
        () => document.querySelectorAll(".st-review-layer__pin-slot").length === 2,
        null,
        { timeout: 30000 },
      );
    } catch (error) {
      const debug = await page.evaluate(() => ({
        errors: window.__pageErrors ?? null,
        pr2: {
          hasSource: window.__pr2?.hasSource ?? null,
          phase: window.__pr2?.phase ?? null,
          hasFrame: window.__pr2?.hasFrame ?? null,
        },
        csp: window.__csp ?? null,
        layerHtml: document.querySelector(".st-review-layer")?.outerHTML?.slice(0, 1200) ?? null,
        frames: window.frames?.length ?? null,
      }));
      console.error(`debug ${JSON.stringify(debug).slice(0, 3000)}`);
      throw error;
    }
    ok("two seeded pins in one section (open + resolved)");

    // Pins sit outside the target (4px right of its right edge) when the frame
    // has room, else in the corner below the target, fully inside the frame;
    // compare against an independent measurement inside the child frame
    // within 2 CSS px for whichever placement applies.
    let childFrame = page.frame({ url: /child\.html/ });
    if (!childFrame) throw new Error("child frame not found");
    const pins = await page.evaluate(() => {
      const frameWidth = document.querySelector(".st-review-layer__frame")?.clientWidth ?? 0;
      return [...document.querySelectorAll(".st-review-layer__pin-slot")].map((slot) => ({
        x: Number(slot.getAttribute("x")),
        y: Number(slot.getAttribute("y")),
        width: Number(slot.getAttribute("width")),
        height: Number(slot.getAttribute("height")),
        placement: slot.getAttribute("data-pin-placement"),
        frameWidth,
      }));
    });
    const blocks = await childFrame.evaluate(() =>
      ["block-a", "block-b"].map((aid) => {
        const el = document.querySelector(`[data-anchor-id="${aid}"]`);
        if (!el) throw new Error(`pinned block ${aid} missing`);
        const box = el.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }),
    );
    blocks.forEach((box, i) => {
      const pin = pins[i];
      if (pin.x < 0 || pin.x + pin.width > pin.frameWidth + 2) {
        throw new Error(`pin ${i} escapes the frame: slot x=${pin.x} w=${pin.width} frame=${pin.frameWidth}`);
      }
      const outsideX = box.x + box.width + 4;
      const cornerX = pin.frameWidth - pin.width - 8;
      const expectedX =
        pin.placement === "corner" ? cornerX : pin.placement === "outside" ? outsideX : Number.NaN;
      if (Math.abs(pin.x - expectedX) > 2) {
        throw new Error(
          `pin ${i} x mismatch: slot ${pin.x} (${pin.placement}) vs outside ${outsideX} / corner ${cornerX}`,
        );
      }
      const outsideY = Math.max(8, box.y - 7);
      const belowY = box.y + box.height + 2;
      const aboveY = box.y - pin.height - 2;
      if (Math.min(Math.abs(pin.y - outsideY), Math.abs(pin.y - belowY), Math.abs(pin.y - aboveY)) > 2) {
        throw new Error(`pin ${i} y mismatch: slot ${pin.y} vs outside ${outsideY} / below ${belowY} / above ${aboveY}`);
      }
    });
    ok("pins at the right coordinates (within 2 CSS px of the child measurement)");

    // Open vs resolved visual and accessible states.
    const states = await page.evaluate(() =>
      [...document.querySelectorAll(".st-review-layer__pin-slot .st-review-pin")].map((pin) => ({
        resolved: pin.getAttribute("data-resolved"),
        label: pin.getAttribute("aria-label"),
      })),
    );
    if (states[0].resolved !== "false" || states[1].resolved !== "true") {
      throw new Error(`unexpected pin states ${JSON.stringify(states)}`);
    }
    if (!states[1].label.includes("resolved")) throw new Error(`resolved pin label misses state: ${states[1].label}`);
    ok("open/resolved states (visual + accessible)");

    // Keyboard activation selects the thread through the real button.
    await page.focus(".st-review-layer__pin-slot .st-review-pin");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__pr2?.selected?.length === 1, null, { timeout: 15000 });
    ok("keyboard activation opens the pin thread");

    // The activated pin is active: its focus ring must render outside the
    // active double ring (the 2-4px band), not be swallowed by it.
    // Selecting the thread moved focus to the panel heading, and from there
    // Tab/Shift+Tab does not land back on this pin ("Add comment" and the
    // second pin lie between), so focus it explicitly after the Tab press:
    // the keyboard event puts the browser in keyboard modality, which is
    // what makes the programmatically focused pin match :focus-visible.
    await page.keyboard.press("Tab");
    await page.focus(".st-review-layer__pin-slot .st-review-pin--active");
    const ring = await page.evaluate(() => {
      const pin = document.querySelector(".st-review-layer__pin-slot .st-review-pin--active");
      if (!pin) return null;
      const style = getComputedStyle(pin);
      return {
        focused: document.activeElement === pin,
        width: style.outlineWidth,
        style: style.outlineStyle,
        offset: style.outlineOffset,
      };
    });
    if (!ring?.focused || ring.style === "none" || ring.width !== "2px" || ring.offset !== "5px") {
      throw new Error(`active pin focus ring not visible: ${JSON.stringify(ring)}`);
    }
    ok("active pin shows its focus ring outside the active band");

    // Two live picks in the same section, each through composer to a new pin.
    for (const [aid, body] of [["block-c", "Picked third passage."], ["block-d", "Picked fourth passage."]]) {
      try {
        await page.getByRole("button", { name: "Add comment" }).click({ timeout: 15000 });
        // The capture prompt itself, not any status live region: the layer
        // and panel sr-live regions also carry the status role.
        await page.getByRole("status").filter({ hasText: "Choose a block in the document" }).waitFor({ timeout: 15000 });
        await childFrame.click(`p[data-anchor-id="${aid}"]`, { timeout: 15000 });
        const composer = page.getByRole("dialog", { name: "Add comment" });
        await composer.waitFor({ timeout: 15000 });
        await composer.getByRole("textbox").fill(body, { timeout: 15000 });
        await composer.getByRole("button", { name: "Comment" }).click({ timeout: 15000 });
        const wantPins = aid === "block-c" ? 3 : 4;
        await page.waitForFunction(
          (want) => document.querySelectorAll(".st-review-layer__pin-slot").length >= want,
          wantPins,
          { timeout: 30000 },
        );
      } catch (error) {
        throw new Error(`live pick ${aid} failed: ${error.message}`);
      }
    }
    await page.waitForFunction(
      () => document.querySelectorAll(".st-review-layer__pin-slot").length === 4,
      null,
      { timeout: 30000 },
    );
    ok("two picks in one section round-trip through composer to new pins");

    // Clipping: an offscreen target stays listed while its pin returns.
    await childFrame.evaluate(() => window.scrollTo(0, 100000));
    await page.waitForFunction(
      () => document.querySelectorAll(".st-review-layer__pin-slot").length === 0,
      null,
      { timeout: 15000 },
    );
    // The panel is on the activated thread's detail; its filter counts
    // prove all four threads stay listed while pins hide.
    const listed = await page.evaluate(() => document.querySelector(".st-review-panel")?.textContent ?? "");
    for (const text of ["All 4", "Open 3", "Resolved 1", "Open thread on block A."]) {
      if (!listed.includes(text)) {
        console.error(`panel text: ${listed.slice(0, 1500)}`);
        throw new Error(`panel lost listed thread: ${text}`);
      }
    }
    ok("clipped targets stay listed while pins hide");
    await childFrame.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(
      () => document.querySelectorAll(".st-review-layer__pin-slot").length === 4,
      null,
      { timeout: 15000 },
    );
    ok("pins return when targets scroll back into view");

    // Strict-CSP structural assertions on the parent document.
    const inlineStyles = await page.evaluate(() => document.querySelectorAll(".st-review-layer [style]").length);
    if (inlineStyles !== 0) fail("parent-csp", `${inlineStyles} style attributes in the layer`);
    else ok("zero style attributes in the layer");
    const styleTags = await page.evaluate(() => document.querySelectorAll("style").length);
    if (styleTags !== 0) fail("parent-csp", `${styleTags} runtime style tags in the parent`);
    else ok("zero runtime style tags in the parent");
    const violations = await page.evaluate(() => window.__csp ?? []);
    if (violations.length !== 0) fail("parent-csp", violations.join(" | "));
    else ok("zero parent CSP violations through picking, composer, and panel");

    const unexpectedA = logA.filter((line) => !/^GET \/(favicon\.ico|index\.html|assets\/|(\?.*)?$)/.test(line));
    if (unexpectedA.length > 0) fail("parent-requests", `unexpected parent requests: ${JSON.stringify(unexpectedA)}`);

    // Compact layout under the same parent CSP.
    await page.setViewportSize({ width: 390, height: 700 });
    await page.reload({ waitUntil: "load", timeout: 30000 });
    await page.waitForFunction(
      () => document.querySelectorAll(".st-review-layer__pin-slot").length === 2,
      null,
      { timeout: 30000 },
    );
    // The reload detached the frame captured before it: take it again.
    childFrame = page.frame({ url: /child\.html/ });
    if (!childFrame) throw new Error("child frame not found after reload");
    await page.focus(".st-review-layer__pin-slot .st-review-pin");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__pr2?.selected?.length === 1, null, { timeout: 15000 });
    const compactViolations = await page.evaluate(() => window.__csp ?? []);
    if (compactViolations.length !== 0) fail("parent-csp", `compact: ${compactViolations.join(" | ")}`);
    else ok("compact layout pins stay operable with zero CSP violations");

    // Two threads on different anchors whose corner pins overlap at phone
    // width must be spread apart without leaving the frame. From the child
    // fixture's CSS: block-d's 8px bottom margin sits inside the section's
    // 12px bottom padding and 1px border, so the section's border-box
    // bottom is 21px below block-d's bottom. Both pins are corner-placed
    // here — the article is 760px wide, so inside a ~390px frame no block
    // has room for an outside pin — at the same corner x (frame width
    // minus pin width minus the 8px inset; both are single-comment pins),
    // with tops 21px apart: inside the 28px pin-slot height, so the slots
    // overlap by 7px until spreading separates them. Two picks on one
    // anchor would instead share a section key and collapse into a single
    // cluster pin, proving nothing about spreading. The heading click
    // picks the section anchor: it is the section's closest
    // data-anchor-id ancestor, whereas the section element's centre lands
    // on a paragraph inside it.
    for (const [selector, body, wantPins] of [
      ['[data-anchor-id="section-intro"] > h2', "Phone width, first on the section heading.", 3],
      ['p[data-anchor-id="block-d"]', "Phone width, second on the last passage.", 4],
    ]) {
      try {
        // At 390px the panel is the compact modal drawer, whose fixed
        // backdrop covers the whole page — the "Add comment" button under
        // it included — for as long as it is open. Close it before picking
        // whenever it is open; closing dismisses it for the rest of the
        // run, so later picks find no close button and skip this.
        const drawerClose = page.getByRole("button", { name: "Close", exact: true });
        if ((await drawerClose.count()) > 0) {
          await drawerClose.click({ timeout: 15000 });
          await drawerClose.waitFor({ state: "detached", timeout: 15000 });
        }
        await page.getByRole("button", { name: "Add comment" }).click({ timeout: 15000 });
        await page.getByRole("status").filter({ hasText: "Choose a block in the document" }).waitFor({ timeout: 15000 });
        await childFrame.click(selector, { timeout: 15000 });
        const composer = page.getByRole("dialog", { name: "Add comment" });
        await composer.waitFor({ timeout: 15000 });
        await composer.getByRole("textbox").fill(body, { timeout: 15000 });
        await composer.getByRole("button", { name: "Comment" }).click({ timeout: 15000 });
        await page.waitForFunction(
          (want) => document.querySelectorAll(".st-review-layer__pin-slot").length >= want,
          wantPins,
          { timeout: 30000 },
        );
      } catch (error) {
        throw new Error(`phone-width overlapping-anchor pick failed: ${error.message}`);
      }
    }
    const phonePins = await page.evaluate(() => {
      const frame = document.querySelector(".st-review-layer__frame");
      return [...document.querySelectorAll(".st-review-layer__pin-slot")].map((slot) => ({
        x: Number(slot.getAttribute("x")),
        y: Number(slot.getAttribute("y")),
        width: Number(slot.getAttribute("width")),
        height: Number(slot.getAttribute("height")),
        frameWidth: frame?.clientWidth ?? 0,
        frameHeight: frame?.clientHeight ?? 0,
      }));
    });
    for (const pin of phonePins) {
      if (pin.x < 0 || pin.y < 0 || pin.x + pin.width > pin.frameWidth + 2 || pin.y + pin.height > pin.frameHeight + 2) {
        throw new Error(`phone-width pin escapes the frame: ${JSON.stringify(pin)}`);
      }
    }
    for (let i = 0; i < phonePins.length; i++) {
      for (let j = i + 1; j < phonePins.length; j++) {
        const a = phonePins[i];
        const b = phonePins[j];
        const overlaps =
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        if (overlaps) throw new Error(`phone-width pins ${i} and ${j} overlap: ${JSON.stringify([a, b])}`);
      }
    }
    ok("two overlapping-corner pins at phone width are separated inside the frame");

    if (pageErrors.length > 0) fail("page-errors", pageErrors.join(" | "));
    else ok("zero console/page errors");

    await context.close();
  } catch (error) {
    failRun(error);
  } finally {
    await cleanup();
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} failure(s)`);
    process.exitCode = 1;
  } else {
    console.log("\nframe-layer two-origin witness: pass");
  }
}

await main();
