/**
 * Two-origin browser witness for the review frame bridge (PR1).
 *
 * Real Chromium proves the whole loop the unit tests cannot: the parent page
 * on one HTTPS origin drives `ReviewFrameHost` against the actual built
 * `dist/agent.js` loaded in a cross-origin sandboxed iframe
 * (`sandbox="allow-scripts allow-same-origin"`) on a second HTTPS origin —
 * handshake with nonce, watch/arm/pick/reveal — while a third origin is
 * refused and a flooding port is closed. No traffic leaves the machine.
 *
 * Run with:  node packages/review-core/tests/browser/two-origin.browser.test.mjs
 * (optionally CHROME_BIN set). Exit 0 on pass, 1 otherwise. CI runs this
 * exact command after the package build.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import https from "node:https";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const DIST_DIR = path.join(PACKAGE_DIR, "dist");
const FIXTURES_DIR = path.join(HERE, "fixtures");
const RELEASE = "edition-2026-12-01";

const failures = [];
function fail(label, detail = "") {
  failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
}
function ok(label) {
  console.log(`ok ${label}`);
}

function needDist() {
  for (const file of ["agent.js", "index.js"]) {
    try {
      readFileSync(path.join(DIST_DIR, file));
    } catch {
      fail("build", `packages/review-core/dist/${file} missing — run npm run build first`);
      process.exitCode = 1;
      throw new Error("missing build output");
    }
  }
}

function makeCert(work) {
  const key = path.join(work, "key.pem");
  const cert = path.join(work, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", key, "-out", cert, "-days", "2",
    "-subj", "/CN=localhost",
    "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
  ], { stdio: "ignore" });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };

function serve(routes, log, credentials) {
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
    const body = typeof route === "string" ? readFileSync(route) : route;
    const ext = path.extname(url.pathname);
    res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream" });
    res.end(body);
  });
  return server;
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
  const work = mkdtempSync(path.join(tmpdir(), "bridge-two-origin-"));
  const credentials = makeCert(work);
  const logA = [];
  const logB = [];

  // The parent module graph is the built dist directory; expose every file
  // the library entry statically imports so the browser resolves them all.
  const routesA = { "/parent.html": path.join(FIXTURES_DIR, "parent.html") };
  for (const file of ["index.js", "frame-parent.js", "frame-agent.js", "frame-protocol.js", "frame-validators.js", "frame-resolver.js", "anchor-codec.js", "anchor-dom.js", "adapter.js", "authorship.js", "fixture-adapter.js", "filters.js", "layout-pins.js", "threads.js", "types.js", "unread.js"]) {
    routesA[`/review-core/${file}`] = path.join(DIST_DIR, file);
  }
  const serverA = serve(routesA, logA, credentials);

  const serverB = serve(
    {
      "/child.html": path.join(FIXTURES_DIR, "child.html"),
      "/agent.js": path.join(DIST_DIR, "agent.js"),
    },
    logB,
    credentials,
  );
  const serverC = serve({ "/attacker.html": path.join(FIXTURES_DIR, "attacker.html") }, [], credentials);

  const portA = await listen(serverA);
  const portB = await listen(serverB);
  const portC = await listen(serverC);
  const originA = `https://127.0.0.1:${portA}`;
  const originB = `https://localhost:${portB}`;
  const attackerUrl = `https://127.0.0.1:${portC}/attacker.html`;

  let browser;
  const cleanup = async () => {
    try { if (browser !== undefined) await browser.close(); } catch { /* closed */ }
    for (const server of [serverA, serverB, serverC]) {
      try { server.close(); } catch { /* closed */ }
    }
    try { rmSync(work, { recursive: true, force: true }); } catch { /* removed */ }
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
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(String(error?.message ?? error)));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(`console: ${message.text()}`);
    });

    await page.goto(`${originA}/parent.html?${new URLSearchParams({ child: originB, attacker: attackerUrl })}`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction(() => window.__api !== undefined, null, { timeout: 30000 });
    await page.evaluate(() => window.__api.start());
    ok("handshake with nonce (bound port)");

    await page.evaluate(() => window.__api.watch());
    const geometry = await page.evaluate(() => window.__bridge.geometry);
    ok(`watch committed, geometry visible ${JSON.stringify(geometry)}`);

    // Independent measurement inside the child frame, compared within 2 CSS px.
    const childFrame = page.frame({ url: /child\.html/ });
    if (!childFrame) throw new Error("child frame not found");
    const expected = await childFrame.evaluate(() => {
      const el = document.querySelector('[data-anchor-id="cle-pages"]');
      if (!el) throw new Error("pinned section missing");
      const box = el.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    });
    for (const key of ["x", "y", "width", "height"]) {
      if (Math.abs(geometry[key] - expected[key]) > 2) {
        throw new Error(`geometry mismatch on ${key}: agent ${geometry[key]} vs measured ${expected[key]}`);
      }
    }
    ok("pin coordinate matches the independent measurement within 2 CSS px");

    await page.evaluate(() => window.__api.arm());
    await childFrame.click('section[data-anchor-id="cle-pages"] p');
    await page.waitForFunction(() => window.__bridge.picked !== null, null, { timeout: 15000 });
    const picked = await page.evaluate(() => window.__bridge.picked);
    const { decodeAnchor } = await import(path.join(DIST_DIR, "index.js"));
    const payload = decodeAnchor(picked.sectionKey);
    if (!payload || payload.t !== "element" || payload.aid !== "cle-pages" || payload.v !== RELEASE) {
      throw new Error(`unexpected picked anchor ${picked.sectionKey}`);
    }
    ok(`armed pick round-trips aid cle-pages (${picked.sectionKey.length} chars)`);

    await childFrame.evaluate(() => window.scrollTo(0, 100000));
    await page.evaluate(() => window.__api.reveal());
    await childFrame.waitForFunction(() => {
      const el = document.querySelector('[data-anchor-id="cle-pages"]');
      const box = el.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= window.innerHeight + 1;
    }, null, { timeout: 15000 });
    ok("reveal scrolls the watched block into view");

    await page.evaluate(() => window.__api.replaceWatch());
    ok("committed revision replaces the active handle set (reuse allowed)");

    await childFrame.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => window.__api.staleEdition());
    ok("stale-aid watch resolves by exact aid, sel-only stays unattached");
    const staleGeometry = await page.evaluate(() => window.__bridge.staleGeometry);
    const expectedStale = await childFrame.evaluate(() => {
      const el = document.querySelector('[data-anchor-id="cle-pages"]');
      if (!el) throw new Error("pinned section missing");
      const box = el.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    });
    for (const key of ["x", "y", "width", "height"]) {
      if (Math.abs(staleGeometry[key] - expectedStale[key]) > 2) {
        throw new Error(`stale-aid geometry mismatch on ${key}: agent ${staleGeometry[key]} vs measured ${expectedStale[key]}`);
      }
    }
    ok("stale-aid pin matches the stable block within 2 CSS px (no positional fallback)");

    await page.evaluate(() => window.__api.flood());
    ok("flooding port closed");

    await page.evaluate(() => window.__api.wrongOrigin());
    ok("wrong origin refused, live session undisturbed");

    const steps = await page.evaluate(() => window.__bridge.steps);
    for (const expectedStep of ["frame-loaded", "bound", "watched", "armed", "revealed", "replaced", "stale-aid-resolved", "sel-only-unattached", "flood-closed", "wrong-origin-refused"]) {
      if (!steps.includes(expectedStep)) fail("steps", `missing ${expectedStep} in ${JSON.stringify(steps)}`);
    }

    const unexpectedB = logB.filter((line) => ![/^GET \/(child\.html|agent\.js|favicon\.ico)/].some((rx) => rx.test(line)));
    if (unexpectedB.length > 0) fail("child-requests", `agent fetched more than its bundle: ${JSON.stringify(unexpectedB)}`);
    else ok("agent made no independent network requests");

    if (pageErrors.length > 0) fail("page-errors", pageErrors.join(" | "));
    else ok("zero console/page errors");

    await context.close();
  } catch (error) {
    fail("run", String(error?.message ?? error));
  } finally {
    await cleanup();
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} failure(s)`);
    process.exitCode = 1;
  } else {
    console.log("\ntwo-origin bridge witness: pass");
  }
}

await main();
