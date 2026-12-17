/**
 * Lazy profile painter scenarios for the Focus kit — the built kit, both
 * loading modes, a dossier that mixes six diagram profiles.
 *
 * `tests/focus-kit-lazy-painters.test.ts` proves the loaders and the mount in
 * isolation, but jsdom never runs the built kit's own dynamic import under a
 * strict CSP, and never opens the standalone `file://` artifact assembled
 * from the built painter chunks. The eight scenarios below are the
 * reproducible form of the local Chromium checks reported on PR #455:
 *
 *   1. HTTP healthy            — only the five painter chunks the mixed
 *                                dossier needs are fetched, all six diagrams
 *                                paint.
 *   2. HTTP missing chunk      — `renderer/painters/erd.js` answers 404: the
 *                                ERD diagram degrades to a visible alert and
 *                                the other five paint.
 *   3. HTTP throwing factory   — the state chunk imports but its default
 *                                factory throws: only the lifecycle diagram
 *                                degrades.
 *   4. HTTP wrong-shape chunk  — the erd chunk loads and runs but exports a
 *                                stale subset (no `renderErdCardSvg`): the
 *                                shape check must fail it like a 404 instead
 *                                of letting a TypeError abort the mount.
 *   5. Offline healthy         — the assembled single file paints all six with
 *                                zero network requests under its hash-only
 *                                CSP.
 *   6. Offline missing factory — the erd chunk is absent from the artifact:
 *                                only the ERD diagram degrades.
 *   7. Offline throwing factory — the embedded state factory throws: only the
 *                                lifecycle diagram degrades.
 *   8. Offline wrong-shape factory — the embedded erd factory returns an empty
 *                                object: only the ERD diagram degrades.
 *
 * Run after the elements package is built (build:browser + build:node):
 *   CHROME_BIN=/snap/bin/chromium node packages/elements/tests/browser/focus-kit-lazy-painters.browser.test.mjs
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { join } = path;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, "..", "..");
const WORKTREE_ROOT = path.resolve(PACKAGE_DIR, "..", "..");
const KIT_DIR = join(PACKAGE_DIR, "dist", "focus-kit");
const KIT_ENTRY = join(PACKAGE_DIR, "dist", "focus-kit.js");
const KIT_MANIFEST_PATH = join(PACKAGE_DIR, "dist", "focus-kit-manifest.json");
const DIAGRAM_SOURCE_ENTRY = join(PACKAGE_DIR, "dist", "focus-diagrams", "diagram-source.js");
const FIXTURES = join(PACKAGE_DIR, "tests", "fixtures");
const ARCHIMATE_ORG_FIXTURE = join(WORKTREE_ROOT, "packages", "diagram-canvas", "tests", "fixtures",
  "archimate-sparx", "organization.scene.json");

const PROFILE_PAINTERS = ["archimate", "erd", "process", "sequence", "state"];
const DIAGRAM_IDS = ["diagram-1", "diag-archimate", "diag-erd", "diag-process", "diag-sequence", "diag-state"];

/**
 * The one class each painter leaves once it has laid out its own scene: the
 * generic card is painted by the base kit, the five others only exist after
 * the matching profile painter ran.
 */
const PAINTER_MARKERS = {
  "diagram-1": "st-diagramCard",
  "diag-archimate": "st-diagramArchimateCard",
  "diag-erd": "st-diagramErdCard",
  "diag-process": "st-diagramProcessBox",
  "diag-sequence": "st-diagramSequence",
  "diag-state": "st-diagramStateCard",
};

/**
 * The sequence painter puts its fonts and ink on the SVG root as a `style`
 * attribute. Under the strict row that attribute needs its own hash, and the
 * Focus kit only allows the process card's value, so a mixed dossier sees
 * exactly this one `style-src-attr` refusal. Every other directive must stay
 * silent — that is what proves the hash-gated painter modules ran.
 */
const SEQUENCE_SVG = 'svg.st-diagramSequence';

/** Same strict row the chromium-suite serves the Focus kit pages under. */
const FOCUS_STRICT_CSP = [
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'none'",
  "style-src-attr 'unsafe-hashes' 'sha256-wXq2cG6OxHVpXnhG+zCYsNqgC7yckFuExFIqRbuuMLI='",
].join("; ");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

