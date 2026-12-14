/**
 * Browser witness for the ERD card paint on the built docs page (ERD
 * DESIGN-r2 §4, F1/F2 of the preview report of PR #445).
 *
 * The jsdom parity suite proves the parsed namespace; this proves the picture a
 * reader gets on the shipped page `/components/diagram-erd`, at 1440 CSS px,
 * from the used geometry of the painted DOM:
 *
 * - every card paints the frame its plan computed (`data-erd-card-width` ×
 *   `data-erd-card-height`), scaled by the camera zoom, within 2 CSS px — an
 *   ERD card injected where the HTML parser owns the fragment paints a short
 *   wide text run instead (361 × 44 for a 320 × 180 plan);
 * - the crow's feet sit on the table edges: no marker vertex falls inside a
 *   card, and every marker reaches its card border within the marker geometry
 *   (`near 6`, `apex 11`, `toe 2` world units) at the painted scale;
 * - the annex table `.st-diagramErd-fallback` is clipped to a 1 px box while
 *   its text stays in the document for assistive technology.
 *
 * Run after building the docs site:
 *   CHROME_BIN=/snap/bin/chromium node packages/components-svelte/tests/browser/erd-docs.browser.test.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const PACKAGE_DIR = fileURLToPath(new URL("../../", import.meta.url));
const REPO_ROOT = join(PACKAGE_DIR, "..", "..");
const DOCS_BUILD = join(REPO_ROOT, "apps", "docs", "build");
const PAGE_PATH = "/components/diagram-erd";
const VIEWPORT = { width: 1440, height: 900 };
/** The scene of the page: a four-table order schema with three relationships. */
const TABLES = 4;
const RELATIONS = 3;
/** The plan box of this page at 1440 (DESIGN-r2 §4.1 grid width 320 → 16:9). */
const PLAN = { width: 320, height: 180 };
/** Paint tolerance of a card against its plan box, in CSS px. */
const PAINT_TOLERANCE = 2;
/** Clearance of a marker against its card, in world units, from
 *  `ERD_MARKER_GEOMETRY` (packages/diagram-canvas/src/presentation/erd.ts): the
 *  toe of a crow's foot reaches 2 units of the edge, the bar of a `1` end sits 6
 *  units off it. Scaled by the camera zoom, they are the painted clearances. */
const MARKER_CLEARANCE = { many: 2, one: 6 };
/** Paint tolerance of a marker clearance, in CSS px. */
const MARKER_TOLERANCE = 2;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json"
};

function needDocsBuild() {
  const page = join(DOCS_BUILD, "components", "diagram-erd.html");
  if (!existsSync(page)) {
    console.error(
      `FAIL build: ${page} missing — build the docs site first ` +
        "(npm run build in apps/docs, with a current packages/components-svelte/dist)",
    );
    process.exit(1);
  }
  return page;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    "/snap/bin/chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable"
  ].filter(Boolean);
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    for (const entry of readdirSync(cache)) {
      if (!entry.startsWith("chromium-")) continue;
      for (const tail of ["chrome-linux/chrome", "chrome-linux64/chrome", "chrome-linux/headless_shell"]) {
        candidates.push(join(cache, entry, tail));
      }
    }
  }
  for (const candidate of candidates) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      // next candidate
    }
  }
  console.error("FAIL chrome: no Chromium binary found — set CHROME_BIN");
  process.exit(1);
}

