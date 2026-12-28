/**
 * Shared harness of the Preact browser checks.
 *
 * Two scripts drive one page each on the Chromium already listening on CDP
 * 9333 (the owner's long-lived headless browser; they never launch a second one
 * when it is up, and never touch its existing pages):
 *
 *   - `screens.browser.test.mjs` compares the two screens with the Svelte
 *     baseline, geometry and computed style;
 *   - `search-a11y.browser.test.mjs` reads the accessible name of a Search
 *     field before and after typing.
 *
 * Both need the same four things — a static server over the built fixtures, a
 * page session on the DevTools protocol, a Chromium (the listening one, or a
 * fresh headless one on the same port), and a Vite build of a fixture — so they
 * live here instead of being duplicated.
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { stopChrome } from "../../../../../scripts/browser-cleanup.mjs";

export { cleanupBrowser } from "../../../../../scripts/browser-cleanup.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

/** Serve every root under its prefix (`{"": dir}` serves one build at `/`). */
export function serve(roots) {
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

/** One JSON round-trip on the DevTools HTTP endpoint of `port`. */
export function httpJson(port, method, path) {
  return new Promise((done, reject) => {
    const request = http.request({ host: "127.0.0.1", port, path, method, timeout: 2000 }, (response) => {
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

export async function cdpBrowserAlive(port) {
  try {
    const version = await httpJson(port, "GET", "/json/version");
    return typeof version.webSocketDebuggerUrl === "string";
  } catch {
    return false;
  }
}

export function findChrome() {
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

/**
 * The Chromium to drive: the one already listening on `port`, or a fresh
 * headless one whose profile lives under `work` (so it is cleaned with it).
 * Returns the child process to kill, or undefined for the borrowed browser.
 */
export async function ensureBrowser({ port, work }) {
  if (await cdpBrowserAlive(port)) {
    console.log(`using the Chromium already listening on CDP ${port}`);
    return undefined;
  }
  const executable = findChrome();
  console.log(`starting ${executable} on CDP ${port}`);
  const child = spawn(
    executable,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(work, "chrome-profile")}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (await cdpBrowserAlive(port)) return child;
    await new Promise((done) => setTimeout(done, 100));
  }
  await stopChrome(child);
  throw new Error(`Chromium did not open CDP on ${port}`);
}

/** One about:blank target of the browser on `port`, driven page-level. */
export class PageSession {
  static async open(port) {
    const target = await httpJson(port, "PUT", "/json/new?about:blank");
    const session = new PageSession(port, target.id);
    await session.connect(target.webSocketDebuggerUrl);
    await session.send("Page.enable");
    await session.send("Runtime.enable");
    return session;
  }

  constructor(port, targetId) {
    this.port = port;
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
    try { await httpJson(this.port, "GET", `/json/close/${this.targetId}`); } catch { /* already gone */ }
  }
}

/**
 * Build one fixture with Vite. `base: "./"` keeps each variant self-contained,
 * which is what lets a copy drop one <link> and still work.
 */
export async function buildFixture({ fixturesDir, name, plugins = [], outDir, logLevel = "warn" }) {
  const { build } = await import("vite");
  await build({
    root: join(fixturesDir, name),
    base: "./",
    configFile: false,
    envDir: false,
    logLevel,
    plugins,
    build: { outDir, emptyOutDir: false, modulePreload: false },
  });
  return outDir;
}

/**
 * Copy the theme stylesheet into a build and link it from the document, so the
 * fixture renders with the real token values a consumer gets from
 * `@sentropic/design-system-themes`.
 */
export function withThemeStylesheet(outDir, themeCssPath) {
  const html = readFileSync(join(outDir, "index.html"), "utf8");
  cpSync(themeCssPath, join(outDir, "theme.css"));
  writeFileSync(
    join(outDir, "index.html"),
    html.replace("</head>", `    <link rel="stylesheet" href="./theme.css" />\n  </head>`),
  );
  return outDir;
}
