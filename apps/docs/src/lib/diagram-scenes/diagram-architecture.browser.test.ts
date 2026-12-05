// Browser contract of the architecture page: the fold and the selection a
// visitor performs must actually happen, not merely be described.
//
// This is a real Chromium on the built site (jsdom computes no geometry and
// paints nothing, so it can prove neither). It therefore needs
// `npm --workspace apps/docs run build` first; without a build it skips rather
// than passing vacuously.
//
// Run: npm --workspace apps/docs run build, then
//      npx --workspace apps/docs vitest run src/lib/diagram-scenes
import { existsSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
/** `apps/docs` — this file lives in `apps/docs/src/lib/diagram-scenes`. */
const DOCS_ROOT = resolve(HERE, "../../..");
const BUILD = join(DOCS_ROOT, "build");
const PAGE = "/components/diagram-architecture/";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};

async function resolveFile(urlPath: string): Promise<string | null> {
  // `/components/x/` and `/components/x` both name `components/x.html` in the
  // static build: strip the trailing slash before probing.
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0]))
    .replace(/^(\.\.[/\\])+/, "")
    .replace(/\/+$/, "");
  if (clean === "") return join(BUILD, "index.html");
  for (const candidate of [join(BUILD, clean), join(BUILD, clean, "index.html"), join(BUILD, `${clean}.html`)]) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // next candidate
    }
  }
  return null;
}

/** Chromium's own binary from the Playwright cache, or a system one. */
function chromiumExecutable(): string | undefined {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(process.env.HOME ?? "", ".cache/ms-playwright");
  if (existsSync(cache)) {
    const builds = readdirSync(cache)
      .filter((entry) => /^chromium-\d+$/.test(entry))
      .sort();
    const latest = builds.pop();
    if (latest !== undefined) {
      const path = join(cache, latest, "chrome-linux64", "chrome");
      if (existsSync(path)) return path;
    }
  }
  return process.env.PW_CHROMIUM;
}

/** `playwright-core` resolved from the docs workspace root, where it is installed. */
async function loadChromium(): Promise<{ launch: (options: object) => Promise<Browser> }> {
  const require = createRequire(join(DOCS_ROOT, "package.json"));
  const entry = require.resolve("playwright-core");
  const module = (await import(pathToFileURL(entry).href)) as { chromium: { launch: (options: object) => Promise<Browser> } };
  return module.chromium;
}

interface Browser {
  newPage: (options?: object) => Promise<Page>;
  close: () => Promise<void>;
}

interface Page {
  goto: (url: string, options?: object) => Promise<unknown>;
  waitForSelector: (selector: string, options?: object) => Promise<unknown>;
  /** Polls the predicate in the page until it returns true. */
  waitForFunction: (predicate: () => boolean, arg?: unknown, options?: object) => Promise<unknown>;
  evaluate: <T>(fn: () => T) => Promise<T>;
  click: (selector: string, options?: object) => Promise<void>;
  keyboard: { press: (key: string) => Promise<void> };
  setViewportSize: (size: { width: number; height: number }) => Promise<void>;
  close: () => Promise<void>;
}

const BUILD_PRESENT = existsSync(join(BUILD, "index.html"));

interface SceneState {
  readonly zones: number;
  readonly expanded: number;
  /** Every painted scene occurrence — grows as containers are unfolded. */
  readonly regions: number;
  /** Fold buttons currently painted. */
  readonly toggles: number;
  readonly foldLog: readonly string[];
}

/** What the figure currently paints, read in the page. */
const readSceneScript = () => ({
  // A collapsed container still paints as a zone: only the unfolded frame
  // (a .st-diagramZone) marks an open one.
  zones: document.querySelectorAll('.st-diagramSceneFigure .st-diagramZone').length,
  expanded: [...document.querySelectorAll(".st-diagramSceneFigure button[aria-expanded]")].filter(
    (button) => button.getAttribute("aria-expanded") === "true"
  ).length,
  regions: document.querySelectorAll(".st-diagramSceneFigure [data-scene-occurrence]").length,
  toggles: document.querySelectorAll(".st-diagramSceneFigure button[aria-expanded]").length,
  foldLog: [...document.querySelectorAll('[data-scene-event="fold"]')].map((entry) => entry.textContent ?? "")
});

let page: Page | undefined;

async function readScene(): Promise<SceneState> {
  return (await page!.evaluate(readSceneScript)) as SceneState;
}

