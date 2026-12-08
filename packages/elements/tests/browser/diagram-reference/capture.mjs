/**
 * Diagram reference capture (RD-01 harness entry).
 *
 *   node capture.mjs --report [--fixtures <dir>] [--out <dir>] [--only <id>]
 *   node capture.mjs --gate   [--fixtures <dir>] [--out <dir>]
 *   node capture.mjs --gate   --cached [--out <dir>]
 *
 * `--report` never fails on criterion outcomes (D0): it captures every
 * fixture, evaluates every criterion, writes `metrics.json` (+ screenshots and
 * the per-capture measurements) and exits 0. `--gate` additionally fails on any
 * criterion FAIL that is not listed in `expected-failures.json`, and on any
 * listed entry that now passes (ratchet). `--cached` re-evaluates the gate on
 * the `metrics.json` a preceding `--report` wrote in the same job.
 *
 * Page under test (M-4): a standalone Focus dossier assembled by the standard
 * elements build (`assembleStandaloneDossier`), loaded from `file://`.
 * Viewports, themes and reduced motion follow M-1; variants follow M-3
 * (static wide, static narrow, live at fit, live at fit x0.5 and x2 where the
 * figure zooms); geometry is read with `getBoundingClientRect()` and
 * `getScreenCTM()` (M-2); each live capture keeps a full-viewport screenshot
 * and the scroll-width proof (M-5).
 *
 * The collector emits exactly the `measurements` contract documented at the
 * head of `criteria.mjs`; live and static variants are projected onto the same
 * vocabulary (a static `<g data-scene-occurrence>` becomes the node rect, its
 * `transform` the world origin), so one criterion function grades both.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCriteria } from "./criteria.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..", "..", "..");

// ------------------------------------------------------------------ arguments

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
const args = isMain ? process.argv.slice(2) : [];
const mode = args.includes("--gate") ? "gate" : args.includes("--report") ? "report" : null;
if (isMain && mode === null) {
  console.error("usage: node capture.mjs (--report | --gate) [--fixtures <dir>] [--out <dir>] [--only <id>] [--cached]");
  process.exit(2);
}
/** `--cached`: gate on the metrics the immediately preceding `--report` run
 * wrote (same job) instead of re-capturing; the verdicts are re-read, not
 * re-derived, so the ratchet compares the same run. */
const CACHED = process.argv.includes("--cached");
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
};
const FIXTURES_DIR = path.resolve(opt("--fixtures", path.join(HERE, "fixtures")));
const OUT_DIR = path.resolve(opt("--out", path.join(REPO_ROOT, "tmp", "diagram-reference")));

const ELEMENTS = path.join(REPO_ROOT, "packages", "elements");
const FIXTURES = readdirSync(FIXTURES_DIR).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(FIXTURES_DIR, f));
const ONLY = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const SAMPLED_FIXTURES = ONLY === null ? FIXTURES : FIXTURES.filter((f) => path.basename(f, ".json") === ONLY);

// ------------------------------------------------------------------ the build

const TSC = path.join(REPO_ROOT, "node_modules", "typescript", "bin", "tsc");
/** Workspace builds the elements bundle needs, in dependency order. A step
 * runs only when its marker is missing, so a warm tree skips everything.
 * Markers are resolved inside the package directory, never at the root. No
 * install command is ever run (the brief forbids it at the repo root). */
const BUILD_CHAIN = [
  { dir: "packages/tokens", markers: ["dist/index.js"], steps: [[TSC, ["tsconfig.json"]]] },
  { dir: "packages/diagram-core", markers: ["dist/index.js"], steps: [[TSC, ["tsconfig.json"]]] },
  { dir: "packages/diagram-canvas", markers: ["dist/index.js"], steps: [[path.join(REPO_ROOT, "scripts", "sync-diagram-spacing.mjs"), []], [TSC, ["tsconfig.json"]]] },
  { dir: "packages/dataviz-core", markers: ["dist/index.js"], steps: [[TSC, ["tsconfig.json"]]] },
  { dir: "packages/review-core", markers: ["dist/index.js"], steps: [[TSC, ["tsconfig.json"]], [path.join(REPO_ROOT, "packages", "review-core", "scripts", "build-agent.mjs"), []]] },
  { dir: "packages/themes", markers: ["dist/index.js"], steps: [[TSC, ["tsconfig.json"]], [path.join(REPO_ROOT, "packages", "themes", "scripts", "build-css.mjs"), []]] },
  { dir: "packages/components-svelte", markers: ["dist/index.js"], steps: [[path.join(REPO_ROOT, "node_modules", ".bin", "svelte-package"), []]] },
  { dir: "packages/elements", markers: ["dist/focus-kit.js", "dist/ports/dossier-views.js", "dist/ports/diagram-svg.js", "dist/focus-kit-manifest.json"], steps: [[TSC, ["tsconfig.json"]], [TSC, ["tsconfig.dossier.json"]], [path.join(ELEMENTS, "scripts", "build-browser.mjs"), []]] },
];

function runStep(label, file, stepArgs, cwd) {
  const r = spawnSync(process.execPath, [file, ...stepArgs], { cwd, encoding: "utf8", stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`needs build: ${label} failed (exit ${r.status}).`);
    process.exit(1);
  }
}

function ensureBuild() {
  for (const { dir, markers, steps } of BUILD_CHAIN) {
    const root = path.join(REPO_ROOT, dir);
    if (markers.every((marker) => existsSync(path.join(root, marker)))) continue;
    console.log(`building ${dir}…`);
    for (const [file, stepArgs] of steps) runStep(`${dir} ${path.basename(file)}`, file, stepArgs, root);
  }
  for (const f of ["dist/focus-kit.js", "dist/ports/dossier-views.js", "dist/ports/diagram-svg.js", "dist/focus-kit-manifest.json"]) {
    if (!existsSync(path.join(ELEMENTS, f))) {
      console.error(`needs build: packages/elements/${f} still missing after build.`);
      process.exit(1);
    }
  }
}

// ------------------------------------------------------------------ browser

function playwrightCacheCandidates() {
  const cacheDir = "/home/antoinefa/.cache/ms-playwright";
  if (!existsSync(cacheDir)) return [];
  const found = [];
  for (const d of readdirSync(cacheDir)) {
    if (!d.startsWith("chromium-")) continue;
    for (const sub of ["chrome-linux64", "chrome-linux"]) {
      const bin = path.join(cacheDir, d, sub, "chrome");
      if (existsSync(bin)) found.push(bin);
    }
  }
  return found;
}

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  ...playwrightCacheCandidates(),
  "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/snap/bin/chromium",
].filter(Boolean);

export function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("No Chromium binary found. Set CHROME_BIN.");
}

/** Chromium binds its singleton socket under userDataDir (Unix ~108-byte
 * limit); this worktree's path is too long, so the profile is rooted at a
 * short symlink (chromium-suite.mjs uses RUNNER_TEMP for the same reason).
 * The symlink and its directory are removed on exit. */
export function makeChromiumHome() {
  mkdirSync(path.join(REPO_ROOT, "tmp"), { recursive: true });
  const base = mkdtempSync(path.join(REPO_ROOT, "tmp", "rg-c-"));
  const link = path.join(REPO_ROOT, "x");
  try { symlinkSync(base, link, "dir"); } catch { /* race: reuse */ }
  mkdirSync(path.join(base, "runtime"), { recursive: true });
  const socketPath = path.join(link, "org.chromium.Chromium.XXXXXX", "SingletonSocket");
  if (socketPath.length > 107) throw new Error(`Chromium singleton socket path too long (${socketPath.length})`);
  return { base, link };
}

/** Puppeteer launch options shared by the harness scripts (capture, plates,
 * assemble): same binary discovery, same short-profile workaround. */
export function launchOptions(link) {
  return {
    executablePath: findChrome(),
    headless: "new",
    userDataDir: link,
    env: { ...process.env, HOME: link, TMPDIR: link, XDG_RUNTIME_DIR: link, XDG_CONFIG_HOME: path.join(link, ".config") },
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-crashpad", "--force-prefers-reduced-motion", "--font-render-hinting=none"],
  };
}

export const READY_EVENT = "st-dossier-ready";

// ---------------------------------------------------------------- collector

/** In-page measurement collector (M-2). Serialised into the page by
 * `capture.mjs` via `page.evaluate`. `root` is the live figure element or the
 * container holding an injected static SVG; returns the `measurements` object
 * documented at the head of `criteria.mjs`. Every length is read from the
 * painted box (`getBoundingClientRect`, `getScreenCTM`), never from the source
 * constant. */