function serve(root) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const clean = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    const candidates = [join(root, clean), join(root, clean, "index.html"), join(root, `${clean}.html`)];
    const file = candidates.find(candidate => existsSync(candidate) && statSync(candidate).isFile());
    if (file === undefined) {
      response.writeHead(404, { "content-type": "text/plain" }).end("not found");
      return;
    }
    response.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store"
    });
    response.end(readFileSync(file));
  });
  return new Promise(resolve => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

/**
 * Read the painted DOM. Every number is measured from the page: the plan box
 * from the card's own plan attributes, the painted box from
 * `getBoundingClientRect`, and the marker vertices from the path data pushed
 * through the element's screen matrix — never from a count or a class name.
 */
const MEASURE = () => {
  const figure = document.querySelector(".st-diagramSceneFigure");
  const zoom = Number(figure?.getAttribute("data-zoom") ?? Number.NaN);
  const box = element => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  };
  const cards = [...document.querySelectorAll("[data-erd-card]")].map(card => ({
    isSvg: card instanceof SVGElement && card.namespaceURI === "http://www.w3.org/2000/svg",
    viewBox: card.closest("svg")?.getAttribute("viewBox") ?? null,
    title: card.querySelector("[data-erd-title]")?.textContent ?? "",
    fields: card.querySelectorAll("[data-erd-field]").length,
    texts: card.querySelectorAll("text").length,
    keys: [...card.querySelectorAll("[data-erd-key]")].map(node => node.getAttribute("data-erd-key")),
    plan: {
      width: Number(card.getAttribute("data-erd-card-width")),
      height: Number(card.getAttribute("data-erd-card-height"))
    },
    painted: box(card)
  }));
  const nodes = [...document.querySelectorAll('[data-scene-kind="erd"]')].length;
  const vertices = element => {
    const matrix = element.getScreenCTM();
    if (matrix === null) return [];
    const toScreen = (x, y) => ({
      x: matrix.a * x + matrix.c * y + matrix.e,
      y: matrix.b * x + matrix.d * y + matrix.f
    });
    if (element.localName === "circle") {
      return [toScreen(Number(element.getAttribute("cx")), Number(element.getAttribute("cy")))];
    }
    const numbers = (element.getAttribute("d") ?? "").match(/-?[0-9.eE+]+/g) ?? [];
    const out = [];
    for (let index = 0; index + 1 < numbers.length; index += 2) {
      out.push(toScreen(Number(numbers[index]), Number(numbers[index + 1])));
    }
    return out;
  };
  const markers = [...document.querySelectorAll("[data-erd-marker]")].map(marker => ({
    cardinality: marker.getAttribute("data-erd-marker"),
    vertices: [...marker.querySelectorAll("path, circle")].flatMap(vertices)
  }));
  const fallback = document.querySelector(".st-diagramErd-fallback");
  const fallbackStyle = fallback === null ? null : getComputedStyle(fallback);
  return {
    zoom,
    cards,
    nodes,
    markers,
    fallback:
      fallback === null
        ? null
        : {
            box: box(fallback),
            clipPath: fallbackStyle.clipPath,
            overflow: fallbackStyle.overflow,
            position: fallbackStyle.position,
            rows: fallback.querySelectorAll("tr").length,
            text: (fallback.textContent ?? "").replace(/\s+/g, " ").trim()
          }
  };
};

/** Distance from a point to a rectangle: 0 inside, the gap outside. */
const distanceTo = (point, rectangle) => {
  const dx = Math.max(rectangle.x - point.x, 0, point.x - (rectangle.x + rectangle.width));
  const dy = Math.max(rectangle.y - point.y, 0, point.y - (rectangle.y + rectangle.height));
  return Math.hypot(dx, dy);
};