// Without a build there is nothing to browse: skip, never pass silently.
describe.skipIf(!BUILD_PRESENT)("architecture page in a browser", () => {
  let server: ReturnType<typeof createServer>;
  let origin = "";
  let browser: Browser | undefined;

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      const file = await resolveFile(request.url ?? "/");
      if (file === null) {
        response.writeHead(404, { "content-type": "text/plain" });
        response.end("not found");
        return;
      }
      response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      response.end(await readFile(file));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    origin = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;

    const chromium = await loadChromium();
    browser = await chromium.launch({
      executablePath: chromiumExecutable(),
      args: ["--no-sandbox"],
      headless: true
    });
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    // `networkidle` never settles: the layout worker keeps a request open.
    await page.goto(`${origin}${PAGE}`, { waitUntil: "load" });
    // The scene lays out in a worker and paints after hydration.
    await page.waitForSelector("#interactions", { timeout: 30_000 });
    await page.waitForSelector(".st-diagramSceneFigure button[aria-expanded]", { timeout: 30_000 });
  }, 120_000);

  afterAll(async () => {
    await page?.close();
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("serves the page with its figure and no refusal", async () => {
    const state = await page!.evaluate(() => ({
      title: document.title,
      refused: document.querySelector("[data-scene-refused]")?.getAttribute("data-scene-refused") ?? null,
      toggles: document.querySelectorAll(".st-diagramSceneFigure button[aria-expanded]").length,
      heading: document.querySelector("h1")?.textContent ?? "",
      log: document.querySelectorAll("[data-scene-event-log]").length
    }));
    expect(state.title).toContain("Architecture");
    expect(state.heading).toContain("Architecture");
    expect(state.refused).toBeNull();
    // Every visible container carries its fold toggle, and the log panel is mounted.
    expect(state.toggles).toBeGreaterThan(0);
    expect(state.log).toBe(1);
  }, 60_000);

  it("unfolds a container on click and logs onFoldChange", async () => {
    // The page folds every container on load: no unfolded frame is painted.
    const before = await readScene();
    expect(before.zones).toBe(0);
    expect(before.expanded).toBe(0);

    await page!.click(".st-diagramSceneFigure button[aria-expanded]");
    await page!.waitForFunction(() => document.querySelectorAll(".st-diagramSceneFigure .st-diagramZone").length === 1, undefined, {
      timeout: 20_000
    });

    const after = await readScene();
    // Unfolding paints the zone frame and reveals its nested children.
    expect(after.zones).toBe(1);
    expect(after.expanded).toBe(1);
    expect(after.toggles).toBeGreaterThan(before.toggles);
    expect(after.regions).toBeGreaterThan(before.regions);
    expect(after.foldLog.at(-1) ?? "").toMatch(/déplié/);
  }, 60_000);

  it("folds a container back from the keyboard and logs it", async () => {
    // Reset with the page control (tests share one page, in file order), then
    // unfold one container by click so its own fold button can take focus.
    await page!.click('button.sceneButton:has-text("Tout replier")');
    await page!.waitForFunction(() => document.querySelectorAll(".st-diagramSceneFigure .st-diagramZone").length === 0, undefined, {
      timeout: 20_000
    });
    await page!.click(".st-diagramSceneFigure button[aria-expanded]");
    await page!.waitForFunction(() => document.querySelectorAll(".st-diagramSceneFigure .st-diagramZone").length === 1, undefined, {
      timeout: 20_000
    });

    const focused = await page!.evaluate(() => {
      const button = [...document.querySelectorAll(".st-diagramSceneFigure button[aria-expanded]")].find(
        (candidate) => candidate.getAttribute("aria-expanded") === "true"
      ) as HTMLElement | undefined;
      button?.focus();
      return document.activeElement === button;
    });
    expect(focused).toBe(true);

    await page!.keyboard.press("Enter");
    // The log keeps the latest entries only: assert on the newest line.
    await page!.waitForFunction(
      () => {
        const entries = [...document.querySelectorAll('[data-scene-event="fold"]')];
        return (entries.at(-1)?.textContent ?? "").includes("replié");
      },
      undefined,
      { timeout: 20_000 }
    );

    const after = await readScene();
    // The focused container is the one that folded: no frame stays open.
    expect(after.zones).toBe(0);
    expect(after.expanded).toBe(0);
    expect(after.foldLog.at(-1) ?? "").toMatch(/replié/);
  }, 60_000);

  it("selects an entity on click and shows the onSelect payload", async () => {
    // A zone's `role="group"` frame is painted once its container is unfolded;
    // its nested card covers the centre, so the click targets the frame's edge.
    await page!.click(".st-diagramSceneFigure button[aria-expanded]");
    await page!.waitForSelector('.st-diagramSceneFigure .st-diagramZone', { timeout: 20_000 });
    await page!.click('.st-diagramSceneFigure .st-diagramZone', { position: { x: 6, y: 40 } });
    await page!.waitForSelector('[data-scene-event="select"]', { timeout: 20_000 });

    const state = await page!.evaluate(() => ({
      payload: document.querySelector("[data-scene-selection]")?.textContent ?? "",
      logged: [...document.querySelectorAll('[data-scene-event="select"]')].map((entry) => entry.textContent ?? "")
    }));
    expect(state.payload).toContain("entityId");
    expect(state.payload).toContain("entity:");
    expect(state.logged.length).toBeGreaterThanOrEqual(1);
    expect(state.logged.join(" ")).toMatch(/entity:/);
  }, 60_000);

  it("toggles the phone frame and keeps the figure drawn", async () => {
    await page!.setViewportSize({ width: 420, height: 880 });
    await page!.click('button.sceneButton:has-text("téléphone")');
    const narrow = await page!.evaluate(() => {
      const frame = document.querySelector(".sceneFrame");
      return {
        width: frame?.getBoundingClientRect().width ?? 0,
        toggles: document.querySelectorAll(".st-diagramSceneFigure button[aria-expanded]").length
      };
    });
    expect(narrow.width).toBeLessThanOrEqual(390);
    expect(narrow.toggles).toBeGreaterThan(0);
    await page!.setViewportSize({ width: 1440, height: 900 });
  }, 60_000);
});