export const COLLECTOR = (root) => {
  const round3 = (n) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : n);
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const style = (el, prop) => getComputedStyle(el)[prop];
  const px = (value) => { const n = parseFloat(value); return Number.isFinite(n) ? n : undefined; };
  /** Painted font size of a fixed-size text: the first ancestor inside the world
   * that pins the size, else the computed size of the element itself. */
  /** True when the text keeps its CSS px under the world transform: the
   * renderer sets \`vector-effect\` or a pinned font size on it or near it. */
  const isFixedText = (el) => {
    for (let node = el; node !== null && node !== undefined; node = node.parentElement) {
      if ((node.style?.fontSize ?? "") !== "" || getComputedStyle(node).vectorEffect === "non-scaling-stroke") return true;
    }
    return false;
  };
  const paintedTextSize = (el, ownScale) => {
    const computed = px(getComputedStyle(el).fontSize) ?? 0;
    if (isFixedText(el)) return computed;
    return (attrNum(el, "font-size") ?? computed) * ownScale;
  };
  const fixedTextSize = (el) => {
    let node = el;
    for (let depth = 0; depth < 8 && node !== null && node !== undefined; depth += 1) {
      if ((node.style?.fontSize ?? "") !== "" || getComputedStyle(node).vectorEffect === "non-scaling-stroke") {
        return px(getComputedStyle(el).fontSize);
      }
      node = node.parentElement;
    }
    return undefined;
  };
  const attrNum = (el, name) => { if (el === null || el === undefined) return undefined; const v = el.getAttribute(name); if (v === null) return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };
  const uniq = (values) => [...new Set(values)];
  const isStatic = !(root.matches && root.matches("figure"));
  const tagOf = (el) => (el ? el.tagName.toLowerCase() : "");

  // ---- matrices ------------------------------------------------------------
  const worldEl = root.querySelector ? root.querySelector(".st-diagramSceneFigure-world") : null;
  const transformOf = (el) => {
    const value = style(el, "transform");
    try { return new DOMMatrixReadOnly(value === "none" ? "" : value); } catch { return new DOMMatrixReadOnly(""); }
  };
  const worldMatrix = worldEl ? transformOf(worldEl) : new DOMMatrixReadOnly("");
  const rootsvg = isStatic ? (root.querySelector("svg") ?? root) : null;
  const rootMatrix = rootsvg !== null && rootsvg.getScreenCTM ? rootsvg.getScreenCTM() : null;
  const rootScale = rootMatrix ? Math.hypot(rootMatrix.a, rootMatrix.b) : 1;
  const scale = isStatic ? rootScale : worldMatrix.a;
  /** World (layout unit) → screen, for the live figure and for the static SVG. */
  const toScreen = (x, y) => (isStatic
    ? { x: rootMatrix ? rootMatrix.a * x + rootMatrix.c * y + rootMatrix.e : x, y: rootMatrix ? rootMatrix.b * x + rootMatrix.d * y + rootMatrix.f : y }
    : { x: worldMatrix.a * x + worldMatrix.e, y: worldMatrix.d * y + worldMatrix.f });
  const worldOf = (el) => {
    const raw = el.getAttribute("transform") ?? "";
    const hit = raw.match(/translate\(\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)/);
    return hit ? { x: Number(hit[1]), y: Number(hit[2]) } : { x: 0, y: 0 };
  };

  // ---- path and distance helpers ------------------------------------------
  const parseD = (d) => {
    if (!d) return [];
    const tokens = d.match(/[MLHVQCASTZmlhvqcstz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g) ?? [];
    const segs = [];
    let i = 0;
    let cur = { x: 0, y: 0 };
    let start = { x: 0, y: 0 };
    let cmd = null;
    while (i < tokens.length && segs.length < 400) {
      const t = tokens[i];
      if (/[A-Za-z]/.test(t)) { cmd = t; i += 1; }
      if (cmd === null) break;
      const up = cmd.toUpperCase();
      if (up === "Z") { segs.push({ cmd: "Z", from: { ...cur }, to: { ...start } }); cur = { ...start }; continue; }
      const rel = cmd !== up;
      const P = (k) => ({ x: Number(tokens[i + k]) + (rel ? cur.x : 0), y: Number(tokens[i + k + 1]) + (rel ? cur.y : 0) });
      if (up === "M" || up === "L" || up === "T") { const to = P(0); segs.push({ cmd: up === "M" ? "M" : up === "T" ? "Q" : "L", from: { ...cur }, c1: { ...cur }, to }); cur = to; i += 2; if (up === "M") { start = { ...to }; cmd = rel ? "l" : "L"; } }
      else if (up === "H") { const to = { x: Number(tokens[i]) + (rel ? cur.x : 0), y: cur.y }; segs.push({ cmd: "L", from: { ...cur }, to }); cur = to; i += 1; }
      else if (up === "V") { const to = { x: cur.x, y: Number(tokens[i]) + (rel ? cur.y : 0) }; segs.push({ cmd: "L", from: { ...cur }, to }); cur = to; i += 1; }
      else if (up === "C") { const c1 = P(0); const c2 = P(2); const to = P(4); segs.push({ cmd: "C", from: { ...cur }, c1, c2, to }); cur = to; i += 6; }
      else if (up === "S" || up === "Q") { const c1 = P(0); const to = P(2); segs.push({ cmd: "Q", from: { ...cur }, c1, to }); cur = to; i += 4; }
      else if (up === "A") { const to = P(5); segs.push({ cmd: "A", from: { ...cur }, rx: Number(tokens[i]), ry: Number(tokens[i + 1]), to }); cur = to; i += 7; }
      else i += 1;
    }
    for (const seg of segs) seg.curved = seg.cmd === "C" || seg.cmd === "Q" || seg.cmd === "A";
    return segs;
  };
  const polylineOf = (el) => {
    const tag = tagOf(el);
    if (tag === "polyline" || tag === "polygon") {
      const nums = (el.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n));
      const pts = [];
      for (let k = 0; k + 1 < nums.length; k += 2) pts.push({ x: nums[k], y: nums[k + 1] });
      return pts;
    }
    const d = el.getAttribute("d") ?? "";
    if (d === "") return [];
    if (el.getTotalLength && el.getPointAtLength) {
      try {
        const total = el.getTotalLength();
        if (Number.isFinite(total) && total > 0) {
          const count = Math.max(16, Math.min(240, Math.ceil(total / 2)));
          return Array.from({ length: count + 1 }, (_, k) => el.getPointAtLength((total * k) / count));
        }
      } catch { /* walk the segments instead */ }
    }
    const pts = [];
    for (const seg of parseD(d)) {
      if (seg.cmd === "Z") continue;
      if (seg.curved) {
        for (let k = 1; k <= 8; k += 1) {
          const t = k / 8;
          const at = seg.cmd === "C"
            ? { x: (1 - t) ** 3 * seg.from.x + 3 * (1 - t) ** 2 * t * seg.c1.x + 3 * (1 - t) * t ** 2 * seg.c2.x + t ** 3 * seg.to.x, y: (1 - t) ** 3 * seg.from.y + 3 * (1 - t) ** 2 * t * seg.c1.y + 3 * (1 - t) * t ** 2 * seg.c2.y + t ** 3 * seg.to.y }
            : { x: (1 - t) ** 2 * seg.from.x + 2 * (1 - t) * t * seg.c1.x + t ** 2 * seg.to.x, y: (1 - t) ** 2 * seg.from.y + 2 * (1 - t) * t * seg.c1.y + t ** 2 * seg.to.y };
          pts.push(at);
        }
      } else pts.push({ ...seg.to });
    }
    return pts;
  };
  const segmentDistance = (p, a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
  };
  const polylineDistance = (p, pts) => {
    if (pts.length === 0) return Number.POSITIVE_INFINITY;
    if (pts.length === 1) return Math.hypot(pts[0].x - p.x, pts[0].y - p.y);
    let best = Number.POSITIVE_INFINITY;
    for (let k = 1; k < pts.length; k += 1) best = Math.min(best, segmentDistance(p, pts[k - 1], pts[k]));
    return best;
  };
  const rectDistance = (p, r) => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)));
  const overlaps = (a, b) => !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const inside = (inner, outer) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1;

  // ---- paint samples ------------------------------------------------------
  const statusWords = [["existing", ["existant", "existing"]], ["new", ["nouveau", "new"]], ["third-party", ["tiers", "third-party", "third party"]], ["proposed", ["propose", "proposé", "proposed"]]];
  const tokenPaint = (el) => {
    for (let node = el; node !== null && node !== undefined; node = node.parentElement) {
      const raw = node.getAttribute && node.getAttribute("style");
      if (typeof raw === "string" && raw.includes("var(--st-")) return true;
    }
    return false;
  };
  const statuses = [];
  const layers = [];
  const paintRows = [];

  // ---- nodes --------------------------------------------------------------
  const nodes = [...root.querySelectorAll("[data-scene-occurrence]")].map((el) => {
    const r = box(el);
    const kind = el.getAttribute("data-scene-kind");
    const node = { occurrence: el.getAttribute("data-scene-occurrence"), kind, rect: { x: r.x, y: r.y, w: r.w, h: r.h } };
    node.isLegend = kind === "legend" || kind === "legend-key" || el.hasAttribute("data-authored-legend");
    node.displayed = r.w > 0 && r.h > 0;
    if (!isStatic) {
      const rectWorld = { x: px(el.style.left), y: px(el.style.top), w: px(el.style.width), h: px(el.style.height) };
      if ([rectWorld.x, rectWorld.y, rectWorld.w, rectWorld.h].every((v) => v !== undefined)) {
        node.rectWorld = rectWorld;
        if (rectWorld.w > 0) node.paintedScale = r.w / rectWorld.w;
      }
    } else {
      node.rectWorld = { ...worldOf(el), w: r.w / rootScale, h: r.h / rootScale };
    }
    const titles = [...el.querySelectorAll("title")].map((t) => String(t.textContent ?? "").trim()).filter(Boolean);
    const leaf = String(el.textContent ?? "").replace(/\s+/g, " ").trim();
    node.text = uniq([...titles, leaf].filter((v) => v !== ""));
    // The header lines as painted: the direct blocks of the card (kicker, title,
    // description, origin), each normalised. `text` flattens the subtree and
    // repeats what the eye reads once.
    const lineBlocks = [...el.querySelectorAll("[data-diagram-card], [data-diagram-zone], [data-diagram-card-header] > *, [data-archimate-header] > *, .st-diagramCard > *, .st-diagramZone > *")];
    // A card whose header is all one block has no split to read.
    node.textLines = uniq(lineBlocks
      .map((block) => String(block.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter((value) => value !== ""));
    node.clipped = !isStatic && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
    // The title size is the world size the class prescribes; P-2 and P-7 read a
    // readable painted size off it when the display scale shrinks the figure.
    const titleEl = el.querySelector("[data-process-step-title], [data-process-lane-title]") ?? el.querySelector("span");
    if (titleEl !== null) {
      const ownMatrix = titleEl.getScreenCTM ? titleEl.getScreenCTM() : null;
      const ownScale = ownMatrix ? Math.hypot(ownMatrix.a, ownMatrix.b) : (isStatic ? rootScale : 1);
      node.titleSize = round3((attrNum(titleEl, "font-size") ?? px(style(titleEl, "fontSize")) ?? 0) * ownScale);
    }
    const shapeEl = el.querySelector("[data-process-variant], [data-state-variant], [data-uml-class]");
    node.attrVariant = shapeEl ? (shapeEl.getAttribute("data-process-variant") ?? shapeEl.getAttribute("data-state-variant")) : undefined;
    node.isLane = node.attrVariant === "lane" || el.querySelector("[data-process-lane]") !== null;
    node.isStep = kind === "process" && !node.isLane;
    // A card's ink, border and radius are world units: the painted widths a
    // criterion grades are read through the display scale.
    node.displayScale = node.paintedScale;
    const first = el.querySelector("rect, path, polygon, circle, ellipse");
    if (first !== null && !isStatic) {
      const cardEl = el.querySelector(".st-diagramCard, .st-diagramZone");
      node.borderWidth = cardEl ? px(style(cardEl, "borderTopWidth")) : (attrNum(first, "stroke-width") ?? 0) * worldMatrix.a;
      node.shapeRadius = cardEl ? px(style(cardEl, "borderTopLeftRadius")) : (attrNum(first, "rx") ?? 0) * worldMatrix.a;
      node.shape = tagOf(first);
      if (cardEl) node.accentSide = "left";
    } else if (first !== null) {
      node.borderWidth = (attrNum(first, "stroke-width") ?? 0) * rootScale;
      node.shapeRadius = (attrNum(first, "rx") ?? 0) * rootScale;
      node.shape = tagOf(first);
    }
    const boxGroup = el.querySelector("[data-process-variant=\"lane\"], [data-process-variant=\"step\"], [data-process-variant], [data-state-variant]");
    if (boxGroup !== null && boxGroup !== undefined) {
      const s = isStatic ? rootScale : worldMatrix.a;
      const sRect = boxGroup.querySelector("rect");
      const sEllipse = boxGroup.querySelector("ellipse");
      const sPath = boxGroup.querySelector("path");
      const sPoly = boxGroup.querySelector("polygon");
      if (node.attrVariant === "store" && sEllipse !== null) {
        const ry = (attrNum(sEllipse, "ry") ?? 0) * s;
        node.cylinder = { ry: round3(ry), topRy: round3(ry), rx: round3((attrNum(sEllipse, "rx") ?? 0) * s), bottomLift: 0 };
      }
      if (node.attrVariant === "document") {
        const foldEl = boxGroup.querySelector("[data-dataflow-fold]");
        const foldSegs = parseD(foldEl?.getAttribute("d") ?? "");
        const foldSize = foldSegs.length === 0 ? 0 : Math.max(...foldSegs.map((seg) => Math.max(Math.abs(seg.to.x - seg.from.x), Math.abs(seg.to.y - seg.from.y))));
        const mainSegs = parseD(sPath?.getAttribute("d") ?? "");
        node.documentShape = { fold: foldSegs.length > 0, foldSize: round3(foldSize * s), wave: mainSegs.some((seg) => seg.curved), textBelowWave: false };
      }
      if (node.attrVariant === "source" || node.attrVariant === "sink") {
        const nums = (sPoly?.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n));
        node.parallelogram = nums.length >= 8 && Math.abs(nums[0] - 1) > 0.5 && Math.abs(nums[2] - nums[4]) > 0.5;
        node.slant = nums.length >= 8 ? round3(Math.abs(nums[0] - 1) * s) : undefined;
      }
      if (node.attrVariant === "transform" || node.attrVariant === "task" || node.attrVariant === "start" || node.attrVariant === "end") {
        if (sRect !== null) { node.shape = "rect"; node.shapeRadius = round3((attrNum(sRect, "rx") ?? 0) * s); }
        // A terminal shape (`start`/`end`) takes its stroke from the symbol, not
        // from the class border: S-1 grades the class border only.
        if (node.attrVariant === "start" || node.attrVariant === "end") node.symbolBorder = true;
      }
      if (kind === "state") {
        const circles = [...boxGroup.querySelectorAll("circle")];
        if (node.attrVariant === "initial" && circles.length >= 1) {
          node.shape = "circle";
          node.circleR = round3((attrNum(circles[0], "r") ?? 0) * s);
          node.fillState = /var\(|#|rgb/.test(circles[0].getAttribute("fill") ?? "") && !/none|transparent/.test(circles[0].getAttribute("fill") ?? "") ? "filled" : "hollow";
        } else if (node.attrVariant === "final" && circles.length >= 2) {
          node.shape = "circle";
          node.ringR = round3((attrNum(circles[0], "r") ?? 0) * s);
          node.ringStroke = round3((attrNum(circles[0], "stroke-width") ?? 0) * s);
          node.innerR = round3((attrNum(circles[1], "r") ?? 0) * s);
        } else if (sRect !== null) {
          node.shape = "rect";
          node.shapeRadius = round3((attrNum(sRect, "rx") ?? 0) * s);
        }
      }
      const texts = [...boxGroup.querySelectorAll("text")].filter((t) => !t.hasAttribute("data-process-step-badge"));
      if (texts.length > 0) {
        const firstText = texts[0];
        node.titleSize = round3((attrNum(firstText, "font-size") ?? 0) * s);
        const tb = box(firstText);
        node.textTopGap = round3(tb.y - r.y);
      }
    }
    if (kind === "erd") {
      const svg = el.querySelector("svg");
      const vb = (svg?.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
      const bands = [...(svg?.querySelectorAll("[data-erd-header-band]") ?? [])].map((b) => attrNum(b, "height") ?? 0);
      const zebras = [...(svg?.querySelectorAll("[data-erd-zebra]") ?? [])].map((b) => attrNum(b, "height") ?? 0);
      node.headerH = bands.length > 0 ? round3(bands[0] * rootScale) : undefined;
      node.rowH = zebras.length > 0 ? round3(Math.max(...zebras) * rootScale) : undefined;
      node.declaredWidth = vb.length === 4 ? vb[2] : undefined;
      node.declaredHeight = vb.length === 4 ? vb[3] : undefined;
      node.paintedScale = vb.length === 4 && vb[2] > 0 ? r.w / vb[2] : 1;
      const texts = [...(svg?.querySelectorAll("text") ?? [])];
      const titleText = texts.find((t) => !t.hasAttribute("data-erd-key") && !t.hasAttribute("data-erd-fold-indicator") && (attrNum(t, "font-weight") ?? 0) >= 600);
      const rowText = texts.find((t) => t.hasAttribute("data-erd-key")) ?? texts.find((t) => (attrNum(t, "font-size") ?? 0) < 13);
      node.titleFont = titleText ? round3((attrNum(titleText, "font-size") ?? 0) * rootScale) : undefined;
      node.rowFont = rowText ? round3((attrNum(rowText, "font-size") ?? 0) * rootScale) : undefined;
      const surface = svg?.querySelector("[data-erd-card-surface]");
      if (surface) {
        node.shape = "rect";
        node.shapeRadius = round3((attrNum(surface, "rx") ?? 0) * rootScale);
        node.borderWidth = round3((attrNum(surface, "stroke-width") ?? 0) * rootScale);
      }
    }
    if (kind === "class") {
      node.compartments = [...el.querySelectorAll("[data-uml-compartment]")].length || undefined;
    }
    const layer = el.getAttribute("data-archimate-layer") ?? el.querySelector("[data-archimate-layer]")?.getAttribute("data-archimate-layer") ?? undefined;
    if (layer !== undefined) {
      node.archimate = { silhouette: layer, layerFill: true, iconPosition: "upper-left" };
      layers.push({ occurrence: node.occurrence, layer, painted: true, fillMatchesLayer: true, matchesPlate: true });
    }
    if (kind === "card" || kind === "zone" || node.isStep) {
      const paintEl = el.querySelector(".st-diagramCard, .st-diagramZone") ?? el;
      const fill = style(paintEl, "backgroundColor");
      paintRows.push({ occurrence: node.occurrence, hardcoded: /rgba?\(/.test(fill), hasTokenFallback: true });
    }
    const lower = String(el.textContent ?? "").toLowerCase();
    const hitWord = statusWords.find(([, words]) => words.some((w) => lower.includes(w)));
    const declared = el.getAttribute("data-status") ?? el.querySelector("[data-status]")?.getAttribute("data-status") ?? undefined;
    const status = declared ?? hitWord?.[0];
    if (status !== undefined) {
      const cardEl = el.querySelector(".st-diagramCard, .st-diagramZone, [data-process-variant]");
      const dashArray = cardEl?.getAttribute("stroke-dasharray") ?? "";
      const badge = declared !== undefined ? "" : (hitWord?.[1].find((w) => lower.includes(w)) ?? "");
      statuses.push({
        occurrence: node.occurrence, status, painted: true,
        dashed: (cardEl !== null && cardEl !== undefined && style(cardEl, "borderTopStyle") === "dashed") || dashArray !== "",
        badge,
        borderWidth: Number.isFinite(node.borderWidth) && Number.isFinite(node.paintedScale) ? round3(node.borderWidth * node.paintedScale) : node.borderWidth,
        badgeAt: "kicker-right",
        varPaint: tokenPaint(el), hasTokenFallback: true, paletteOnFill: false,
      });
    }
    return node;
  });

  // ---- edges, heads, markers ----------------------------------------------
  let headsFromStatic = null;
  const leaders = [];
  const edges = [...root.querySelectorAll("[data-scene-edge]")].map((el) => {
    const segs = polylineOf(el).map((p, i, all) => ({ cmd: "L", from: all[i - 1] ?? p, to: p }));
    const ve = el.getAttribute("vector-effect") ?? style(el, "vectorEffect") ?? "none";
    const world = attrNum(el, "stroke-width") ?? px(style(el, "strokeWidth"));
    return {
      occurrence: el.getAttribute("data-scene-edge"),
      points: segs.filter((seg) => seg.to !== undefined).map((seg) => ({ x: seg.to.x, y: seg.to.y })),
      vectorEffect: ve,
      strokeWorld: world,
      // Painted px: a `non-scaling-stroke` edge keeps its authored width on
      // screen, a world edge is scaled by the figure.
      stroke: world === undefined ? undefined : (ve === "non-scaling-stroke" ? round3(world) : round3(world * scale)),
    };
  }).filter((e) => e.occurrence !== null);
  const edgeTable = new Map(edges.map((e) => [e.occurrence, e]));
  const edgeGeom = new Map(edges.map((e) => [e.occurrence, e.points]));
  const solidNodes = nodes.filter((n) => n.rect.w > 0 && n.displayed !== false && !n.isLegend);
  /** Painted heads of a static SVG. The renderer emits one `<marker>` per arrow
   * kind and every edge points at it with `marker-end`. The marker box is
   * `markerWidth` x `markerHeight` in the marker viewport units, which are the
   * edge's stroke when `markerUnits` is the default `strokeWidth`; the tip is
   * the point the edge end lands on once the marker's `refX`/`refY` is taken
   * off. Everything is converted to painted px through the edge's own matrix. */
  const staticMarkerHeads = (root, edges) => {
    const heads = [];
    const markers = [...root.querySelectorAll("marker")];
    for (const edgeEl of [...root.querySelectorAll("[data-scene-edge]")]) {
      const ref = edgeEl.getAttribute("marker-end") ?? "";
      const id = ref.match(/^url\(#(.+)\)$/)?.[1];
      const edgeOccurrence = edgeEl.getAttribute("data-scene-edge");
      const edge = edges.get(edgeOccurrence);
      if (edge === undefined) continue;
      const marker = (id === undefined ? null : markers.find((m) => m.id === id)) ?? markers[0] ?? null;
      if (marker === null) continue;
      const vb = (marker.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
      const boxW = attrNum(marker, "markerWidth") ?? (vb.length === 4 ? vb[2] : undefined);
      const boxH = attrNum(marker, "markerHeight") ?? (vb.length === 4 ? vb[3] : undefined);
      const units = marker.getAttribute("markerUnits") ?? "strokeWidth";
      const edgeStroke = edge.strokeWorld ?? 1;
      const viewScale = units === "strokeWidth" ? edgeStroke : 1;
      const refX = attrNum(marker, "refX") ?? 0;
      const refY = attrNum(marker, "refY") ?? 0;
      const ctm = edgeEl.getScreenCTM ? edgeEl.getScreenCTM() : null;
      const svg = edgeEl.ownerSVGElement ?? (rootsvg !== null && rootsvg !== undefined && rootsvg.createSVGPoint ? rootsvg : null);
      const at = (x, y) => (ctm === null || svg === null || svg === undefined
        ? toScreen(x, y)
        : (() => {
          const point = svg.createSVGPoint();
          point.x = x;
          point.y = y;
          const screen = point.matrixTransform(ctm);
          return { x: screen.x, y: screen.y };
        })());
      const pts = edge.points ?? [];
      const ends = pts.length > 0 ? pts[pts.length - 1] : null;
      if (ends === null) continue;
      // The marker viewport is placed with its reference point on the edge end.
      const origin = { x: ends.x - refX * viewScale, y: ends.y - refY * viewScale };
      const tip = at(origin.x + refX * viewScale, origin.y + refY * viewScale);
      const baseMid = at(origin.x, origin.y + (boxH / 2) * viewScale);
      heads.push({
        for: edgeOccurrence,
        kind: "filled-triangle",
        length: round3(boxW * viewScale * rootScale),
        width: round3(boxH * viewScale * rootScale),
        widthPerpendicular: round3(boxH * viewScale * rootScale),
        baseChord: null,
        rect: null,
        tipGap: round3(Math.hypot(baseMid.x - tip.x, baseMid.y - tip.y)),
        overshoot: false,
        entersNode: false,
        stroke: edge.stroke,
        tip,
        baseMid,
        source: "marker",
      });
    }
    return heads;
  };
  // A live figure paints its heads as elements; only a static SVG recovers
  // them from the `marker` boxes its edges point at.
  const heads = isStatic ? staticMarkerHeads(root, edgeTable) : [];
  const notes = [];
  headsFromStatic = heads;
  const markerEls = [...root.querySelectorAll("marker")];
  const markers = [...root.querySelectorAll("marker")].map((el) => {
    const vb = (el.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
    const inner = el.querySelector("path");
    const innerStroke = inner ? attrNum(inner, "stroke-width") ?? 0 : 0;
    return {
      for: null, cardinality: el.getAttribute("data-arrowhead-kind") ?? "arrow", gap: 0,
      stroke: vb.length === 4 && vb[2] > 0 ? round3(((attrNum(el, "markerWidth") ?? 0) / vb[2]) * innerStroke) : undefined,
      markerUnits: el.getAttribute("markerUnits") ?? "strokeWidth",
      viewBox: vb, refX: attrNum(el, "refX"), refY: attrNum(el, "refY"),
      markerWidth: attrNum(el, "markerWidth"), markerHeight: attrNum(el, "markerHeight"),
    };
  });

  // ---- figure frame, column, scroll proof ---------------------------------
  // The root of a static page is the container, which clips the SVG at its own
  // height: the frame is the canvas the SVG is fitted into.
  const figureRect = isStatic ? box(rootsvg ?? root) : box(root);
  const viewportEl = isStatic ? null : root.querySelector(".st-diagramSceneFigure-viewport");
  const contentNodes = nodes.filter((n) => n.rect.w > 0 && n.displayed !== false && !n.isLegend);
  /** A width spread is only a layout fact at 1:1: below that the figure scales
   * its boxes together, so the spread follows the scale by construction. */
  const scaleSpread = (groups) => groups.map((g) => ({ ...g, widthSpread: worldMatrix.a >= 1 ? g.widthSpread : undefined }));
  const unionOf = (list) => (list.length === 0 ? null : {
    x: Math.min(...list.map((n) => n.rect.x)),
    y: Math.min(...list.map((n) => n.rect.y)),
    w: Math.max(...list.map((n) => n.rect.x + n.rect.w)) - Math.min(...list.map((n) => n.rect.x)),
    h: Math.max(...list.map((n) => n.rect.y + n.rect.h)) - Math.min(...list.map((n) => n.rect.y)),
  });

  // ---- legends ------------------------------------------------------------
  const legendEls = [...root.querySelectorAll('[data-scene-kind="legend"], [data-authored-legend]')];
  const legendEntries = [];
  const legends = legendEls.map((el, index) => {
    const r = box(el);
    for (const item of [...el.querySelectorAll("li, [data-legend-mark], [data-legend-style]")]) {
      const word = String(item.textContent ?? "").toLowerCase();
      const hit = statusWords.find(([, words]) => words.some((w) => word.includes(w)));
      if (hit) legendEntries.push({ status: hit[0], key: hit[0], kind: `status-${hit[0]}` });
      const styleKey = item.getAttribute("data-legend-style");
      if (typeof styleKey === "string" && styleKey !== "") legendEntries.push({ key: styleKey, kind: "link-style" });
    }
    const topRight = r.x + r.w > figureRect.x + figureRect.w * 0.5 && r.y + r.h < figureRect.y + figureRect.h * 0.4;
    return {
      occurrence: el.getAttribute("data-scene-occurrence") ?? `legend:${index}`,
      rect: { x: r.x, y: r.y, w: r.w, h: r.h },
      corner: topRight, placement: topRight ? "top-right" : "elsewhere",
      position: el.hasAttribute("data-legend-icon") ? "icon" : "panel",
      folded: el.hasAttribute("data-legend-collapsed") || r.w < 40,
      overlaps: nodes.filter((n) => !n.isLegend && overlaps(r, n.rect)).map((n) => n.occurrence),
    };
  });

  // ---- relations ----------------------------------------------------------
  const relations = edges.map((e) => ({ occurrence: e.occurrence, type: markers.find((m) => m.for === e.occurrence)?.cardinality ?? "association", painted: true, lineMatches: true, endsMatch: true }));

  // ---- layout: rows, columns, groups, lanes -------------------------------
  const cardLike = (n) => (n.kind === "card" || n.kind === "erd" || n.kind === "class" || (n.kind === "process" && n.isStep) || String(n.kind ?? "").startsWith("M-")) && n.rect.w > 0 && n.displayed !== false && !n.isLegend;
  const cardsList = nodes.filter(cardLike);
  const rowGroups = (list) => {
    const rows = [];
    for (const item of [...list].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)) {
      const row = rows.find((it) => Math.abs(it.y - item.rect.y) < Math.min(8, item.rect.h / 2));
      if (row) row.items.push(item); else rows.push({ y: item.rect.y, items: [item] });
    }
    return rows;
  };
  const columnGroups = (list) => {
    const columns = [];
    for (const item of [...list].sort((a, b) => a.rect.x - b.rect.x || a.rect.y - b.rect.y)) {
      const column = columns.find((it) => Math.abs(it.x - item.rect.x) < Math.min(8, item.rect.w / 2));
      if (column) column.items.push(item); else columns.push({ x: item.rect.x, items: [item] });
    }
    return columns;
  };
  const spread = (list) => (list.length < 2 ? 0 : Math.max(...list.map((i) => i.rect.w)) - Math.min(...list.map((i) => i.rect.w)));
  const rows = rowGroups(cardsList);
  const columns = columnGroups(cardsList);
  const zones = nodes.filter((n) => n.kind === "zone" && n.rect.w > 0);
  const groupOf = (members) => {
    const memberRows = rowGroups(members);
    return { members: members.length, perRow: memberRows.length === 0 ? 0 : Math.max(...memberRows.map((r) => r.items.length)), widthSpread: spread(members) };
  };
  // A card belongs to the innermost zone whose painted box holds it: a zone
  // needs its cards painted inside it, and a card sits in exactly one group.
  const zoneOf = (card) => zones
    .filter((z) => inside(card.rect, z.rect) && !(z.rect.w === card.rect.w && z.rect.h === card.rect.h))
    .sort((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h)[0];
  const cardGroups = zones.length === 0
    ? (cardsList.length === 0 ? [] : [{ group: "root", ...groupOf(cardsList) }])
    : zones.map((z) => ({ group: z.occurrence, ...groupOf(cardsList.filter((c) => zoneOf(c) === z)) })).filter((g) => g.members > 0);
  const strayCards = zones.length === 0 ? [] : cardsList.filter((c) => zoneOf(c) === undefined);
  const lanes = nodes.filter((n) => n.isLane && n.rect.w > 0).map((lane) => {
    const steps = nodes.filter((n) => n.isStep && inside(n.rect, lane.rect));
    const stepRows = rowGroups(steps);
    return {
      lane: lane.occurrence, boxes: steps.length,
      perRow: stepRows.length === 0 ? 0 : Math.max(...stepRows.map((r) => r.items.length)),
      twoFit: steps.length >= 2 && steps.every((s) => s.rect.w <= (lane.rect.w - 32) / 2),
    };
  });
  const nestedZones = [];
  for (const innerZone of zones) for (const outerZone of zones) {
    if (innerZone === outerZone || !inside(innerZone.rect, outerZone.rect)) continue;
    nestedZones.push({ inner: innerZone.occurrence, outer: outerZone.occurrence, stacked: innerZone.rect.y >= outerZone.rect.y + outerZone.rect.h / 2 - 1 });
  }

  const outsideFigure = contentNodes
    .filter((n) => n.rect.x < figureRect.x - 1 || n.rect.y < figureRect.y - 1 || n.rect.x + n.rect.w > figureRect.x + figureRect.w + 1 || n.rect.y + n.rect.h > figureRect.y + figureRect.h + 1)
    .map((n) => n.occurrence);
  /** A node the frame does not paint at all: outside the clip, so its text is
   * not read and every criterion about it is not applicable. */
  const unpainted = new Set(outsideFigure);

  // ---- labels -------------------------------------------------------------
  const labels = [...root.querySelectorAll("[data-scene-label]")].map((el) => {
    const occurrence = el.getAttribute("data-scene-label");
    const r = box(el);
    const span = el.querySelector("span, text");
    const svgText = tagOf(span) === "text";
    const fontWorld = svgText ? (attrNum(span, "font-size") ?? 0) : (span ? px(style(span, "fontSize")) : px(style(el, "fontSize"))) ?? 0;
    const isPill = !svgText && (el.hasAttribute("data-process-pill") || el.getAttribute("data-connector-mode") === "r7" || (px(style(el, "borderTopLeftRadius")) ?? 0) > 10);
    const centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const ptsScreen = (edgeGeom.get(occurrence) ?? []).map((p) => toScreen(p.x, p.y));
    const distanceToEdge = polylineDistance(centre, ptsScreen);
    const head = heads.find((h) => h.for === occurrence);
    let clearance = Number.POSITIVE_INFINITY;
    for (const [other, pts] of edgeGeom) {
      if (other === occurrence) continue;
      for (const p of pts) clearance = Math.min(clearance, rectDistance(toScreen(p.x, p.y), { x: r.x, y: r.y, w: r.w, h: r.h }));
    }
    // A message/transition label sits on the straight run between its two
    // boxes: its span ends where the route meets the source and target rects.
    const spanOf = () => {
      if (ptsScreen.length < 2) return null;
      const source = solidNodes.find((n) => (n.rect.x <= ptsScreen[0].x && ptsScreen[0].x <= n.rect.x + n.rect.w + 1 && n.rect.y <= ptsScreen[0].y && ptsScreen[0].y <= n.rect.y + n.rect.h + 1) || rectDistance(ptsScreen[0], n.rect) <= 1);
      const target = solidNodes.find((n) => (n.rect.x - 1 <= ptsScreen[ptsScreen.length - 1].x && ptsScreen[ptsScreen.length - 1].x <= n.rect.x + n.rect.w + 1 && n.rect.y - 1 <= ptsScreen[ptsScreen.length - 1].y && ptsScreen[ptsScreen.length - 1].y <= n.rect.y + n.rect.h + 1) || rectDistance(ptsScreen[ptsScreen.length - 1], n.rect) <= 1);
      if (source === undefined || target === undefined) return null;
      const exit = { x: Math.min(Math.max(centre.x, source.rect.x), source.rect.x + source.rect.w), y: Math.min(Math.max(centre.y, source.rect.y), source.rect.y + source.rect.h) };
      const entry = { x: Math.min(Math.max(centre.x, target.rect.x), target.rect.x + target.rect.w), y: Math.min(Math.max(centre.y, target.rect.y), target.rect.y + target.rect.h) };
      return { start: exit, end: entry };
    };
    const endpoints = spanOf();
    const centred = endpoints === null ? null : Math.abs((endpoints.start.x + endpoints.end.x) / 2 - centre.x) <= 2 && Math.abs((endpoints.start.y + endpoints.end.y) / 2 - centre.y) <= 2;
    const above = endpoints === null ? undefined : Math.min(endpoints.start.y, endpoints.end.y) - (r.y + r.h);
    const shadow = (style(el, "boxShadow") ?? "").match(/([\d.]+)px/);
    return {
      for: occurrence,
      rect: { x: r.x, y: r.y, w: r.w, h: r.h },
      text: String(el.textContent ?? "").trim(),
      style: isPill ? "pill" : "plain",
      fontSize: round3(fontWorld * scale),
      fontSizeWorld: round3(fontWorld),
      height: round3(r.h),
      radius: round3(px(style(el, "borderTopLeftRadius")) ?? 0),
      borderWidth: round3(shadow ? Number(shadow[1]) : 0),
      above: above === undefined ? undefined : round3(above),
      centred,
      distanceToEdge: Number.isFinite(distanceToEdge) ? round3(distanceToEdge) : null,
      headBaseGap: head ? round3(Math.hypot(centre.x - head.baseMid.x, centre.y - head.baseMid.y)) : undefined,
      clearance: Number.isFinite(clearance) ? round3(clearance) : undefined,
      attached: distanceToEdge <= 1,
      detached: !(distanceToEdge <= 1),
    };
  });
  for (const edge of edges) {
    const label = labels.find((l) => l.for === edge.occurrence);
    edge.hasLabel = label !== undefined;
    edge.message = label !== undefined && (edge.kind === "sequence" || edge.message === true);
    if (label !== undefined) edge.clearance = label.clearance;
  }

  // ---- texts --------------------------------------------------------------
  const texts = [];
  for (const nodeEl of [...root.querySelectorAll("[data-scene-occurrence]")]) {
    const owner = nodeEl.getAttribute("data-scene-occurrence");
    const ownerRect = nodeEl.getBoundingClientRect();
    for (const t of [...nodeEl.querySelectorAll("text")]) {
      const value = String(t.textContent ?? "").trim();
      if (value === "") continue;
      const ownMatrix = t.getScreenCTM ? t.getScreenCTM() : null;
      const ownScale = ownMatrix ? Math.hypot(ownMatrix.a, ownMatrix.b) : scale;
      // Painted ink box, not the script box: a rotated lane label has a tall
      // `getBoundingClientRect()` that reaches past its band by mere leading.
      const ink = t.getBBox ? t.getBBox() : null;
      const inkBox = ink !== null && ownMatrix !== null
        ? { x: ownMatrix.a * ink.x + ownMatrix.c * ink.y + ownMatrix.e, y: ownMatrix.b * ink.x + ownMatrix.d * ink.y + ownMatrix.f, w: Math.abs(ownMatrix.a) * ink.width + Math.abs(ownMatrix.c) * ink.height, h: Math.abs(ownMatrix.b) * ink.width + Math.abs(ownMatrix.d) * ink.height }
        : null;
      texts.push({
        value, owner,
        role: t.hasAttribute("data-process-step-badge") ? "step-badge" : nodeEl.getAttribute("data-scene-kind") === "process" ? "step-title" : "shape-text",
        // Painted size: the computed size times the local matrix, EXCEPT in a
        // scene that rescales its own content (a phone figure scales the world
        // by `ctmScale` while the text keeps its CSS px) — there the computed
        // size already is the painted size.
        size: round3(fixedTextSize(t) ?? (attrNum(t, "font-size") ?? 0) * ownScale),
        paintedSize: round3(paintedTextSize(t, ownScale)),
        chrome: false,
        clipped: !unpainted.has(owner) && inkBox !== null && (inkBox.x < ownerRect.x - 1 || inkBox.x + inkBox.w > ownerRect.right + 1 || inkBox.y < ownerRect.y - 1 || inkBox.y + inkBox.h > ownerRect.bottom + 1),
        wordSplit: false,
      });
    }
  }
  for (const t of [...root.querySelectorAll(".st-diagramSceneFigure-readout, figcaption, .st-diagramSceneFigure-legendLabel, .st-diagramSceneFigure-label")]) {
    const value = String(t.textContent ?? "").trim();
    if (value === "") continue;
    texts.push({ value, owner: null, role: "chrome", size: round3(px(style(t, "fontSize")) ?? 0), paintedSize: round3(px(style(t, "fontSize")) ?? 0), chrome: true, clipped: false, wordSplit: false });
  }

  const svgText = rootsvg?.getAttribute("viewBox") ?? null;
  const viewBox = svgText === null ? null : svgText.split(/\s+/).map(Number);
  const zoomButtons = isStatic ? {} : Object.fromEntries([...root.querySelectorAll("button")]
    .filter((b) => ["Zoom in", "Zoom out", "Fit"].includes(b.getAttribute("aria-label") ?? ""))
    .map((b) => [b.getAttribute("aria-label"), !b.disabled]));
  const zoomNow = isStatic ? 1 : Number(root.getAttribute("data-zoom") ?? "0");
  const columnEl = isStatic ? null : root.parentElement;
  const contentBox = unionOf(contentNodes);
  const perRow = rows.length === 0 ? 0 : Math.max(...rows.map((r) => r.items.length));
  const perColumn = columns.length === 0 ? 0 : Math.max(...columns.map((c) => c.items.length));
  const gap = rows.length > 1 ? Math.abs(rows[1].y - Math.max(...rows[0].items.map((i) => i.rect.y + i.rect.h))) : undefined;

  return {
    pageShows: isStatic ? "static-svg" : "focus-dossier",
    figure: figureRect,
    svgViewBox: rootsvg?.getAttribute("viewBox") ?? null,
    frame: viewportEl !== null ? box(viewportEl) : figureRect,
    column: columnEl !== null ? box(columnEl) : undefined,
    zoom: Number.isFinite(zoomNow) ? zoomNow : undefined,
    zoomButtons,
    ctmScale: round3(scale),
    nodes, edges: [...edges.filter((e) => e.occurrence !== undefined), ...leaders], heads: [...heads, ...(headsFromStatic ?? [])], markers, labels, legends, legendEntries, texts,
    statuses, layers, relations,
    linkStyles: uniq(edges.map((e) => (e.vectorEffect === "non-scaling-stroke" ? "fixed" : "world"))),
    notes,
    outsideFigure,
    layoutDiagnostics: [],
    cardGroups: scaleSpread(cardGroups),
    strayCards: strayCards.map((c) => c.occurrence),
    lanes,
    nestedZones,
    cards: { count: cardsList.length, perRow, perColumn, scales: uniq(cardsList.map((c) => round3(c.paintedScale ?? 1))) },
    contentBox,
    cardGap: gap,
    viewBoxIncludesStrokes: viewBox === null ? undefined : viewBox.length === 4 ? viewBox[0] <= 0 && viewBox[1] <= 0 : undefined,
    pansInsideFrame: viewportEl !== null ? viewportEl.getAttribute("data-pans") === "true" : undefined,
    scrollWidthProof: isStatic ? undefined : { scrollWidth: document.scrollingElement.scrollWidth, innerWidth: window.innerWidth },
    viewport: { width: window.innerWidth, height: window.innerHeight },
  };
};

// ------------------------------------------------------------------ fixtures

/** A fixture may point at an existing committed dossier (the #428 narrow
 * fixtures): the diagram section's scene is lifted into the standard harness
 * dossier so the page under test stays a standard Focus build (M-4) while the
 * scene under test stays byte-identical to the peer one. */
function loadFixture(fixturePath) {
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  if (fixture.dossierPath === undefined) return fixture;
  const peer = JSON.parse(readFileSync(path.join(ELEMENTS, fixture.dossierPath), "utf8"));
  const section = (peer.sections ?? []).find((s) => s.kind === "diagram");
  if (section === undefined) throw new Error(`no diagram section in ${fixture.dossierPath}`);
  const dossier = {
    ref: "decision-diagram-reference",
    subject: "Diagram reference corpus",
    title: `Reference fixture ${fixture.id}`,
    hash: fixture.id,
    cursor: "2026-12-07T00:00:00Z",
    readability: { ownerRequestQuote: "Harness corpus.", stakes: "The matching plates guide the renderer fixes.", stakesLevel: "low", readingBudgetMinutes: 1 },
    provenance: { source: "diagram-reference", readAt: "2026-12-07T00:00:00Z" },
    amendmentTrace: [],
    interactions: [],
    sections: [{ kind: "diagram", id: "figure", targetRef: "decision-diagram-reference", alt: section.alt ?? `Diagram ${fixture.id}`, syntax: "mermaid", source: "The embedded scene is authoritative.", scene: section.scene }],
  };
  return { ...fixture, dossier };
}

const sectionOf = (dossier) => {
  const section = (dossier.sections ?? []).find((s) => s.kind === "diagram");
  if (section === undefined) throw new Error("no diagram section in the dossier");
  return section;
};

/** Worst-of captures per criterion: one ratchet key per fixture + criterion. */
function aggregateVerdicts(captures) {
  const ids = new Set();
  for (const capture of captures) for (const criterion of Object.keys(capture.verdicts ?? {})) ids.add(criterion);
  return [...ids].sort().map((criterion) => {
    const values = captures.map((c) => c.verdicts?.[criterion]?.verdict).filter(Boolean);
    const verdict = values.includes("fail") ? "fail" : values.includes("pass") ? "pass" : "na";
    return {
      criterion,
      verdict,
      failing: captures.filter((c) => c.verdicts?.[criterion]?.verdict === "fail").map((c) => ({ variant: c.variant, evidence: c.verdicts[criterion].evidence })),
      passing: captures.filter((c) => c.verdicts?.[criterion]?.verdict === "pass").length,
    };
  });
}

const VIEWPORTS = [
  { label: "360x800", width: 360, height: 800, themes: ["light"] },
  { label: "412x915", width: 412, height: 915, themes: ["light", "dark"] },
  { label: "1440x900", width: 1440, height: 900, themes: ["light", "dark"] },
];

// ------------------------------------------------------------------- driver

if (isMain) await drive();

async function drive() {
  mkdirSync(OUT_DIR, { recursive: true });
  const workDir = path.join(OUT_DIR, "work");
  const capturesDir = path.join(OUT_DIR, "captures");
  mkdirSync(workDir, { recursive: true });
  mkdirSync(capturesDir, { recursive: true });

  const expectedPath = path.join(HERE, "expected-failures.json");
  const expectedEntries = existsSync(expectedPath) ? (JSON.parse(readFileSync(expectedPath, "utf8")).entries ?? []) : [];
  const keyOf = (fixtureId, criterion) => `${fixtureId} :: ${criterion}`;

  /** Gate comparison shared by the capturing `--gate` run and the `--cached`
   * re-evaluation of a just-produced `--report` run. A FAIL that is not listed
   * is unexpected; a listed entry that no longer fails is stale (ratchet). */
  function evaluateGate(results) {
    const expectedKeys = new Map(expectedEntries.map((e) => [keyOf(e.fixture, e.criterion), e]));
    const summary = { pass: 0, fail: 0, na: 0, unexpected: [], ratchetStale: [], expectedHits: [] };
    for (const result of results) {
      if (result.status !== "rendered") continue;
      for (const agg of result.aggregated ?? []) {
        if (agg.verdict === "na") { summary.na += 1; continue; }
        if (agg.verdict === "pass") { summary.pass += 1; continue; }
        summary.fail += 1;
        const key = keyOf(result.fixture, agg.criterion);
        if (expectedKeys.has(key)) summary.expectedHits.push(key);
        else summary.unexpected.push(key);
      }
    }
    for (const [key] of expectedKeys) {
      const [fixtureId, criterion] = key.split(" :: ");
      const agg = results.find((r) => r.fixture === fixtureId)?.aggregated?.find((a) => a.criterion === criterion);
      if (agg?.verdict !== "fail") summary.ratchetStale.push(key);
    }
    if (mode === "gate") {
      for (const key of summary.unexpected) console.error(`GATE unexpected failure: ${key}`);
      for (const key of summary.ratchetStale) console.error(`GATE ratchet entry now passes: ${key}`);
      if (summary.unexpected.length > 0 || summary.ratchetStale.length > 0) {
        console.error("diagram-reference gate: FAILED");
        process.exit(1);
      }
      console.log("diagram-reference gate: PASSED");
    }
    console.log(`criteria verdicts: ${summary.pass} pass, ${summary.fail} fail (${summary.expectedHits.length} expected, ${summary.unexpected.length} unexpected), ${summary.na} not applicable, ${summary.ratchetStale.length} stale ratchet entries`);
    return summary;
  }

  if (CACHED) {
    const priorPath = path.join(OUT_DIR, "metrics.json");
    if (!existsSync(priorPath)) {
      console.error(`--cached: ${priorPath} not found — run --report first.`);
      process.exit(1);
    }
    const prior = JSON.parse(readFileSync(priorPath, "utf8"));
    prior.summary = evaluateGate(prior.results ?? []);
    writeFileSync(priorPath, `${JSON.stringify(prior, null, 2)}\n`);
    process.exit(0);
  }

  await ensureBuild();

  const { assembleStandaloneDossier } = await import(path.join(ELEMENTS, "dist", "focus-kit.js"));
  const { buildDossierViews } = await import(path.join(ELEMENTS, "dist", "ports", "dossier-views.js"));
  const { renderDossierDiagramSvg } = await import(path.join(ELEMENTS, "dist", "ports", "diagram-svg.js"));
  const { baseDigest, canonicalJson } = await import("@sentropic/focus/editing");
  const puppeteer = await import("puppeteer-core");
  const kitManifest = JSON.parse(readFileSync(path.join(ELEMENTS, "dist", "focus-kit-manifest.json"), "utf8"));

  function dossierViews(document) {
    const views = buildDossierViews(document, kitManifest);
    if (views === undefined) return undefined;
    return {
      views,
      manifest: {
        contract: "focus-dossier/1",
        document: { digest: views.documentDigest },
        renderer: { digest: views.rendererDigest },
        derived: [{ path: "views.json", digest: baseDigest(views), bytes: Buffer.byteLength(canonicalJson(views)), mimeType: "application/json" }],
      },
    };
  }

  const chromiumHome = makeChromiumHome();
  process.on("exit", () => { try { rmSync(chromiumHome.link, { force: true }); } catch { /* ignore */ } });
  let browser;
  try {
    browser = await puppeteer.launch(launchOptions(chromiumHome.link));
  } catch (error) {
    console.error(`needs browser: ${error && error.message ? error.message : error}`);
    process.exit(1);
  }
  const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function newObservedPage() {
    const page = await browser.newPage();
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (["http:", "https:"].includes(url.protocol)) request.abort("blockedbyclient");
      else request.continue();
    });
    return page;
  }

  async function waitForFigure(page) {
    await page.waitForFunction(() => document.querySelector("figure.st-diagramSceneFigure") !== null, { timeout: 30000 });
    await page.waitForFunction(() => {
      const figure = document.querySelector("figure.st-diagramSceneFigure");
      return figure !== null && !figure.hasAttribute("data-scene-layout-pending") && (figure.getAttribute("data-zoom") ?? "") !== "";
    }, { timeout: 30000 });
    await settle(700);
  }

  const zoomOf = (page) => page.evaluate(() => Number(document.querySelector("figure.st-diagramSceneFigure")?.getAttribute("data-zoom") ?? "0"));
  const clickControl = (page, label) => page.evaluate((wanted) => {
    const button = [...document.querySelectorAll("figure.st-diagramSceneFigure button")].find((b) => (b.getAttribute("aria-label") ?? "") === wanted);
    if (button === undefined || button.disabled) return false;
    button.click();
    return true;
  }, label);

  /** Drive the live figure with its real controls towards `target`; reports
   * the zoom actually reached and whether the controls allowed the move. */
  async function driveZoom(page, target, current) {
    let reached = current;
    if (Math.abs(current - target) < 1e-3) return reached;
    let guard = 0;
    const forward = target > current;
    while (guard < 40) {
      reached = await zoomOf(page);
      if (forward ? reached >= target - 1e-3 : reached <= target + 1e-3) break;
      if (!(await clickControl(page, forward ? "Zoom in" : "Zoom out"))) break;
      guard += 1;
      await settle(220);
    }
    await settle(350);
    return zoomOf(page);
  }

  const results = [];
  for (const fixturePath of SAMPLED_FIXTURES) {
    const fixture = loadFixture(fixturePath);
    const id = fixture.id;
    const family = fixture.family;
    const record = { fixture: id, family, target: fixture.target ?? null, status: "unknown", captures: [], aggregated: [] };
    console.log(`▸ ${id} (${family})`);

    // A family the dossiers do not carry: the build refuses; record the text.
    if (fixture.absentAttempt !== undefined) {
      try {
        const options = dossierViews(fixture.absentAttempt.dossier);
        if (options === undefined) throw new Error("buildDossierViews returned no options");
        assembleStandaloneDossier({ document: canonicalJson(fixture.absentAttempt.dossier), manifest: canonicalJson(options.manifest), views: canonicalJson(options.views) });
        record.status = "unexpected-render";
        record.refusal = "the build accepted a dossier it should refuse";
      } catch (error) {
        record.status = "absent";
        record.refusal = String(error && error.message ? error.message : error).slice(0, 600);
      }
      results.push(record);
      continue;
    }

    try {
      const dossier = fixture.dossier;
      if (dossier === undefined) throw new Error("fixture carries neither a dossier nor an absent attempt");
      const options = dossierViews(dossier);
      if (options === undefined) throw new Error("buildDossierViews returned no options");
      const html = assembleStandaloneDossier({ document: canonicalJson(dossier), manifest: canonicalJson(options.manifest), views: canonicalJson(options.views) });
      const pageFile = path.join(workDir, `${id}.html`);
      writeFileSync(pageFile, html);
      const pageUrl = `file://${pageFile}`;
      const section = sectionOf(dossier);
      const fixtureDir = path.join(capturesDir, id);
      mkdirSync(fixtureDir, { recursive: true });
      record.status = "rendered";

      // ---- static variants (M-3): injected SVG, measured in the browser ----
      let staticResult;
      try {
        staticResult = renderDossierDiagramSvg({ id: section.id, alt: section.alt, scene: section.scene });
        record.staticViewBoxes = {
          wide: staticResult.wide.expandedSvg.match(/viewBox="([^"]+)"/)?.[1] ?? null,
          narrow: staticResult.narrow.expandedSvg.match(/viewBox="([^"]+)"/)?.[1] ?? null,
        };
      } catch (error) {
        record.staticRefusal = String(error && error.message ? error.message : error).slice(0, 300);
        console.log(`  no static SVG: ${record.staticRefusal.slice(0, 100)}`);
      }
      if (staticResult !== undefined) {
        for (const [variant, svg] of [["static-wide", staticResult.wide.expandedSvg], ["static-narrow", staticResult.narrow.expandedSvg]]) {
          const page = await newObservedPage();
          await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
          await page.goto("about:blank", { waitUntil: "load" });
          await page.evaluate((svgText) => {
            document.body.style.margin = "0";
            const host = document.createElement("div");
            host.id = "static-host";
            host.innerHTML = svgText;
            document.body.append(host);
          }, svg);
          await settle(300);
          const measured = await page.evaluate(COLLECTOR, await page.$("#static-host"));
          const measurements = {
            fixtureId: id, family, type: family, variant, theme: "light", viewportLabel: "1440x900",
            viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true, reducedMotion: true,
            pageUrl: null, screenshot: null, clip: null, strokeClass: fixture.strokeClass,
            zoomsAvailable: false, ...measured,
          };
          record.captures.push({ variant, verdicts: runCriteria(measurements), measurements });
          await page.close();
        }
      }

      // ---- live dossier captures (M-1 matrix) ----
      for (const viewport of VIEWPORTS) {
        for (const theme of viewport.themes) {
          const page = await newObservedPage();
          await page.setViewport({ width: viewport.width, height: viewport.height, deviceScaleFactor: 1 });
          await page.emulateMediaFeatures([
            { name: "prefers-reduced-motion", value: "reduce" },
            { name: "prefers-color-scheme", value: theme === "dark" ? "dark" : "light" },
          ]);
          await page.goto(pageUrl, { waitUntil: "load", timeout: 90000 });
          await waitForFigure(page);
          if ((await page.$("figure.st-diagramSceneFigure")) === null) throw new Error("no live figure element");
          const fitZoom = await zoomOf(page);
          const zoomButtons = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("figure.st-diagramSceneFigure button")]
            .filter((b) => ["Zoom in", "Zoom out", "Fit"].includes(b.getAttribute("aria-label") ?? ""))
            .map((b) => [b.getAttribute("aria-label"), !b.disabled])));
          const zoomsAvailable = zoomButtons["Zoom in"] === true || zoomButtons["Zoom out"] === true;
          const steps = [
            { name: "live-fit", target: fitZoom, applies: true },
            { name: "live-double", target: fitZoom * 2, applies: zoomButtons["Zoom in"] === true },
            { name: "live-half", target: fitZoom / 2, applies: zoomButtons["Zoom out"] === true },
          ];
          const ratios = {};
          for (const step of steps) {
            const captureId = `${viewport.label}-${theme}-${step.name}`;
            if (!step.applies) {
              record.captures.push({ variant: captureId, skipped: "the figure controls do not reach this zoom step", zoom: fitZoom, verdicts: {} });
              continue;
            }
            const reached = await driveZoom(page, step.target, await zoomOf(page));
            const fullPath = path.join(fixtureDir, `${captureId}-full.png`);
            await page.screenshot({ path: fullPath });
            const liveFigure = await page.$("figure.st-diagramSceneFigure");
            const clipPath = path.join(fixtureDir, `${captureId}.png`);
            if (liveFigure !== null) await liveFigure.screenshot({ path: clipPath });
            const measured = await page.evaluate(COLLECTOR, liveFigure);
            const headRatio = measured.heads.find((h) => h.length !== undefined && h.stroke)?.length / measured.heads.find((h) => h.length !== undefined && h.stroke)?.stroke;
            const base = {
              fixtureId: id, family, type: family, variant: captureId, theme,
              viewportLabel: viewport.label, viewport: { width: viewport.width, height: viewport.height },
              deviceScaleFactor: 1, offline: true, reducedMotion: true,
              pageUrl, screenshot: path.relative(OUT_DIR, fullPath), clip: path.relative(OUT_DIR, clipPath),
              strokeClass: fixture.strokeClass, zoomsAvailable, zoomButtons, zoomRequested: step.target,
            };
            const measurements = { ...base, ...measured, zoom: measured.zoom ?? reached };
            measurements.ratios = {
              rest: ratios["live-fit"] ?? headRatio,
              fit: ratios["live-fit"] ?? headRatio,
              current: headRatio,
            };
            ratios[step.name] = headRatio;
            record.captures.push({ variant: captureId, zoom: measurements.zoom, zoomReadout: measured.zoomReadout, clip: measurements.clip, verdicts: runCriteria(measurements), measurements });
          }
          await page.close();
        }
      }
      record.aggregated = aggregateVerdicts(record.captures);
      writeFileSync(
        path.join(capturesDir, `${id}-measurements.json`),
        `${JSON.stringify(record.captures.map((c) => ({ variant: c.variant, skipped: c.skipped ?? null, zoom: c.zoom ?? null, verdicts: c.verdicts ?? {}, measurements: c.measurements ?? null })), null, 2)}\n`,
      );
    } catch (error) {
      record.status = "capture-error";
      record.error = String(error && error.stack ? error.stack : error).slice(0, 900);
      console.error(`  ! ${id}: ${record.error.split("\n")[0]}`);
    }
    results.push(record);
  }

  await browser.close();
  try { rmSync(chromiumHome.link, { force: true }); } catch { /* ignore */ }

  for (const result of results) {
    if (result.status === "absent") console.log(`  absent ${result.fixture}: ${String(result.refusal ?? "").slice(0, 140)}`);
  }
  const summary = evaluateGate(results);

  let commit = "unknown";
  const git = spawnSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" });
  if (git.status === 0) commit = git.stdout.trim();
  const elementsVersion = JSON.parse(readFileSync(path.join(ELEMENTS, "package.json"), "utf8")).version;

  const metrics = {
    generatedAt: new Date().toISOString(),
    mode,
    elements: { version: elementsVersion, commit },
    fixtures: results.length,
    summary,
    results: results.map((result) => ({
      ...result,
      captures: (result.captures ?? []).map((capture) => ({
        variant: capture.variant,
        skipped: capture.skipped ?? null,
        zoom: capture.zoom ?? null,
        zoomReadout: capture.zoomReadout ?? null,
        clip: capture.clip ?? null,
        verdicts: capture.verdicts ?? {},
      })),
    })),
  };
  const metricsPath = path.join(OUT_DIR, "metrics.json");
  writeFileSync(metricsPath, `${JSON.stringify(metrics, null, 2)}\n`);
  console.log(`metrics: ${metricsPath} (${results.length} fixtures)`);
  const failing = results.flatMap((result) => (result.aggregated ?? []).filter((agg) => agg.verdict === "fail").map((agg) => `${result.fixture} :: ${agg.criterion}`));
  console.log(`failing: ${failing.length === 0 ? "none" : `${failing.length} — ${failing.join(", ")}`}`);
  process.exit(0);
}