const page = needDocsBuild();
const { server, port } = await serve(DOCS_BUILD);
let browser;
const failures = [];
const check = (label, run) => {
  try {
    run();
    console.log(`ok ${label}`);
  } catch (error) {
    failures.push(`${label}: ${error.message}`);
    console.error(`FAIL ${label} — ${error.message}`);
  }
};
try {
  console.log(`serving ${DOCS_BUILD} on 127.0.0.1:${port}`);
  const executablePath = findChrome();
  console.log(`browser ${executablePath}`);
  browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"]
  });
  const tab = await browser.newPage();
  const errors = [];
  tab.on("pageerror", error => errors.push(String(error?.message ?? error)));
  tab.on("console", message => {
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) {
      errors.push(message.text());
    }
  });
  await tab.setViewport({ ...VIEWPORT, deviceScaleFactor: 1 });
  await tab.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await tab.goto(`http://127.0.0.1:${port}${PAGE_PATH}`, { waitUntil: "networkidle2", timeout: 120_000 });
  await tab.waitForFunction(
    expected => document.querySelectorAll("[data-erd-card]").length >= expected,
    { timeout: 60_000, polling: 100 },
    TABLES
  );
  await tab.evaluate(() => document.fonts.ready.then(() => true));
  await new Promise(resolve => setTimeout(resolve, 400));
  const report = await tab.evaluate(MEASURE);
  console.log(
    `page ${PAGE_PATH} @${VIEWPORT.width} zoom=${report.zoom} ` +
      `cards=${report.cards.length} nodes=${report.nodes} markers=${report.markers.length} ` +
      `plan=${report.cards[0]?.plan.width}x${report.cards[0]?.plan.height} ` +
      `painted=${report.cards[0]?.painted.width.toFixed(1)}x${report.cards[0]?.painted.height.toFixed(1)}`,
  );

  check("zero console/page errors", () => assert.deepEqual(errors, []));
  check("the figure is painted at a known zoom", () => {
    assert.ok(Number.isFinite(report.zoom) && report.zoom > 0, `zoom ${report.zoom}`);
  });
  check("every painted node is a card", () => {
    assert.equal(report.cards.length, TABLES, `cards ${report.cards.length}`);
    assert.equal(report.nodes, TABLES, `nodes ${report.nodes}`);
  });
  check("the card is an SVG `<g>` inside an `<svg>` whose viewBox is its plan box", () => {
    for (const [index, card] of report.cards.entries()) {
      assert.equal(card.isSvg, true, `card ${index} (${card.title}) is not in the SVG namespace`);
      assert.equal(card.viewBox, `0 0 ${card.plan.width} ${card.plan.height}`, `card ${index} viewBox ${card.viewBox}`);
      assert.ok(card.texts > 1, `card ${index} paints ${card.texts} text runs`);
    }
  });
  check("every card paints its frame at the plan box of the page (320 × 180)", () => {
    for (const [index, card] of report.cards.entries()) {
      assert.deepEqual(card.plan, PLAN, `card ${index} plan ${JSON.stringify(card.plan)}`);
    }
  });
  check(`every card's painted box matches its plan box within ${PAINT_TOLERANCE} px`, () => {
    for (const [index, card] of report.cards.entries()) {
      for (const axis of ["width", "height"]) {
        const planned = card.plan[axis] * report.zoom;
        const painted = card.painted[axis];
        assert.ok(
          Math.abs(painted - planned) <= PAINT_TOLERANCE,
          `card ${index} (${card.title}) ${axis} ${painted.toFixed(1)} vs plan ${planned.toFixed(1)}`
        );
      }
    }
  });
  check("every card paints its title, its key rows and its field rows", () => {
    for (const [index, card] of report.cards.entries()) {
      assert.ok(card.title.trim() !== "", `card ${index} paints no title`);
      assert.ok(card.keys.length > 0, `card ${index} (${card.title}) paints no PK/FK badge`);
      assert.ok(card.fields > 0, `card ${index} (${card.title}) paints no field row`);
    }
  });
  check("two crow's feet per relationship", () => {
    assert.equal(report.markers.length, RELATIONS * 2, `markers ${report.markers.length}`);
  });
  check("no crow's-foot vertex falls inside a table", () => {
    for (const [index, marker] of report.markers.entries()) {
      assert.ok(marker.vertices.length > 0, `marker ${index} (${marker.cardinality}) paints no geometry`);
      for (const vertex of marker.vertices) {
        for (const card of report.cards) {
          const inside =
            vertex.x > card.painted.x + 0.5 &&
            vertex.x < card.painted.x + card.painted.width - 0.5 &&
            vertex.y > card.painted.y + 0.5 &&
            vertex.y < card.painted.y + card.painted.height - 0.5;
          assert.equal(inside, false, `marker ${index} (${marker.cardinality}) vertex ${vertex.x.toFixed(1)},${vertex.y.toFixed(1)} inside « ${card.title} »`);
        }
      }
    }
  });
  check(`every crow's foot reaches its table edge at its designed clearance (${MARKER_TOLERANCE} px)`, () => {
    for (const [index, marker] of report.markers.entries()) {
      const gap = Math.min(...marker.vertices.flatMap(vertex => report.cards.map(card => distanceTo(vertex, card.painted))));
      const designed = MARKER_CLEARANCE[marker.cardinality.endsWith("n") ? "many" : "one"] * report.zoom;
      assert.ok(
        Math.abs(gap - designed) <= MARKER_TOLERANCE,
        `marker ${index} (${marker.cardinality}) sits ${gap.toFixed(1)} px off the nearest table edge, designed ${designed.toFixed(1)} px`
      );
    }
  });
  check("the annex table is clipped, not printed under the figure", () => {
    const fallback = report.fallback;
    assert.notEqual(fallback, null, "no .st-diagramErd-fallback in the document");
    assert.ok(fallback.box.width <= 2 && fallback.box.height <= 2, `box ${fallback.box.width}x${fallback.box.height}`);
    assert.equal(fallback.clipPath, "inset(50%)", `clip-path ${fallback.clipPath}`);
    assert.equal(fallback.overflow, "hidden", `overflow ${fallback.overflow}`);
    assert.equal(fallback.position, "absolute", `position ${fallback.position}`);
  });
  check("the annex table stays in the document for assistive technology", () => {
    const fallback = report.fallback;
    assert.ok(fallback.rows > 0, `rows ${fallback.rows}`);
    assert.ok(fallback.text.includes("Entity") && fallback.text.includes("Foreign key"), `text « ${fallback.text.slice(0, 80)} »`);
  });
} finally {
  if (browser !== undefined) await browser.close();
  server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} failure(s)`);
  process.exitCode = 1;
} else {
  console.log("\nERD card paint on the built docs page: pass");
}