const SHA256 = (text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  "/snap/bin/chromium",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
].filter(Boolean);

function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      /* next */
    }
  }
  throw new Error("No Chromium binary found. Set CHROME_BIN. Tried: " + CHROME_CANDIDATES.join(", "));
}

const failures = [];
const measurements = [];
function fail(label, message) {
  failures.push(`${label}: ${message}`);
  console.error(`FAIL ${label}: ${message}`);
}
function ok(label) {
  console.log(`ok ${label}`);
}
function assert(condition, label, message) {
  if (!condition) fail(label, message);
  return Boolean(condition);
}
function record(label, value) {
  measurements.push(`${label}: ${value}`);
  console.log(`measured ${label}: ${value}`);
}
/** Long request/style dumps would drown the CI log: keep the head. */
function brief(value, limit = 300) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit)}… (${text.length} chars)` : text;
}

// ---------------------------------------------------------------------------
// Step 1 — the built kit under test.
// ---------------------------------------------------------------------------

const KIT_ASSETS = [
  "index.html",
  "renderer/dossier.js",
  "renderer/dossier.css",
  ...PROFILE_PAINTERS.map((key) => `renderer/painters/${key}.js`),
];
const missingAssets = [
  ...KIT_ASSETS.map((asset) => join(KIT_DIR, asset)),
  KIT_ENTRY,
  KIT_MANIFEST_PATH,
  DIAGRAM_SOURCE_ENTRY,
].filter((file) => !existsSync(file));
if (missingAssets.length > 0) {
  throw new Error(
    "The built kit is missing. Build it first with\n" +
    "  npm run build -w @sentropic/design-system-elements\n" +
    "(or run this script after the CI steps that build elements). Missing:\n  " +
    missingAssets.join("\n  "),
  );
}

const { assembleStandaloneDossier } = await import(pathToFileURL(KIT_ENTRY).href);
const { resolveDossierScene } = await import(pathToFileURL(DIAGRAM_SOURCE_ENTRY).href);
const { baseDigest, canonicalJson } = await import("@sentropic/focus/editing");
const { buildDossierViews } = await import("@sentropic/design-system-elements/dossier-views");
const kitManifest = JSON.parse(readFileSync(KIT_MANIFEST_PATH, "utf8"));

// ---------------------------------------------------------------------------
// Step 2 — one dossier mixing six profiles, prepared like a publisher would.
// ---------------------------------------------------------------------------

const decisionV1 = JSON.parse(readFileSync(join(FIXTURES, "focus-artifact", "decision-v1.json"), "utf8"));
const archimateOrg = JSON.parse(readFileSync(ARCHIMATE_ORG_FIXTURE, "utf8"));

function sceneFromMermaid(id, alt, source) {
  return resolveDossierScene({ kind: "diagram", id, targetRef: decisionV1.ref, alt, syntax: "mermaid", source });
}

function erdScene() {
  return sceneFromMermaid("diag-erd", "Order data model", [
    "erDiagram",
    "customer {",
    "  uuid id PK",
    "  string email",
    "}",
    "order {",
    "  uuid id PK",
    "  uuid customer_id FK",
    "}",
    'customer ||--o{ order : "places"',
  ].join("\n"));
}

function processScene() {
  return sceneFromMermaid("diag-process", "Approval workflow", [
    "flowchart LR",
    'intake["Intake"]',
    'review["Review"]',
    "intake -->|Submit| review",
  ].join("\n"));
}

function sequenceScene() {
  const participant = (id, name, order) => ({
    id, profile: "sequence@1", type: "participant", attributes: { name: { kind: "text", value: name }, order: { kind: "quantity", value: order, unit: "index" } },
  });
  return {
    documentId: "document:lazy-seq",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["sequence@1"],
    typeDefinitions: {},
    entities: { "entity:client": participant("entity:client", "Client", 0), "entity:api": participant("entity:api", "API", 1) },
    relations: {
      "relation:client.api": {
        id: "relation:client.api",
        profile: "sequence@1",
        type: "message",
        endpoints: [{ role: "from", target: "entity:client" }, { role: "to", target: "entity:api" }],
        attributes: { label: { kind: "text", value: "GET /dossier" }, kind: { kind: "enum", value: "sync" }, step: { kind: "quantity", value: 0, unit: "index" } },
      },
    },
    ports: {},
    resources: {},
    extensions: [],
  };
}

function stateScene() {
  const state = (id, name, kind) => ({
    id, profile: "state@1", type: "state", attributes: { name: { kind: "text", value: name }, kind: { kind: "enum", value: kind } },
  });
  return {
    documentId: "document:lazy-state",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["state@1"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [],
    entities: { "entity:draft": state("entity:draft", "Draft", "initial"), "entity:approved": state("entity:approved", "Approved", "final") },
    relations: {
      "relation:draft.approved": {
        id: "relation:draft.approved",
        profile: "state@1",
        type: "transition",
        endpoints: [{ role: "source", target: "entity:draft" }, { role: "target", target: "entity:approved" }],
        attributes: { event: { kind: "text", value: "sign off" } },
      },
    },
  };
}

const mixedDossier = {
  ...decisionV1,
  sections: [
    ...decisionV1.sections,
    { kind: "diagram", id: "diag-archimate", targetRef: decisionV1.ref, syntax: "mermaid", source: "scene:archimate", alt: archimateOrg.title, scene: archimateOrg.scene },
    { kind: "diagram", id: "diag-erd", targetRef: decisionV1.ref, syntax: "mermaid", source: "scene:erd", alt: "Order data model", scene: erdScene() },
    { kind: "diagram", id: "diag-process", targetRef: decisionV1.ref, syntax: "mermaid", source: "scene:process", alt: "Approval workflow", scene: processScene() },
    { kind: "diagram", id: "diag-sequence", targetRef: decisionV1.ref, syntax: "mermaid", source: "scene:sequence", alt: "Checkout sequence", scene: sequenceScene() },
    { kind: "diagram", id: "diag-state", targetRef: decisionV1.ref, syntax: "mermaid", source: "scene:state", alt: "Review lifecycle", scene: stateScene() },
  ],
};

const views = buildDossierViews(mixedDossier, kitManifest);
if (views === undefined) throw new Error("The mixed-profile dossier produced no views companion");
const companion = {
  document: canonicalJson(mixedDossier),
  manifest: canonicalJson({
    contract: "focus-dossier/1",
    document: { digest: views.documentDigest },
    renderer: { digest: views.rendererDigest },
    derived: [{
      path: "views.json",
      digest: baseDigest(views),
      bytes: Buffer.byteLength(canonicalJson(views)),
      mimeType: "application/json",
    }],
  }),
  views: canonicalJson(views),
};

// ---------------------------------------------------------------------------
// Step 3 — the eight scenarios, in both loading modes.
// ---------------------------------------------------------------------------

const THROWING_FACTORY = "state painter factory exploded";
/** A half-deployed kit: the chunk loads, its factory runs, the exports are stale. */
const WRONG_SHAPE_HTTP_CHUNK = "export default () => ({ layoutErd: () => ({}) });\n";
/** The same class through an embedded factory: nothing usable at all. */
const WRONG_SHAPE_OFFLINE_FACTORY = "() => ({})";

/**
 * The offline artifact ships one inline module per painter chunk. Three
 * scenarios mutate it the way a broken deployment would, so the standalone
 * page still runs under its own hash-only CSP:
 *   - a missing chunk drops its `<script>` and its `script-src` hash;
 *   - a throwing factory appends an override of the registry entry and
 *     re-hashes that one script;
 *   - a wrong-shape factory likewise swaps the registry entry for one that
 *     returns an object missing every export.
 */
function moduleScripts(html) {
  return [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)]
    .map((match) => ({ tag: match[0], code: match[1] }));
}

function escapeForScript(code) {
  return code.replace(/<\/script/gi, "<\\/script");
}

function offlineArtifact({ drop, throwFactory, wrongShapeFactory }) {
  let html = assembleStandaloneDossier({
    document: companion.document,
    manifest: companion.manifest,
    views: companion.views,
  });
  const scripts = moduleScripts(html);
  const mutated = drop ?? throwFactory ?? wrongShapeFactory ?? "healthy";
  assert(scripts.length === PROFILE_PAINTERS.length + 1, `offline artifact: ${mutated}`,
    `expected ${PROFILE_PAINTERS.length + 1} inline modules, saw ${scripts.length}`);

  if (drop !== undefined) {
    const code = escapeForScript(readFileSync(join(KIT_DIR, "renderer", "painters", `${drop}.js`), "utf8"));
    const tag = `<script type="module">${code}</script>`;
    assert(html.split(tag).length === 2, `offline artifact: drop ${drop}`, "the painter chunk tag is not present exactly once");
    html = html.replace(tag, "");
    const hash = SHA256(code);
    assert(html.split(hash).length === 2, `offline artifact: drop ${drop}`, "the painter chunk CSP hash is not present exactly once");
    html = html.replace(` ${hash}`, "");
  }

  const replacement = throwFactory !== undefined
    ? { key: throwFactory, factory: `() => { throw new Error(${JSON.stringify(THROWING_FACTORY)}); }` }
    : wrongShapeFactory !== undefined
      ? { key: wrongShapeFactory, factory: WRONG_SHAPE_OFFLINE_FACTORY }
      : undefined;
  if (replacement !== undefined) {
    const { key, factory } = replacement;
    const code = escapeForScript(readFileSync(join(KIT_DIR, "renderer", "painters", `${key}.js`), "utf8"));
    const override = `\n;(globalThis.__stFocusPainterFactories ??= Object.create(null))[${JSON.stringify(key)}] = ${factory};\n`;
    const tag = `<script type="module">${code}</script>`;
    assert(html.split(tag).length === 2, `offline artifact: ${mutated}`, "the painter chunk tag is not present exactly once");
    const patched = `${code}${override}`;
    html = html.replace(tag, `<script type="module">${patched}</script>`);
    const before = SHA256(code);
    const after = SHA256(patched);
    assert(html.split(before).length === 2, `offline artifact: ${mutated}`, "the painter chunk CSP hash is not present exactly once");
    html = html.replace(before, after);
  }

  assert(moduleScripts(html).length === PROFILE_PAINTERS.length + 1 - (drop === undefined ? 0 : 1),
    "offline artifact: script count", "the mutation changed the number of inline modules unexpectedly");
  return html;
}

const SCENARIOS = [
  {
    name: "http-healthy",
    mode: "http",
    expectedPainters: PROFILE_PAINTERS,
    degraded: undefined,
  },
  {
    name: "http-missing-chunk",
    mode: "http",
    expectedPainters: PROFILE_PAINTERS,
    missingChunk: "erd",
    degraded: { id: "diag-erd", painter: "erd", detail: /dynamically imported module|module script/i },
    allowedConsoleErrors: [/renderer\/painters\/erd\.js/],
  },
  {
    name: "http-throwing-factory",
    mode: "http",
    expectedPainters: PROFILE_PAINTERS,
    throwingFactory: "state",
    degraded: { id: "diag-state", painter: "state", detail: new RegExp(THROWING_FACTORY) },
  },
  {
    name: "http-wrong-shape-chunk",
    mode: "http",
    expectedPainters: PROFILE_PAINTERS,
    wrongShapeChunk: "erd",
    degraded: { id: "diag-erd", painter: "erd", detail: /renderErdCardSvg/ },
  },
  {
    name: "offline-healthy",
    mode: "offline",
    degraded: undefined,
  },
  {
    name: "offline-missing-factory",
    mode: "offline",
    drop: "erd",
    degraded: { id: "diag-erd", painter: "erd", detail: /Embedded painter "erd" is missing/ },
  },
  {
    name: "offline-throwing-factory",
    mode: "offline",
    throwFactory: "state",
    degraded: { id: "diag-state", painter: "state", detail: new RegExp(THROWING_FACTORY) },
  },
  {
    name: "offline-wrong-shape-factory",
    mode: "offline",
    wrongShapeFactory: "erd",
    degraded: { id: "diag-erd", painter: "erd", detail: /layoutErd/ },
  },
];

// The work dir holds the assembled standalone pages; the Chrome profile lives
// under the same short root so the singleton socket stays under the Unix
// socket path limit (same rule as chromium-suite.mjs).
const tempRoot = process.env.RUNNER_TEMP ?? join(WORKTREE_ROOT, "tmp");
mkdirSync(tempRoot, { recursive: true });
const work = mkdtempSync(join(tempRoot, "focus-lazy-"));
const chromiumRuntime = join(work, "runtime");
mkdirSync(chromiumRuntime, { recursive: true, mode: 0o700 });
const offlinePages = new Map();
for (const scenario of SCENARIOS.filter(({ mode }) => mode === "offline")) {
  const file = join(work, `${scenario.name}.html`);
  writeFileSync(file, offlineArtifact(scenario));
  offlinePages.set(scenario.name, file);
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const route = url.pathname.match(/^\/mixed\/([a-z0-9-]+)\/(.*)$/);
  if (url.pathname === "/favicon.ico") {
    // The kit index.html declares no icon; a real 204 keeps Chrome's 404 out
    // of the console without touching the built page bytes.
    response.writeHead(204);
    response.end();
    return;
  }
  if (route === null) {
    response.writeHead(404);
    response.end("no such page");
    return;
  }
  const [, name, asset] = route;
  const scenario = SCENARIOS.find((candidate) => candidate.name === name);
  if (scenario === undefined || scenario.mode !== "http") {
    response.writeHead(404);
    response.end("no such scenario");
    return;
  }
  const headers = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
  };
  const send = (status, type, body, extra = {}) => {
    response.writeHead(status, { ...headers, ...extra, "content-type": type, "content-length": Buffer.byteLength(body) });
    response.end(body);
  };
  if (asset === "" || asset === "index.html") {
    send(200, MIME[".html"], readFileSync(join(KIT_DIR, "index.html")),
      { "content-security-policy": FOCUS_STRICT_CSP });
    return;
  }
  if (asset === "dossier.json" || asset === "focus.manifest.json" || asset === "views.json") {
    send(200, MIME[".json"], companion[{ "dossier.json": "document", "focus.manifest.json": "manifest", "views.json": "views" }[asset]]);
    return;
  }
  const painter = asset.match(/^renderer\/painters\/([a-z]+)\.js$/);
  if (painter !== null) {
    if (scenario.missingChunk === painter[1]) {
      send(404, "text/plain; charset=utf-8", "no such painter chunk");
      return;
    }
    if (scenario.throwingFactory === painter[1]) {
      send(200, MIME[".js"], `export default () => { throw new Error(${JSON.stringify(THROWING_FACTORY)}); };\n`);
      return;
    }
    if (scenario.wrongShapeChunk === painter[1]) {
      send(200, MIME[".js"], WRONG_SHAPE_HTTP_CHUNK);
      return;
    }
  }
  const file = join(KIT_DIR, asset);
  if (!file.startsWith(KIT_DIR + path.sep) || !existsSync(file)) {
    send(404, "text/plain; charset=utf-8", "no such asset");
    return;
  }
  send(200, MIME[path.extname(file)] ?? "application/octet-stream", readFileSync(file));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

// ---------------------------------------------------------------------------
// Step 4 — Chromium.
// ---------------------------------------------------------------------------

const puppeteer = await import("puppeteer-core");
let browser;
process.exitCode = 0;
try {
  browser = await puppeteer.default.launch({
    executablePath: findChrome(),
    headless: "new",
    userDataDir: join(work, "profile"),
    env: { ...process.env, TMPDIR: work, XDG_RUNTIME_DIR: chromiumRuntime },
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  });

  async function openPage(url, { offline = false } = {}) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.setCacheEnabled(false);
    const consoleErrors = [];
    const requests = [];
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const location = message.location();
      consoleErrors.push({ text: message.text(), url: location?.url ?? "" });
    });
    page.on("pageerror", (error) => consoleErrors.push({ text: String(error?.message ?? error), url: "" }));
    await page.evaluateOnNewDocument(() => {
      window.__stViolations = [];
      window.__stReady = 0;
      document.addEventListener("st-dossier-ready", () => {
        window.__stReady += 1;
      });
      document.addEventListener("securitypolicyviolation", (event) => {
        window.__stViolations.push({ directive: event.violatedDirective, blocked: event.blockedURI || "" });
      });
    });
    page.on("request", (request) => requests.push(request.url()));
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const target = new URL(request.url());
      if (["http:", "https:"].includes(target.protocol) && (offline || target.origin !== BASE)) {
        request.abort("blockedbyclient");
        return;
      }
      request.continue();
    });
    const response = await page.goto(offline ? url : `${BASE}${url}`, { waitUntil: "load", timeout: 60000 });
    return {
      page,
      response,
      consoleErrors,
      requests,
      async violations() {
        return page.evaluate(() => window.__stViolations);
      },
      async close() {
        await page.close();
      },
    };
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function waitFor(page, fn, timeout, label) {
    const start = Date.now();
    for (;;) {
      let value;
      try {
        value = await page.evaluate(`Boolean((${fn})())`);
      } catch {
        /* page navigated? keep waiting */
      }
      if (value) return value;
      if (Date.now() - start > timeout) throw new Error(`timeout waiting for ${label}`);
      await sleep(120);
    }
  }

  /** One observed page: figures, painter evidence, alerts, CSP and network. */
  const SNAPSHOT = `(() => {
    const figures = [...document.querySelectorAll("[data-st-diagram]")].map((figure) => {
      const alert = figure.querySelector("[data-st-diagram-error][role='alert']");
      const html = figure.innerHTML;
      return {
        id: figure.dataset.stDiagram || "",
        svg: figure.querySelector("svg") !== null,
        markers: ${JSON.stringify(Object.values(PAINTER_MARKERS))}.filter((name) => html.includes(name)),
        alert: alert === null ? null : {
          painters: alert.getAttribute("data-st-failed-painters"),
          text: alert.textContent || "",
        },
      };
    });
    return {
      title: document.querySelector("header h1")?.textContent ?? "",
      busy: document.querySelector("[data-st-dossier-page]")?.hasAttribute("aria-busy") ?? null,
      failedBanner: (document.body.textContent || "").includes("The dossier could not be loaded."),
      figures,
      ready: window.__stReady,
    };
  })()`;

  const EXPECTED_MARKERS = PAINTER_MARKERS;

  for (const scenario of SCENARIOS) {
    const label = `lazy painters ${scenario.name}`;
    const failuresBefore = failures.length;
    const offline = scenario.mode === "offline";
    const url = offline ? pathToFileURL(offlinePages.get(scenario.name)).href : `/mixed/${scenario.name}/`;
    const observed = await openPage(url, { offline });
    try {
      await waitFor(observed.page, "() => window.__stReady > 0", 30000, `${label}: st-dossier-ready`);
      const snapshot = await observed.page.evaluate(SNAPSHOT);
      const violations = await observed.violations();

      assert(snapshot.ready === 1, `${label}: ready event`, `expected one st-dossier-ready, saw ${snapshot.ready}`);
      assert(!snapshot.busy, `${label}: mount settled`, "the dossier page is still aria-busy");
      assert(!snapshot.failedBanner, `${label}: no fatal banner`, "the dossier failed to load entirely");
      assert(snapshot.title === mixedDossier.title, `${label}: title`, `rendered title is ${JSON.stringify(snapshot.title)}`);
      assert(snapshot.figures.length === DIAGRAM_IDS.length, `${label}: figures`,
        `expected ${DIAGRAM_IDS.length} diagram figures, saw ${snapshot.figures.length}: ${snapshot.figures.map(({ id }) => id).join(",")}`);

      for (const id of DIAGRAM_IDS) {
        const figure = snapshot.figures.find((candidate) => candidate.id === id);
        if (!assert(figure !== undefined, `${label}: ${id} rendered`, "no [data-st-diagram] figure for this section")) continue;
        const degraded = scenario.degraded?.id === id;
        if (degraded) {
          const alert = figure.alert;
          assert(figure.svg === false, `${label}: ${id} degraded`, "the degraded diagram still paints an SVG");
          if (!assert(alert !== null, `${label}: ${id} degraded`, "no [data-st-diagram-error][role=alert] visible")) continue;
          assert(alert.painters === scenario.degraded.painter, `${label}: ${id} degraded`,
            `data-st-failed-painters is ${JSON.stringify(alert.painters)}, expected ${JSON.stringify(scenario.degraded.painter)}`);
          assert(scenario.degraded.detail.test(alert.text), `${label}: ${id} degraded`,
            `the alert does not name the failure: ${JSON.stringify(alert.text)}`);
        } else {
          assert(figure.svg === true, `${label}: ${id} painted`, "the diagram has no SVG");
          assert(figure.alert === null, `${label}: ${id} painted`, `the diagram degraded: ${JSON.stringify(figure.alert)}`);
          assert(figure.markers.includes(EXPECTED_MARKERS[id]), `${label}: ${id} painted`,
            `the ${id} painter left no marker (saw ${JSON.stringify(figure.markers)})`);
        }
      }

      const allowed = [/^Applying inline style violates/, ...(scenario.allowedConsoleErrors ?? [])];
      const unexpected = observed.consoleErrors.filter(({ text, url }) =>
        !allowed.some((pattern) => pattern.test(text) || pattern.test(url)));
      assert(unexpected.length === 0, `${label}: console clean`, brief(unexpected.slice(0, 3)));

      const sequenceStyle = await observed.page.evaluate(
        `document.querySelector(${JSON.stringify(`[data-st-diagram="diag-sequence"] ${SEQUENCE_SVG}`)})?.getAttribute("style") ?? null`);
      const styleViolations = violations.filter(({ directive }) => directive === "style-src-attr");
      const otherViolations = violations.filter(({ directive }) => directive !== "style-src-attr");
      assert(otherViolations.length === 0, `${label}: CSP clean`, brief(otherViolations));
      const expectedStyleViolations = sequenceStyle === null ? 0 : 1;
      assert(styleViolations.length === expectedStyleViolations, `${label}: CSP style-src-attr`,
        `expected ${expectedStyleViolations} refused presentation style, saw ${brief(styleViolations)}`);
      if (sequenceStyle !== null) {
        const sequenceHash = `sha256-${createHash("sha256").update(sequenceStyle).digest("base64")}`;
        const refused = observed.consoleErrors
          .map(({ text }) => /hash\s*\('(sha256-[^']+)'\)/.exec(text)?.[1])
          .filter((hash) => hash !== undefined);
        assert(refused.includes(sequenceHash), `${label}: CSP style-src-attr`,
          `the browser did not name the sequence style hash ${sequenceHash}; named ${brief(refused)}`);
        record(`${label} refused style`, sequenceHash);
      }

      const painterRequests = observed.requests.filter((request) => request.includes("/renderer/painters/"));
      if (offline) {
        const remote = observed.requests.filter((request) => /^(https?|blob):/.test(request));
        assert(remote.length === 0, `${label}: offline`, `the standalone page reached the network: ${brief(remote)}`);
        assert(painterRequests.length === 0, `${label}: offline`, "the standalone page fetched a painter chunk");
        const files = observed.requests.filter((request) => request.startsWith("file:"));
        assert(files.length === 1 && files[0].startsWith("file:"), `${label}: offline`,
          `expected only the page itself to load, saw ${brief(files)}`);
        record(label, `${readFileSync(offlinePages.get(scenario.name)).length} bytes, ${files.length} file request`);
      } else {
        const requested = [...new Set(painterRequests.map((request) => request.split("/").pop().replace(/\.js$/, "")))].sort();
        assert(JSON.stringify(requested) === JSON.stringify(scenario.expectedPainters), `${label}: chunks on demand`,
          `requested ${brief(requested)}, expected ${brief(scenario.expectedPainters)}`);
        record(label, `${painterRequests.length} painter requests`);
      }
      if (failures.length === failuresBefore) ok(label);
    } catch (error) {
      fail(label, error instanceof Error ? error.message : String(error));
    } finally {
      await observed.close();
    }
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(work, { recursive: true, force: true });
}

console.log("");
console.log("MEASUREMENTS");
for (const line of measurements) console.log(`  ${line}`);
console.log("");
if (failures.length > 0) {
  console.error(`${failures.length} failure(s):`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Focus kit lazy painters: all eight scenarios green.");
}
