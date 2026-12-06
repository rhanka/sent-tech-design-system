// Browser contract of the architecture page: the fold, the selection and the
// numbered flow a visitor performs must actually happen, not merely be
// described.
//
// This is a real Chromium on the built site (jsdom computes no geometry and
// paints nothing, so it can prove neither). It therefore needs both
// `npm --workspace apps/docs run build` and a Chromium binary (the Playwright
// cache or `PW_CHROMIUM`). Without a build OR without a Chromium it skips
// rather than passing vacuously: the headless shell Playwright downloads by
// default is not installed everywhere the docs are built.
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
  /** Runs the function in the page, with an optional serialisable argument. */
  evaluate: <T, A>(fn: (arg: A) => T, arg?: A) => Promise<T>;
  click: (selector: string, options?: object) => Promise<void>;
  /** Picks an `<option value>` in a select and fires its change event. */
  selectOption: (selector: string, value: string) => Promise<void>;
  keyboard: { press: (key: string) => Promise<void> };
  setViewportSize: (size: { width: number; height: number }) => Promise<void>;
  close: () => Promise<void>;
}

const BUILD_PRESENT = existsSync(join(BUILD, "index.html"));
/** Resolved once: the suite skips when there is no Chromium to launch. */
const CHROMIUM_PATH = chromiumExecutable();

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

// Without a build or without a Chromium there is nothing to browse: skip,
// never pass silently.
describe.skipIf(!BUILD_PRESENT || CHROMIUM_PATH === undefined)("architecture page in a browser", () => {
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
      executablePath: CHROMIUM_PATH,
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

  it("steps through the numbered scenario and logs onStepChange", async () => {
    // Nothing is numbered until a container is open: a step runs between two
    // cards of one container, so the first container unfolded is the one the
    // scenario numbers. The page folds everything on load.
    await page!.click('button.sceneButton:has-text("Tout replier")');
    await page!.waitForFunction(() => document.querySelectorAll(".st-diagramSceneFigure .st-diagramZone").length === 0, undefined, {
      timeout: 20_000
    });
    expect(await page!.evaluate(() => document.querySelectorAll("[data-flow-badge]").length)).toBe(0);

    await page!.click(".st-diagramSceneFigure button[aria-expanded]");
    const navigator = ".st-diagramSceneFigure-flowNavigator";
    await page!.waitForSelector(navigator, { timeout: 30_000 });
    await page!.waitForFunction(() => document.querySelectorAll("[data-flow-badge]").length > 0, undefined, {
      timeout: 20_000
    });
    const opened = await page!.evaluate((selector) => ({
      badges: [...document.querySelectorAll("[data-flow-badge]")].map((node) => node.getAttribute("data-flow-badge") ?? ""),
      readout: document.querySelector(`${selector} output[aria-label]`)?.textContent ?? ""
    }), navigator);
    // The whole scenario is numbered: the engine routed every step of it.
    expect(opened.badges.length).toBeGreaterThanOrEqual(2);
    expect(opened.readout).toBe("");

    await page!.click(`${navigator} button:has-text("Étape suivante")`);
    await page!.waitForFunction(
      () => (document.querySelector("[data-scene-step]")?.textContent ?? "").includes("relation:flow.flow-socle.1"),
      undefined,
      { timeout: 20_000 }
    );

    const first = await page!.evaluate((selector) => ({
      readout: document.querySelector(`${selector} output[aria-label]`)?.textContent ?? "",
      pressed: [...document.querySelectorAll('[data-flow-badge][aria-pressed="true"]')].map(
        (node) => node.getAttribute("data-flow-badge") ?? ""
      ),
      reading: document.querySelector("[data-scene-step]")?.textContent ?? "",
      logged: [...document.querySelectorAll('[data-scene-event="step"]')].map((node) => node.textContent ?? "")
    }), navigator);
    // The navigator names the step, its badge is pressed, the page shows the
    // relation the figure reported, and the event log carries the same step.
    expect(first.readout).toContain("Étape 1");
    expect(first.pressed).toEqual(["occurrence:r.flow.flow-socle.1"]);
    expect(first.reading).toContain("ordinal: 0");
    expect(first.logged.at(-1) ?? "").toMatch(/étape 1/);

    // One more step: the ordinal follows the scenario, not the click count.
    await page!.click(`${navigator} button:has-text("Étape suivante")`);
    await page!.waitForFunction(
      () => (document.querySelector("[data-scene-step]")?.textContent ?? "").includes("flow-socle.2"),
      undefined,
      { timeout: 20_000 }
    );
    const second = await page!.evaluate((selector) => ({
      readout: document.querySelector(`${selector} output[aria-label]`)?.textContent ?? "",
      reading: document.querySelector("[data-scene-step]")?.textContent ?? ""
    }), navigator);
    expect(second.readout).toContain("Étape 2");
    expect(second.reading).toContain("ordinal: 1");

    // One step back lands on the first step again.
    await page!.click(`${navigator} button:has-text("Étape précédente")`);
    await page!.waitForFunction(
      () => (document.querySelector("[data-scene-step]")?.textContent ?? "").includes("flow-socle.1"),
      undefined,
      { timeout: 20_000 }
    );

    // Clicking a numbered badge on the drawing is the other way into a step.
    await page!.click('[data-flow-badge="occurrence:r.flow.flow-socle.2"]');
    await page!.waitForFunction(
      () => (document.querySelector("[data-scene-step]")?.textContent ?? "").includes("flow-socle.2"),
      undefined,
      { timeout: 20_000 }
    );
    const clicked = await page!.evaluate(() => ({
      reading: document.querySelector("[data-scene-step]")?.textContent ?? "",
      logged: [...document.querySelectorAll('[data-scene-event="step"]')].map((node) => node.textContent ?? "")
    }));
    expect(clicked.reading).toContain("ordinal: 1");
    expect(clicked.logged.join(" ")).toMatch(/onStepChange étape 2/);
  }, 90_000);

  it("filters the numbered flows from the page's scenario control", async () => {
    // The figure paints its own scenario select only from two scenarios in the
    // document; this scene carries three, so the page mounts the control it
    // owns, passes the chosen filter down as `scenario`, and reads the
    // figure's `onScenarioChange` back into its log.
    const control = ".sceneControls select";
    await page!.waitForSelector(control, { timeout: 20_000 });
    expect(await page!.evaluate((selector) => document.querySelectorAll(`${selector} option`).length, control)).toBe(4);

    // A scenario numbers cards, so one container has to be open first; the
    // page folds everything on load.
    await page!.click('button.sceneButton:has-text("Tout replier")');
    await page!.waitForFunction(() => document.querySelectorAll(".st-diagramSceneFigure .st-diagramZone").length === 0, undefined, {
      timeout: 20_000
    });
    await page!.click(".st-diagramSceneFigure button[aria-expanded]");
    await page!.waitForFunction(() => document.querySelectorAll("[data-flow-badge]").length > 0, undefined, {
      timeout: 20_000
    });

    await page!.selectOption(control, "entity:flow-decision");
    await page!.waitForFunction(
      () => (document.querySelector('[data-scene-event="scenario"]')?.textContent ?? "").includes("Décision"),
      undefined,
      { timeout: 20_000 }
    );
    // A step of the previous scenario is dropped by the filter.
    const filtered = await page!.evaluate(() => ({
      reading: document.querySelector("[data-scene-step]")?.textContent ?? "",
      logged: [...document.querySelectorAll('[data-scene-event="scenario"]')].map((node) => node.textContent ?? "")
    }));
    expect(filtered.reading).toMatch(/Aucune étape active/);
    expect(filtered.logged.at(-1) ?? "").toMatch(/Décision/);

    // The scene itself keeps its own control, in sync with the page's filter.
    expect(
      await page!.evaluate(
        () => document.querySelector<HTMLSelectElement>(".st-diagramSceneFigure-flowNavigator select")?.value ?? ""
      )
    ).toBe("scenario:entity:flow-decision");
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

  it("numbers the overview page's own scenario", async () => {
    // The same contract on the other diagram page, reached the way a visitor
    // does: the overview scene carries one scenario over the `Services` cards,
    // and the page controls the step. Open that container, then step.
    await page!.goto(`${origin}/components/diagram-scene-figure/`, { waitUntil: "load" });
    await page!.waitForSelector("#interactions", { timeout: 30_000 });
    // Two containers start closed (`defaultFolds` keeps one open): unfold
    // `Services` by clicking the fold toggle whose container holds the cards.
    await page!.waitForSelector(".st-diagramSceneFigure button[aria-expanded]", { timeout: 30_000 });
    await page!.waitForFunction(() => document.querySelectorAll(".st-diagramSceneFigure .st-diagramZone").length > 0, undefined, {
      timeout: 20_000
    });

    const navigator = ".st-diagramSceneFigure-flowNavigator";
    await page!.waitForSelector(navigator, { timeout: 30_000 });
    // The navigator paints "previous", the step readout, "next": position
    // addresses them without depending on the label text.
    await page!.click(`${navigator} button:nth-of-type(2)`);
    await page!.waitForFunction(
      () => (document.querySelector("[data-scene-step]")?.textContent ?? "").includes("relation:flow.overview.1"),
      undefined,
      { timeout: 20_000 }
    );
    const state = await page!.evaluate((selector) => ({
      pressed: [...document.querySelectorAll('[data-flow-badge][aria-pressed="true"]')].map(
        (node) => node.getAttribute("data-flow-badge") ?? ""
      ),
      reading: document.querySelector("[data-scene-step]")?.textContent ?? "",
      logged: [...document.querySelectorAll('[data-scene-event="step"]')].map((node) => node.textContent ?? "")
    }), navigator);
    expect(state.pressed).toEqual(["occurrence:r.flow.overview.1"]);
    expect(state.reading).toContain("ordinal: 0");
    expect(state.logged.at(-1) ?? "").toMatch(/Requête · du domaine à la donnée/);
  }, 60_000);
});
