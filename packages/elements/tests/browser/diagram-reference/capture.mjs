/**
 * Diagram reference capture (RD-01 harness entry).
 *
 *   node capture.mjs --report [--fixtures <dir>] [--out <dir>] [--only <id>]
 *   node capture.mjs --gate   [--fixtures <dir>] [--out <dir>]
 *   node capture.mjs --report --baseline   (rewrite expected-failures.json)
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
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCriteria } from "./criteria.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..", "..", "..", "..");

// ------------------------------------------------------------------ arguments

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
const args = isMain ? process.argv.slice(2) : [];
/** `--build-only`: bring the eight workspaces up to date and stop. The CI job
 * runs it instead of a whole-workspace `npm run build`, so the apps never
 * compile for a harness that reads only these packages. */
const BUILD_ONLY = args.includes("--build-only");
const mode = args.includes("--gate") ? "gate" : args.includes("--report") ? "report" : BUILD_ONLY ? "build" : null;
if (isMain && mode === null) {
  console.error("usage: node capture.mjs (--report | --gate | --build-only) [--fixtures <dir>] [--out <dir>] [--only <id>] [--cached] [--baseline] [--baseline-out <file>]");
  process.exit(2);
}
/** `--cached`: gate on the metrics the immediately preceding `--report` run
 * wrote (same job) instead of re-capturing; the verdicts are re-read, not
 * re-derived, so the ratchet compares the same run. */
const CACHED = process.argv.includes("--cached");
/** `--baseline`: after capturing, rewrite `expected-failures.json` from this
 * run, keyed by fixture, variant and criterion, with both the failing and the
 * passing set. It is the ratchet's own update path: bank the current state, and
 * every later change of a triple is a gate failure. */
const WRITE_BASELINE = process.argv.includes("--baseline") || process.argv.includes("--baseline-out");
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
  { dir: "packages/tokens", markers: ["dist/index.js"], steps: [[TSC, ["-p", "tsconfig.json"]]] },
  { dir: "packages/diagram-core", markers: ["dist/index.js"], steps: [[TSC, ["-p", "tsconfig.json"]]] },
  { dir: "packages/diagram-canvas", markers: ["dist/index.js"], steps: [[path.join(REPO_ROOT, "scripts", "sync-diagram-spacing.mjs"), []], [TSC, ["-p", "tsconfig.json"]]] },
  { dir: "packages/dataviz-core", markers: ["dist/index.js"], steps: [[TSC, ["-p", "tsconfig.json"]]] },
  { dir: "packages/review-core", markers: ["dist/index.js"], steps: [[TSC, ["-p", "tsconfig.json"]], [path.join(REPO_ROOT, "packages", "review-core", "scripts", "build-agent.mjs"), []]] },
  { dir: "packages/themes", markers: ["dist/index.js"], steps: [[TSC, ["-p", "tsconfig.json"]], [path.join(REPO_ROOT, "packages", "themes", "scripts", "build-css.mjs"), []]] },
  { dir: "packages/components-svelte", markers: ["dist/index.js"], steps: [[path.join(REPO_ROOT, "node_modules", ".bin", "svelte-package"), []]] },
  { dir: "packages/elements", markers: ["dist/focus-kit.js", "dist/ports/dossier-views.js", "dist/ports/diagram-svg.js", "dist/focus-kit-manifest.json"], steps: [[TSC, ["-p", "tsconfig.json"]], [TSC, ["-p", "tsconfig.dossier.json"]], [path.join(ELEMENTS, "scripts", "build-browser.mjs"), []]] },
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

/** Installed Playwright browsers, wherever this machine keeps them:
 * `PLAYWRIGHT_BROWSERS_PATH` when it is set, else the per-user cache under
 * `os.homedir()`. Never a hard-coded home directory. */
function playwrightCacheDirs() {
  const configured = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (configured !== undefined && configured !== "" && configured !== "0") return [configured];
  return [path.join(os.homedir(), ".cache", "ms-playwright"), path.join(os.homedir(), "Library", "Caches", "ms-playwright")];
}

function playwrightCacheCandidates() {
  const found = [];
  for (const cacheDir of playwrightCacheDirs()) {
    if (!existsSync(cacheDir)) continue;
    for (const d of readdirSync(cacheDir)) {
      if (!d.startsWith("chromium-")) continue;
      for (const sub of ["chrome-linux64", "chrome-linux", "chrome-mac", "chrome-mac-arm64"]) {
        const bin = path.join(cacheDir, d, sub, "chrome");
        if (existsSync(bin)) found.push(bin);
      }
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
 * limit); this worktree's path leaves too little room, so the profile is
 * reached through a one-character symlink at the repository root
 * (chromium-suite.mjs uses RUNNER_TEMP for the same reason). The link and the
 * directory it points at are both removed on exit (`disposeChromiumHome`). */
export function makeChromiumHome() {
  const tmpDir = path.join(REPO_ROOT, "tmp");
  mkdirSync(tmpDir, { recursive: true });
  const stamp = `${Date.now().toString(36)}${process.pid.toString(36)}`;
  const base = path.join(tmpDir, stamp);
  mkdirSync(base, { recursive: true });
  // On GitHub runners the checkout path is too deep for the 107-byte socket
  // limit; RUNNER_TEMP is shallow (same rule as chromium-suite.mjs).
  const linkRoot = process.env.RUNNER_TEMP && process.env.RUNNER_TEMP.trim() !== "" ? process.env.RUNNER_TEMP : REPO_ROOT;
  const link = path.join(linkRoot, "x");
  try { rmSync(link, { force: true }); } catch { /* already gone */ }
  try { symlinkSync(base, link, "dir"); } catch { /* race: reuse */ }
  mkdirSync(path.join(base, "runtime"), { recursive: true });
  const socketPath = path.join(link, "org.chromium.Chromium.XXXXXX", "SingletonSocket");
  if (socketPath.length > 107) throw new Error(`Chromium singleton socket path too long (${socketPath.length})`);
  return { base, link };
}

/** Remove the profile directory and its symlink; safe to call more than once. */
export function disposeChromiumHome(home) {
  if (home === undefined || home === null) return;
  try { rmSync(home.link, { force: true }); } catch { /* already gone */ }
  try { rmSync(home.base, { recursive: true, force: true }); } catch { /* already gone */ }
}

/** Clean up on the signals a stop leaves behind: `exit` does not run when the
 * process is interrupted, and a profile directory or a browser left then
 * survives the run (P2-1). The three scripts call this once, with the home they
 * made and a getter for the browser they launched. */
export function disposeOnSignals(home, browserOf) {
  const stop = (code) => {
    try { const browser = browserOf(); if (browser !== undefined && browser !== null) void browser.close().catch(() => {}); } catch { /* already gone */ }
    disposeChromiumHome(home);
    process.exit(code);
  };
  process.on("exit", () => disposeChromiumHome(home));
  process.on("SIGINT", () => stop(130));
  process.on("SIGTERM", () => stop(143));
  process.on("SIGHUP", () => stop(129));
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

// ------------------------------------------------------------------ cropping

/** Round to three decimals; a value that is not a number stays as it is. */
const round3 = (n) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : n);

/** Bring the live figure to the top of the viewport and report what the
 * viewport can hold. The dossier puts the figure some 400 px down its column,
 * so a capture taken at scroll 0 was cut by the viewport, not by the renderer:
 * 11 of the 77 rendered plates showed a figure shorter than its own viewport
 * with its bottom missing (P1-8). */
async function scrollFigureToTop(page) {
  return page.evaluate(() => {
    const figure = document.querySelector("figure.st-diagramSceneFigure");
    if (figure === null) return { scrollY: window.scrollY, height: 0, viewportHeight: window.innerHeight, fits: false };
    const top = figure.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, Math.max(0, Math.round(top)));
    const box = figure.getBoundingClientRect();
    return { scrollY: window.scrollY, height: box.height, top: box.top, viewportHeight: window.innerHeight, fits: box.height <= window.innerHeight + 1 };
  });
}

/** Cut the figure out of a full-viewport screenshot. The plate verifier must
 * prove equality with the capture a reader saw, so the clipped file is a crop
 * of `-full.png`, never a second screenshot of the same element: the page
 * decodes the capture it just took and re-encodes the cropped pixels. */
async function captureCropped(page, fullPath, outPath, rect) {
  const shot = await page.screenshot(rect === null || rect === undefined ? undefined : { captureBeyondViewport: true });
  writeFileSync(fullPath, shot);
  if (rect === null || rect === undefined || !(rect.w > 0) || !(rect.h > 0)) return;
  const b64 = await page.evaluate(async ({ dataUrl, crop }) => {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("capture decode failed"));
      img.src = dataUrl;
    });
    const x0 = Math.max(0, Math.min(img.naturalWidth - 1, Math.round(crop.x)));
    const y0 = Math.max(0, Math.min(img.naturalHeight - 1, Math.round(crop.y)));
    const w = Math.max(1, Math.min(img.naturalWidth - x0, Math.round(crop.w)));
    const h = Math.max(1, Math.min(img.naturalHeight - y0, Math.round(crop.h)));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, x0, y0, w, h, 0, 0, w, h);
    return canvas.toDataURL("image/png").split(",")[1];
  }, { dataUrl: `data:image/png;base64,${shot.toString("base64")}`, crop: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } });
  writeFileSync(outPath, Buffer.from(b64, "base64"));
}

// ---------------------------------------------------------------- collector

/** In-page measurement collector (M-2). Serialised into the page by
 * `capture.mjs` via `page.evaluate`. `root` is the live figure element or the
 * container holding an injected static SVG; returns the `measurements` object
 * documented at the head of `criteria.mjs`. Every length is read from the
 * painted box (`getBoundingClientRect`, `getScreenCTM`), never from the source
 * constant. */
export const COLLECTOR = (root) => {
  const round3 = (n) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : n);
  const finite = (n) => typeof n === "number" && Number.isFinite(n);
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
  // A length is written bare in a world coordinate and with a `px` suffix by a
  // presenter that templates its own unit; both are the same number.
  const attrNum = (el, name) => {
    if (el === null || el === undefined) return undefined;
    const v = el.getAttribute(name);
    if (v === null) return undefined;
    const n = Number(String(v).trim().replace(/px$/, ""));
    return Number.isFinite(n) ? n : undefined;
  };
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
    for (const seg of segs) {
      seg.curved = seg.cmd === "C" || seg.cmd === "Q" || seg.cmd === "A";
      seg.dx = seg.to.x - seg.from.x;
      seg.dy = seg.to.y - seg.from.y;
      seg.controlY = seg.c2 !== undefined ? seg.c2.y : seg.c1 !== undefined ? seg.c1.y : undefined;
      seg.controlX = seg.c2 !== undefined ? seg.c2.x : seg.c1 !== undefined ? seg.c1.x : undefined;
    }
    return segs;
  };
  /** Ink box of the text blocks of a symbol, in the symbol's own coordinates. */
  /** Painted box of one element, in screen px: its ink through its own
   * `getScreenCTM()`, so a shape inside a transformed group is measured where
   * the reader sees it. */
  const paintedBoxOf = (el) => {
    if (el === null || el === undefined) return null;
    const ctm = el.getScreenCTM ? el.getScreenCTM() : null;
    const ink = el.getBBox ? el.getBBox() : null;
    if (ctm === null || ink === null) { const r = box(el); return { x: r.x, y: r.y, w: r.w, h: r.h }; }
    const corners = [
      [ink.x, ink.y], [ink.x + ink.width, ink.y], [ink.x, ink.y + ink.height], [ink.x + ink.width, ink.y + ink.height],
    ].map(([x, y]) => ({ x: x * ctm.a + y * ctm.c + ctm.e, y: x * ctm.b + y * ctm.d + ctm.f }));
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const textBoxOf = (scope, ownerScreenRect) => {
    const texts = [...scope.querySelectorAll("text")];
    if (texts.length === 0) {
      const r = box(scope);
      return { x: r.x - ownerScreenRect.x, y: r.y - ownerScreenRect.y, w: r.w, h: r.h, bottom: r.h, top: r.y - ownerScreenRect.y };
    }
    const boxes = texts.map((t) => box(t));
    const top = Math.min(...boxes.map((b) => b.y)) - ownerScreenRect.y;
    const bottom = Math.max(...boxes.map((b) => b.y + b.h)) - ownerScreenRect.y;
    return { top, bottom, h: bottom - top };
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
  /** How far a box reaches from a polyline: the closest segment is sampled at a
   * step fine enough to resolve a curve, and each sample is measured from the
   * box, not from its centre. */
  const rectDistanceToPolyline = (r, pts) => {
    if (pts.length === 0) return Number.POSITIVE_INFINITY;
    if (pts.length === 1) return rectDistance(pts[0], r);
    let best = Number.POSITIVE_INFINITY;
    for (let k = 1; k < pts.length; k += 1) {
      const a = pts[k - 1];
      const b = pts[k];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(1, Math.min(64, Math.ceil(length)));
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        best = Math.min(best, rectDistance({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, r));
      }
    }
    return best;
  };
  const overlaps = (a, b) => !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const inside = (inner, outer) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1;

  // ---- paint samples ------------------------------------------------------
  // ArchiMate layer colours of the plates (referential §4.M, light theme); the
  // dark plates are read through the same tokens, so a dark capture compares
  // against the dark set (§4.M AM-7 asks for the token mapping, not the hex).
  /** The page background per theme (the plate canvas is white; the dark page is
   * the DS surface). Read off the document, so a token change moves it. */
  const pageBackground = () => {
    const body = getComputedStyle(document.body ?? document.documentElement).backgroundColor;
    return parseColor(body) === null ? (themeIsDark ? "#0f172a" : "#ffffff") : body;
  };
  const PLATE_LAYER_FILL = {
    strategy: { light: "#f5dec4", dark: "#4a3a28" },
    business: { light: "#fef3b5", dark: "#4a4526" },
    application: { light: "#cfe9fc", dark: "#1e3a52" },
    technology: { light: "#c9f2c9", dark: "#1f3d25" },
    physical: { light: "#d6ebd4", dark: "#24382a" },
    motivation: { light: "#e5d8fc", dark: "#332a4a" },
    "implementation-migration": { light: "#fde0e0", dark: "#48292c" },
    grouping: { light: "#f8fafc", dark: "#1e293b" },
    location: { light: "#f5e6d8", dark: "#3f3126" },
  };
  const themeIsDark = (() => {
    const html = document.documentElement;
    const declared = html.getAttribute("data-theme") ?? html.getAttribute("data-color-scheme") ?? document.body?.getAttribute("data-theme");
    if (typeof declared === "string" && /dark|sombre/i.test(declared)) return true;
    if (typeof declared === "string" && /light|clair/i.test(declared)) return false;
    return matchMedia("(prefers-color-scheme: dark)").matches;
  })();
  const parseColor = (value) => {
    const text = String(value ?? "").trim();
    const rgb = text.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
    if (rgb !== null) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
    const hex = text.match(/^#([0-9a-f]{6})$/i);
    if (hex !== null) return { r: parseInt(hex[1].slice(0, 2), 16), g: parseInt(hex[1].slice(2, 4), 16), b: parseInt(hex[1].slice(4, 6), 16) };
    return null;
  };
  /** Distance between two paints as the eye sees it (0 identical). */
  const colorDistance = (a, b) => {
    const one = parseColor(a);
    const two = parseColor(b);
    if (one === null || two === null) return Number.NaN;
    return Math.hypot(one.r - two.r, one.g - two.g, one.b - two.b);
  };
  const luminance = (color) => {
    const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  };
  const contrast = (a, b) => {
    const one = parseColor(a);
    const two = parseColor(b);
    if (one === null || two === null) return Number.NaN;
    const [hi, lo] = [luminance(one), luminance(two)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const tokenPaint = (el) => {
    for (let node = el; node !== null && node !== undefined; node = node.parentElement) {
      const raw = node.getAttribute && node.getAttribute("style");
      if (typeof raw === "string" && raw.includes("var(--st-")) return true;
    }
    return false;
  };
  /** Every colour-bearing declaration under a box: does one resolve a token,
   * and is every literal colour the fallback of a token rather than a value of
   * its own? A literal is a fallback only when it sits inside the same
   * declaration as `var(--st-…)`, as in `var(--st-x, #fff)`. */
  const paintSample = (el) => {
    const properties = [];
    let hardcoded = false;
    let token = false;
    let bareLiteral = false;
    // A `var(--st-…)` written with no second argument falls back to nothing: a
    // reader that cannot resolve the token paints the property unset, which is
    // what the static ERD tables show (P1-2).
    let tokenNoFallback = false;
    const inspect = (attr, raw) => {
      const value = String(raw);
      properties.push({ attr, raw: value.slice(0, 60) });
      const hasVar = value.includes("var(--st-");
      const literal = /^#[0-9a-f]{3,8}$/i.test(value) || /^rgba?\(/.test(value);
      if (hasVar) token = true;
      if (/var\(\s*--st-[^,)]*\)/.test(value)) tokenNoFallback = true;
      if (literal) hardcoded = true;
      if (literal) return;
      // A declaration that carries a literal outside its `var(…)` fallbacks.
      const withoutFallbacks = value.replace(/var\(\s*--st-[^)]*\)/g, "");
      if (/(^|[^-\w])#[0-9a-f]{3,8}\b/i.test(withoutFallbacks) || /rgba?\(/.test(withoutFallbacks)) bareLiteral = true;
    };
    for (const node of [el, ...el.querySelectorAll("*")].slice(0, 120)) {
      for (const attr of ["fill", "stroke", "color"]) {
        const raw = node.getAttribute?.(attr);
        if (raw === null || raw === undefined) continue;
        inspect(attr, raw);
      }
      const inline = node.getAttribute?.("style");
      if (typeof inline === "string" && inline.includes("color")) {
        for (const declaration of inline.split(";")) {
          if (!declaration.includes("color")) continue;
          inspect("style", declaration.split(":").slice(1).join(":").trim());
        }
      }
    }
    return {
      properties: properties.slice(0, 40),
      hardcoded,
      token,
      tokenNoFallback,
      // A literal inside a token's fallback is fine; a literal standing alone
      // is a hard-coded colour that no theme can repaint.
      hasTokenFallback: hardcoded ? !bareLiteral : token,
    };
  };
  const statuses = [];
  const layers = [];
  const paintRows = [];
  // Declared with the other accumulators, before the head and label passes: the
  // head fallback a sequence message needs reads this list (P1-6 c), and a
  // `const` read before its declaration threw a temporal-dead-zone error that
  // turned both sequence fixtures into a capture error.
  const lifelines = [];
  // What the renderers flag as truncated, unplaced or unknown-icon: the same
  // family of facts as a layout diagnostic, and read instead of assumed empty
  // (W-2, P1-6).
  const truncations = [];

  // ---- helpers over the painted box ---------------------------------------
  /** Geometric height of a corner radius: a rounded box passes through
   * `(inset, inset)` and `(inset, h − inset)` at both ends of the arc, so the
   * radius is `+(h − 2·inset)`. A fractional radius above `h/2` is painted as a
   * stadium (the CSS used value is clamped), which is what L-5 and Y-STA grade. */
  const radiusOfBox = (raw, h) => {
    if (!Number.isFinite(raw) || raw <= 0 || !(h > 0)) return 0;
    return Math.min(raw, h / 2);
  };

  // ---- nodes --------------------------------------------------------------
  const nodes = [...root.querySelectorAll("[data-scene-occurrence]")].map((el) => {
    const r = box(el);
    // The kind of a node is read from the class the host paints, which both the
    // live tree and the static SVG carry (`.st-diagramCard`, `.st-diagramZone`,
    // …): `data-scene-kind` lives on the live tree only, and a hook only one of
    // the two publishes would leave the static plates ungraded (P1-2).
    const paintedKind = el.querySelector(".st-diagramZone") !== null ? "zone"
      : el.querySelector(".st-diagramCard") !== null ? "card"
        : el.querySelector(".st-diagramStateBox, .st-diagramStatePseudo") !== null ? "state"
          : el.querySelector("[data-erd-card-surface]") !== null ? "erd"
            : el.querySelector(".st-diagramProcessBox") !== null ? "process"
              : el.hasAttribute("data-authored-legend") ? "legend" : undefined;
    const kind = el.getAttribute("data-scene-kind") ?? paintedKind;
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
    // The header lines as painted, and the role each one plays. Both hosts and
    // the static SVG name every line block with the class of the chart, never
    // with an attribute a single host would add: `st-diagramCard-kicker`,
    // `-title`, `-line`, `-detail`, `-footerLine`, `st-diagramZone-subtitle`,
    // `-description` (P1-2). `text` flattens the subtree and repeats what the
    // eye reads once.
    const LINE_ROLES = [
      ["kicker", ".st-diagramCard-kicker"],
      ["title", ".st-diagramCard-title"],
      ["body", ".st-diagramCard-line"],
      ["body", ".st-diagramCard-body"],
      ["detail", ".st-diagramCard-detail"],
      ["footer", ".st-diagramCard-footerLine"],
      ["subtitle", ".st-diagramZone-subtitle"],
      ["description", ".st-diagramZone-description"],
      ["kicker", ".st-diagramZone-kicker"],
      ["title", ".st-diagramZone-title"],
    ];
    const lineBlocks = [...el.querySelectorAll(LINE_ROLES.map(([, selector]) => selector).join(", "))];
    const roleOfBlock = (block) => LINE_ROLES.find(([, selector]) => block.matches(selector))?.[0];
    node.textLines = uniq(lineBlocks
      .map((block) => String(block.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter((value) => value !== ""));
    // The roles the header paints, one entry per painted line: D-2 and ARCH-1
    // count the roles, so two lines that paint the same word stay two roles.
    node.lineRoles = lineBlocks.map(roleOfBlock).filter((role) => typeof role === "string" && role !== "");
    // A box is clipped when its own painting does not fit: its used size
    // (offsetWidth, fractional) against what its content needs (scrollWidth).
    // For a node the layout sized, both are equal by construction; a title that
    // overflows its card does show here. Only a card and a zone are read that
    // way: every other kind is painted by SVG, whose ink box the wrapper's
    // scroll size does not describe, and the four numbers are published as a
    // `scrollBox` for the rule RD-01b adds (P1-7 c).
    const scrollTest = !isStatic && (kind === "card" || kind === "zone") && el.offsetWidth > 0 && el.offsetHeight > 0;
    node.clipped = scrollTest && (el.scrollWidth > el.offsetWidth + 1 || el.scrollHeight > el.offsetHeight + 1);
    if (!isStatic && kind !== "card" && kind !== "zone") node.scrollBox = { sw: el.scrollWidth, sh: el.scrollHeight, ow: el.offsetWidth, oh: el.offsetHeight };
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
    // criterion grades are read through the display scale. Every value below
    // comes from the painted shape: the radius through its inscribed corners,
    // the border from the visible stroke edge.
    node.displayScale = node.paintedScale;
    const first = el.querySelector("rect, path, polygon, circle, ellipse");
    // The status is read from the attribute the renderers publish on the card
    // and on the zone (`data-proposed`, shared by the Svelte and SVG twins),
    // never inferred from a word of the card text (P2-12). A box that
    // publishes nothing is `existing`, which is what the renderer paints.
    const statusEl = el.matches("[data-proposed]") ? el : (el.querySelector("[data-proposed]") ?? el.querySelector(".st-diagramCard, .st-diagramZone"));
    const declaredStatus = statusEl?.getAttribute?.("data-proposed") === "true" ? "new" : (statusEl === null || statusEl === undefined ? undefined : "existing");
    if (declaredStatus !== undefined && declaredStatus !== "") {
      // The status badge is the host's own marked element; a renderer that
      // paints no badge is reported with an empty word, not with a position.
      const badgeEl = el.querySelector("[data-card-status]");
      const badgeText = String(badgeEl?.textContent ?? "").replace(/\s+/g, " ").trim();
      const dashed = (() => {
        const target = el.querySelector(".st-diagramCard, .st-diagramZone, [data-proposed]") ?? el;
        const raw = `${style(target, "borderTopStyle") ?? ""} ${target.getAttribute?.("stroke-dasharray") ?? ""}`;
        return /dashed/.test(raw.toLowerCase());
      })();
      const cardEl = el.querySelector(".st-diagramCard, .st-diagramZone");
      const badgeAt = badgeEl === null || badgeEl === undefined ? undefined : (() => {
        const b = box(badgeEl);
        return b.x + b.w / 2 > r.x + r.w / 2 && b.y + b.h / 2 < r.y + r.h / 2 ? "kicker-right" : "elsewhere";
      })();
      statuses.push({
        occurrence: node.occurrence,
        status: declaredStatus,
        painted: true,
        dashed,
        badge: badgeText,
        badgeAt,
        borderWidth: cardEl ? px(style(cardEl, "borderTopWidth")) : undefined,
        colourOnly: badgeText === "",
        varPaint: tokenPaint(el),
        hasTokenFallback: paintSample(el).hasTokenFallback,
        // K-6: the category palette colours the accent bar and the icon only.
        // The fill of the box is read, and compared with the accent it carries.
        paletteOnFill: (() => {
          if (cardEl === null) return undefined;
          const fill = style(cardEl, "backgroundColor");
          const accent = style(cardEl, "borderLeftColor");
          return fill === "" || accent === "" ? undefined : colorDistance(fill, accent) <= 6;
        })(),
        textContrast: cardEl === null ? undefined : contrast(style(cardEl, "color"), style(cardEl, "backgroundColor")),
        borderContrast: cardEl === null ? undefined : contrast(style(cardEl, "borderTopColor"), pageBackground()),
      });
    }
    if (first !== null && !isStatic) {
      const cardEl = el.querySelector(".st-diagramCard, .st-diagramZone");
      // The border of a class-painted box is a world length the figure scales:
      // a 2 px CSS border under a world transform of 0.62 is painted 1.24 px,
      // and S-1 graded the CSS value against a link read in painted px, so the
      // ratio came out at 0.672 at 412 (P1-6 a). The painted border is the CSS
      // width through the node's own matrix, exactly like the link stroke.
      const ownScale = (() => {
        const ctm = el.getScreenCTM ? el.getScreenCTM() : null;
        return ctm !== null && ctm !== undefined ? Math.hypot(ctm.a, ctm.b) : worldMatrix.a;
      })();
      node.boxScale = round3(ownScale);
      node.borderWidth = cardEl
        ? round3((px(style(cardEl, "borderTopWidth")) ?? 0) * ownScale)
        : round3((attrNum(first, "stroke-width") ?? 0) * ownScale);
      node.borderWorld = cardEl ? round3(px(style(cardEl, "borderTopWidth")) ?? 0) : round3(attrNum(first, "stroke-width") ?? 0);
      node.shapeRadius = cardEl ? radiusOfBox(px(style(cardEl, "borderTopLeftRadius")), r.h) : (attrNum(first, "rx") ?? 0) * ownScale;
      node.corners = cardEl ? { tl: node.shapeRadius, tr: node.shapeRadius, br: node.shapeRadius, bl: node.shapeRadius } : undefined;
      node.shape = tagOf(first);
      // The accent bar is a painted border, not a constant: it sits on the left
      // when the left edge and the other three do not paint the same width (nor
      // the same colour).
      if (cardEl) {
        const widths = ["Top", "Right", "Bottom", "Left"].map((edge) => px(style(cardEl, `border${edge}Width`)) ?? 0);
        const colours = ["Top", "Right", "Bottom", "Left"].map((edge) => style(cardEl, `border${edge}Color`));
        const leftOwn = widths[3] > Math.max(widths[0], widths[1], widths[2]) + 0.5 || (colours[3] !== "" && colours[3] !== colours[0]);
        node.accentSide = leftOwn ? "left" : "none";
        node.accentWidth = round3(widths[3]);
      }
    } else if (first !== null) {
      node.borderWidth = (attrNum(first, "stroke-width") ?? 0) * rootScale;
      // D-1 grades the class border in world units: the painted width above is a
      // length the figure scaled, and comparing it with 2 failed 452 times.
      node.borderWorld = attrNum(first, "stroke-width") ?? 0;
      node.shapeRadius = (attrNum(first, "rx") ?? 0) * rootScale;
      node.shape = tagOf(first);
    }
    // The world size a class prescribes: the anatomy box of a card or a zone
    // survives the display scale, so D-1 compares it with 352 x 154 (v2) and
    // 460 x 200 (v1).
    if (node.rectWorld !== undefined && node.paintedScale > 0) node.worldSize = { w: round3(node.rectWorld.w), h: round3(node.rectWorld.h) };
    // A card's text block, measured as one box: D-6 grades the shortest side of
    // the room the renderer left for the content.
    const cardTextEl = el.querySelector(".st-diagramCard__body, .st-diagramCard, .st-diagramZone");
    if (cardTextEl !== null) {
      const cs = getComputedStyle(cardTextEl);
      node.paddingTop = round3(px(cs.paddingTop) ?? 0);
      node.paddingBottom = round3(px(cs.paddingBottom) ?? 0);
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
        // The cylinder is painted as a straight-walled body closed by a rim on
        // top: there is no lower half-ellipse, so the bottom of the shape is a
        // corner, never a centre. Y-CYL-1 and Y-CYL-3 are graded on that
        // painted fact (`bottomLift` 0) instead of on a modelled radius.
        const bodyD = [...boxGroup.querySelectorAll("path")].map((p) => p.getAttribute("d") ?? "").join(" ");
        const bodySegs = parseD(bodyD);
        const curved = bodySegs.filter((seg) => seg.curved);
        const bottomArc = curved.filter((seg) => seg.to.y > seg.from.y + 1);
        const cornerY = bodySegs.reduce((acc, seg) => Math.max(acc, seg.to.y), Number.NEGATIVE_INFINITY);
        const centreY = bottomArc.reduce((acc, seg) => Math.max(acc, seg.to.y), Number.NEGATIVE_INFINITY);
        node.cylinder = {
          ry: round3(ry),
          topRy: round3(ry),
          bottomRy: round3(bottomArc.length === 0 ? 0 : ry * s),
          rx: round3((attrNum(sEllipse, "rx") ?? 0) * s),
          // A body that closes on a flat edge lifts its bottom centre by
          // nothing: `bottomLift` is only defined when an arc is painted there.
          bottomLift: bottomArc.length === 0 ? 0 : (Number.isFinite(cornerY) && Number.isFinite(centreY) ? round3(Math.max(0, (centreY - cornerY) * s)) : undefined),
          closedOutline: bottomArc.length > 0,
        };
        node.textBox = textBoxOf(boxGroup, r);
        const ellipseBox = paintedBoxOf(sEllipse);
        const textBox = node.textBox;
        // Y-CYL-2: the gap between the painted text and the lowest point of the
        // top ellipse, both read where they are drawn.
        node.cylinderTextGap = ellipseBox === null || textBox === null
          ? undefined
          : round3((textBox.top + r.y) - (ellipseBox.y + ellipseBox.h));
      }
      if (node.attrVariant === "document") {
        const foldEl = boxGroup.querySelector("[data-dataflow-fold]");
        const foldSegs = parseD(foldEl?.getAttribute("d") ?? "");
        // A move command is not a painted length: the first `M` of the fold path
        // was counted as a segment from (0, 0), which made the fold 135 px on a
        // corner of 14 (P1-6 f).
        const foldDraws = foldSegs.filter((seg) => seg.cmd !== "M" && seg.cmd !== "Z");
        const foldSize = foldDraws.length === 0 ? 0 : Math.max(...foldDraws.map((seg) => Math.max(Math.abs(seg.to.x - seg.from.x), Math.abs(seg.to.y - seg.from.y))));
        const mainSegs = parseD(sPath?.getAttribute("d") ?? "");
        // A wave is a curve on the bottom edge, one period, amplitude 4 to 6 px
        // (referential §3.5): a document that only bends its fold does not
        // have one. The text may sit below a wavy bottom only if the wave is
        // absent, which is the defect the criterion names.
        // The bottom edge is read in the path's own drawing space: a wave is a
        // curve that leaves and returns to the bottom baseline with an
        // amplitude of 4 to 6 px (referential §3.5). A document that only bends
        // its fold has none, which is the defect the criterion names.
        const bodyBox = sPath !== null && sPath.getBBox ? sPath.getBBox() : null;
        const baseline = bodyBox === null ? Number.NaN : bodyBox.y + bodyBox.height;
        const bottomCurves = mainSegs.filter((seg) => seg.curved
          && Math.abs(seg.from.y - baseline) <= 1.5 && Math.abs(seg.to.y - baseline) <= 1.5
          && Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y) > 1);
        const amplitude = bottomCurves.length === 0 ? 0 : Math.max(...bottomCurves.map((seg) => Math.abs((seg.controlY ?? seg.from.y) - baseline)));
        // `textBelowWave` is the fact Y-DOC names: the painted top of the text
        // block against the painted lowest point of the body. It is read, never
        // asserted false — an unread text block leaves it undefined.
        const bodyPainted = sPath === null ? null : paintedBoxOf(sPath);
        const textBoxPainted = textBoxOf(boxGroup, r);
        node.documentShape = {
          fold: foldDraws.length > 0,
          foldSize: round3(foldSize * s),
          wave: bottomCurves.length > 0 && amplitude >= 1,
          waveAmplitude: round3(amplitude * s),
          bodyBottom: bodyPainted === null ? undefined : round3(bodyPainted.y + bodyPainted.h),
          textBelowWave: textBoxPainted === null || bodyPainted === null ? undefined : textBoxPainted.top + r.y > bodyPainted.y + bodyPainted.h - 1,
        };
      }
      if (node.attrVariant === "source" || node.attrVariant === "sink") {
        const nums = (sPoly?.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n));
        const corners = nums.length >= 8 ? [0, 2, 4, 6].map((i) => ({ x: nums[i], y: nums[i + 1] })) : [];
        // A parallelogram has two vertical sides and two slanted ones: the
        // slant is the horizontal offset between the ends of the top edge,
        // whatever corner the polygon starts at.
        const slanted = corners.length === 4 ? Math.abs(corners[0].x - corners[1].x) : 0;
        const upright = corners.length === 4 ? Math.abs(corners[0].x - corners[3].x) : Number.NaN;
        node.parallelogram = corners.length === 4 && slanted > 0.5 && upright < 0.5;
        node.slant = corners.length === 4 ? round3(slanted * s) : undefined;
      }
      if (node.attrVariant === "transform" || node.attrVariant === "task" || node.attrVariant === "start" || node.attrVariant === "end") {
        if (sRect !== null) { node.shape = "rect"; node.shapeRadius = round3((attrNum(sRect, "rx") ?? 0) * s); }
        // The transform radius is the painted one: a host that rounds the
        // rectangle with CSS rather than `rx` is measured the same way.
        if (!isStatic) {
          const radius = px(style(el.querySelector("rect") ?? el, "borderTopLeftRadius"));
          if (finite(radius) && radius > 0) node.shapeRadius = round3(radius);
        }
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
      // The table's own scale, read from its matrix: the painted box is what the
      // layout box was scaled into, so ERD-2 compares two painted lengths.
      const svgMatrix = svg !== null && svg.getScreenCTM ? svg.getScreenCTM() : null;
      const tableScale = svgMatrix ? Math.hypot(svgMatrix.a, svgMatrix.b) : rootScale;
      node.layoutScale = round3(tableScale);
      node.headerH = bands.length > 0 ? round3(bands[0] * tableScale) : undefined;
      node.rowH = zebras.length > 0 ? round3(Math.max(...zebras) * tableScale) : undefined;
      node.paintedScale = vb.length === 4 && vb[2] > 0 ? r.w / vb[2] : 1;
      // ERD-2 compares two painted boxes: the table the reader sees and the
      // box the layout reserved for it — never the painted box scaled by a
      // ratio derived from itself, which is equal by construction. Live, the
      // reservation is the wrapper box the engine placed; static, the table is
      // the whole view box of the nested SVG at the root scale.
      const declaredBox = isStatic
        ? (vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? { w: vb[2] * rootScale, h: vb[3] * rootScale } : undefined)
        : { w: r.w, h: r.h };
      const paintedTable = isStatic
        ? (el.querySelector("[data-erd-card-surface]") === null ? null : paintedBoxOf(el.querySelector("[data-erd-card-surface]")))
        : (svg === null ? null : paintedBoxOf(svg));
      if (declaredBox !== undefined) {
        node.declaredWidth = round3(declaredBox.w);
        node.declaredHeight = round3(declaredBox.h);
        node.paintedWidth = paintedTable === null ? undefined : round3(paintedTable.w);
        node.paintedHeight = paintedTable === null ? undefined : round3(paintedTable.h);
      }
      const texts = [...(svg?.querySelectorAll("text") ?? [])];
      const titleText = texts.find((t) => !t.hasAttribute("data-erd-key") && !t.hasAttribute("data-erd-fold-indicator") && (attrNum(t, "font-weight") ?? 0) >= 600);
      const rowText = texts.find((t) => t.hasAttribute("data-erd-key")) ?? texts.find((t) => (attrNum(t, "font-size") ?? 0) < 13);
      node.titleFont = titleText ? round3((attrNum(titleText, "font-size") ?? 0) * tableScale) : undefined;
      node.rowFont = rowText ? round3((attrNum(rowText, "font-size") ?? 0) * tableScale) : undefined;
      const surface = svg?.querySelector("[data-erd-card-surface]");
      if (surface) {
        node.shape = "rect";
        node.shapeRadius = round3((attrNum(surface, "rx") ?? 0) * tableScale);
        // The presentation writes `stroke-width="var(--st-…-strokeWidth)"`, a
        // value no number parses out of the attribute: the painted width is the
        // computed one, and the attribute stays as the author wrote it (P1-6 g).
        const raw = surface.getAttribute("stroke-width");
        const computed = px(style(surface, "strokeWidth"));
        node.borderWidth = round3((Number.isFinite(computed) ? computed : (attrNum(surface, "stroke-width") ?? 0)) * tableScale);
        node.borderWorld = raw ?? null;
      }
    }
    if (kind === "class") {
      node.compartments = [...el.querySelectorAll("[data-uml-compartment]")].length || undefined;
    }
    const layer = el.getAttribute("data-archimate-layer") ?? el.querySelector("[data-archimate-layer]")?.getAttribute("data-archimate-layer") ?? undefined;
    if (layer !== undefined) {
      // The silhouette and the icon are read, never assumed: the icon group is
      // `data-diagram-icon` (the ArchiMate SVG marks it `data-archimate-icon`),
      // the silhouette is the painted shape it draws, and the fill is read off
      // whatever paints the surface (a background or an SVG `fill`).
      const icon = el.querySelector("[data-diagram-icon], [data-archimate-icon], [data-archimate-mark]");
      const iconBox = icon === null ? null : box(icon);
      const surfaceEl = el.querySelector(".st-diagramCard, .st-diagramZone") ?? el;
      const fill = (() => {
        const background = style(surfaceEl, "backgroundColor");
        if (background !== "" && background !== "rgba(0, 0, 0, 0)") return background;
        const painted = surfaceEl.querySelector?.("[data-archimate-shape] path, [data-archimate-shape] polygon, [data-archimate-shape] rect")
          ?? el.querySelector("[data-archimate-shape] path, [data-archimate-shape] polygon, [data-archimate-shape] rect");
        return painted === null || painted === undefined ? "" : (style(painted, "fill") ?? painted.getAttribute("fill") ?? "");
      })();
      const plateFill = PLATE_LAYER_FILL[layer]?.[themeIsDark ? "dark" : "light"];
      node.archimate = {
        silhouette: el.getAttribute("data-archimate-shape") ?? el.querySelector("[data-archimate-shape]")?.getAttribute("data-archimate-shape") ?? layer,
        // A generic r7 card draws no `data-archimate-shape`: that is the fact
        // AM-8 names, read on the painted mark rather than on the family.
        genericCard: el.querySelector("[data-archimate-shape]") === null && el.getAttribute("data-archimate-shape") === null,
        layerFill: fill !== "" && fill !== "none" && fill !== "rgba(0, 0, 0, 0)",
        iconPosition: iconBox === null ? undefined : (iconBox.x + iconBox.w / 2 < r.x + r.w / 2 && iconBox.y + iconBox.h / 2 < r.y + r.h / 2 ? "upper-left" : "elsewhere"),
        iconGlyph: icon?.getAttribute("data-diagram-icon") ?? icon?.getAttribute("data-archimate-icon") ?? undefined,
      };
      layers.push({
        occurrence: node.occurrence, layer, painted: true,
        // K-7 reads a boolean, AM-7 a painted distance: both are published, and
        // `fillMatchesLayer` is the match itself rather than the distance it is
        // derived from (P1-6 h).
        fillMatchesLayer: plateFill === undefined ? undefined : colorDistance(fill, plateFill) <= 24,
        fillDistance: plateFill === undefined ? undefined : round3(colorDistance(fill, plateFill)),
        fill, plateFill, matchesPlate: plateFill === undefined ? undefined : colorDistance(fill, plateFill) <= 24,
      });
    }
    if (kind === "card" || kind === "zone" || node.isStep || kind === "erd") {
      // X-T1 reads the paint: does any declaration under this box resolve a
      // token, and does every colour resolve without falling back to a literal?
      const paint = paintSample(el);
      paintRows.push({ occurrence: node.occurrence, hardcoded: paint.hardcoded, hasTokenFallback: paint.hasTokenFallback, tokenNoFallback: paint.tokenNoFallback, properties: paint.properties });
      // The truncation and unknown-icon flags the renderers publish on the box
      // itself are diagnostics of the same weight as a layout one.
      for (const flag of ["data-card-overflow", "data-zone-overflow"]) {
        const slot = el.getAttribute(flag) ?? el.querySelector(`[${flag}]`)?.getAttribute(flag);
        if (typeof slot === "string" && slot !== "") truncations.push({ occurrence: node.occurrence, code: flag === "data-card-overflow" ? "card-overflow" : "zone-overflow", slot });
      }
      if (el.hasAttribute("data-card-icon-unknown") || el.querySelector("[data-card-icon-unknown]") !== null) truncations.push({ occurrence: node.occurrence, code: "card-icon-unknown" });
    }
    return node;
  });

  // ---- edges, heads, markers ----------------------------------------------
  // Every painted length comes from the element that paints it: the stroke from
  // the edge's own `getScreenCTM()`, the head from the path the renderer draws
  // (`[data-connector-part="head"]` in both hosts, or a `<marker>` for an edge
  // that carries `marker-end`). Nothing is derived from an unused marker.
  const screenOf = (el) => (el !== null && el !== undefined && el.getScreenCTM ? el.getScreenCTM() : null);
  const toScreenIn = (el, x, y) => {
    const ctm = screenOf(el);
    const svg = el?.ownerSVGElement ?? rootsvg;
    if (ctm === null || svg === null || svg === undefined || svg.createSVGPoint === undefined) return toScreen(x, y);
    const point = svg.createSVGPoint();
    point.x = x;
    point.y = y;
    const screen = point.matrixTransform(ctm);
    return { x: screen.x, y: screen.y };
  };
  // A sequence message is its own connector: the host tags it three times
  // (`data-scene-edge`, `data-sequence-message`, `data-connector-part="line"`).
  // The sequence matrix below reads it once, with its own state (`message`), so
  // the flat scene pass skips that element instead of collecting the same route
  // twice with two different occurrences.
  const edgeEls = [...root.querySelectorAll("[data-scene-edge]")].filter(
    (el) => el.closest("[data-sequence-message]") === null,
  );
  const edges = edgeEls.map((el) => {
    const d = el.getAttribute("d") ?? "";
    const pts = (tagOf(el) === "path" ? polylineOf(el) : polylineOf(el)).map((p) => toScreenIn(el, p.x, p.y));
    const ve = el.getAttribute("vector-effect") ?? style(el, "vectorEffect") ?? "none";
    const world = attrNum(el, "stroke-width") ?? px(style(el, "strokeWidth"));
    const ctm = screenOf(el);
    const ownScale = ctm ? Math.hypot(ctm.a, ctm.b) : scale;
    // The final straight segment: the last run of the route that is still
    // straight, in painted px. A curve belongs to the elbow, not to the head.
    const segs = tagOf(el) === "path" ? parseD(d) : (el.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n)).reduce((acc, v, i, all) => (i % 2 === 1 ? [...acc, { cmd: "L", from: { x: all[i - 1], y: v }, to: { x: all[i - 1], y: v } }] : acc), []);
    // The final straight segment: the last straight run of the route that still
    // moves, in painted px. A curve belongs to the elbow, not to the head.
    let finalWorld = 0;
    for (let i = segs.length - 1; i >= 0; i -= 1) {
      const seg = segs[i];
      if (seg.curved) break;
      const run = Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y);
      if (run <= 0.5) continue;
      finalWorld = run;
      break;
    }
    // H-5 (P1-6 e): the stroke stops at the base of the head, so the run that
    // reaches the tip is the final segment plus the pullback the renderer
    // publishes. A 34 px edge painted 4.333 px of line for a 9 px pullback was
    // reported as « 7.2 x the segment »; a conformant 31.5 px segment with a
    // 9 px pullback failed the same way.
    const pullbackWorld = attrNum(el, "data-edge-pullback") ?? 0;
    return {
      occurrence: el.getAttribute("data-scene-edge"),
      points: pts,
      pullback: round3(pullbackWorld * ownScale),
      // Two points of the route, in the edge's own space: where it starts and
      // where it ends, which is what a head reads its direction from.
      pointsLocal: (() => {
        const route = polylineOf(el);
        return route.length === 0 ? [] : [route[0], route[route.length - 1]];
      })(),
      vectorEffect: ve,
      strokeWorld: world,
      scale: ownScale,
      // The renderers publish the emphasis as the word `strong` (or the number
      // `1`) on an emphasised edge and nothing at all otherwise; S-1 reads a
      // boolean, so the value is read as the fact it is (P2-9).
      emphasis: (() => {
        const raw = el.getAttribute("data-edge-emphasis");
        if (raw === null) return undefined;
        return raw === "strong" || raw === "true" || raw === "1";
      })(),
      emphasisWord: el.getAttribute("data-edge-emphasis") ?? undefined,
      kind: el.getAttribute("data-edge-arrowhead") ?? undefined,
      headKind: el.getAttribute("data-edge-arrowhead") ?? undefined,
      relationType: el.getAttribute("data-relation-type") ?? undefined,
      dashStyle: (() => {
        const raw = String(el.getAttribute("stroke-dasharray") ?? "").trim();
        const css = String(el.style?.strokeDasharray ?? "").trim();
        const value = raw !== "" ? raw : css;
        if (value === "" || value === "none") return "solid";
        return /\./.test(value) || /^0+([\s,]+0+)+$/.test(value) ? "dotted" : "dashed";
      })(),
      tipWorld: (el.getAttribute("data-edge-tip") ?? "").split(",").map(Number).filter((n) => Number.isFinite(n)),
      // Painted px: a `non-scaling-stroke` edge keeps its authored width on
      // screen, a world edge is scaled by the figure.
      stroke: world === undefined ? undefined : (ve === "non-scaling-stroke" ? round3(world) : round3(world * ownScale)),
      // The run the head is allowed to take: the painted last segment and the
      // distance from the end of the line to the published tip.
      finalSegment: round3(finalWorld * ownScale + (attrNum(el, "data-edge-pullback") === undefined ? 0 : pullbackWorld * ownScale)),
      finalSegmentPainted: round3(finalWorld * ownScale),
    };
  }).filter((e) => e.occurrence !== null);
  const edgeTable = new Map(edges.map((e) => [e.occurrence, e]));
  const edgeGeom = new Map(edges.map((e) => [e.occurrence, e.points]));
  /** The route a label is graded against: the stroke its author drew. When the
   * figure draws an edge in two parts — a connector line and a separate head
   * path — the line stops at the base of the head, and the route that reaches
   * the box is the line continued to the painted tip of its own head. */
  const routeOf = (occurrence) => {
    const pts = edgeGeom.get(occurrence) ?? [];
    const own = edges.find((e) => e.occurrence === occurrence);
    if (pts.length === 0 || own === undefined || own.tipWorld.length < 2) return pts;
    // The published tip is the symbol the head paints: the centre of a filled
    // triangle, the two ends of a chevron. Concatenating it would fold the
    // route back and any distance to the route would be measured to that fold,
    // so it is only appended when it actually continues the line.
    const tip = toScreenIn(root, own.tipWorld[0], own.tipWorld[1]);
    const marked = edges.find((e) => e.occurrence === occurrence)?.headKind;
    const last = pts[pts.length - 1];
    const before = pts[pts.length - 2] ?? last;
    const along = { x: last.x - before.x, y: last.y - before.y };
    const continues = Math.hypot(tip.x - last.x, tip.y - last.y) <= 2
      || (along.x * (tip.x - last.x) + along.y * (tip.y - last.y)) > 0;
    return continues && marked !== undefined ? [...pts, tip] : pts;
  };
  /** The route of a sequence message, read from its own painted stroke. The
   * sequence matrix is built after the labels, so a message has no entry in
   * `edgeGeom` when its label is measured: its line part is the route, and the
   * head part is the symbol at its tip, not part of it. */
  const messageRoute = (group) => {
    const line = group.querySelector('[data-connector-part="line"]');
    return line === null ? [] : polylineOf(line).map((p) => toScreenIn(line, p.x, p.y));
  };
  const solidNodes = nodes.filter((n) => n.rect.w > 0 && n.displayed !== false && !n.isLegend);
  /** The boxes a head can point at: the symbols that carry content, never the
   * containers that enclose them (P1-6 b). */
  const CONTAINER_KINDS = new Set(["zone", "lane", "fragment", "container", "group", "legend"]);
  const headTargets = solidNodes.filter((n) => n.isContainer !== true && n.isLane !== true && !CONTAINER_KINDS.has(String(n.kind ?? "")));
  /** Leader lines a host paints beside a label (L-2): an element tagged as a
   * leader, or a polyline that no scene role claims and that carries a label.
   * The static renderer draws its leader as the polyline right before the label
   * group, and the live one marks it `.st-diagramSceneFigure-edge`: reading only
   * `data-scene-leader` found none, and L-2 passed 213 captures of 213. */
  const leaderElements = [...root.querySelectorAll("[data-scene-leader]")].map((el) => ({ el, occurrence: el.getAttribute("data-scene-leader") }));
  for (const el of [...root.querySelectorAll("polyline")]) {
    if (el.hasAttribute("data-scene-edge") || el.hasAttribute("data-scene-leader") || el.hasAttribute("data-flow-hit")) continue;
    const label = el.nextElementSibling;
    const isLeader = isStatic
      ? label !== null && label.hasAttribute("data-scene-label")
      : el.classList.contains("st-diagramSceneFigure-edge");
    if (!isLeader) continue;
    leaderElements.push({ el, occurrence: isStatic && label !== null ? label.getAttribute("data-scene-label") : null });
  }
  const leaders = leaderElements.map(({ el, occurrence }) => ({
    occurrence,
    role: "leader",
    points: polylineOf(el).map((p) => toScreenIn(el, p.x, p.y)),
    stroke: round3((attrNum(el, "stroke-width") ?? 0) * (screenOf(el) ? Math.hypot(screenOf(el).a, screenOf(el).b) : scale)),
  }));
  /** The painted head of one path: its ink box through its own matrix, split
   * into the length along the edge and the width across it. */
  const paintedHead = (headEl, edge) => {
    const inkBox = paintedBoxOf(headEl);
    if (inkBox === null || !(inkBox.w > 0) || !(inkBox.h > 0)) return null;
    // Direction of arrival: the edge's last two distinct points, read in the
    // drawing's own space so the head is split along its route.
    const pts = (edge?.pointsLocal ?? []).map((p) => toScreenIn(headEl, p.x, p.y));
    const last = pts[pts.length - 1];
    const before = [...pts].reverse().find((p) => last !== undefined && Math.hypot(p.x - last.x, p.y - last.y) > 0.5) ?? last;
    const angle = last !== undefined && before !== undefined ? Math.atan2(last.y - before.y, last.x - before.x) : 0;
    const along = Math.abs(inkBox.w * Math.cos(angle)) + Math.abs(inkBox.h * Math.sin(angle));
    const across = Math.abs(inkBox.w * Math.sin(angle)) + Math.abs(inkBox.h * Math.cos(angle));
    // The tip is the point the renderer published (`data-edge-tip`), projected
    // with the head's own matrix; the base is the opposite end of the ink box.
    const tipAttr = edge?.tipWorld ?? [];
    const tipPoint = tipAttr.length === 2 ? tipAttr : [inkBox.w > inkBox.h ? inkBox.x + inkBox.w : inkBox.x, inkBox.y + inkBox.h / 2];
    const tip = toScreenIn(headEl, tipPoint[0], tipPoint[1]);
    // Which way the head points, in screen space: the published tip against the
    // far end of its own ink box.
    const screenAngle = Math.atan2(tip.y - (inkBox.y + inkBox.h / 2), tip.x - (inkBox.x + inkBox.w / 2));
    const direction = Number.isFinite(screenAngle) ? screenAngle : angle;
    const baseMid = { x: tip.x - Math.cos(direction) * along, y: tip.y - Math.sin(direction) * along };
    // The target of the edge: the box whose border the tip reaches. A zone, a
    // lane or a fragment encloses the boxes of the figure, so it is never the
    // target of a link: on `a-02` the first box within 1.5 px of the tip was
    // `occurrence:e.lane2`, and H-6 graded the head against the lane frame
    // (P1-6 b). A lifeline is the target of a sequence message, which reaches
    // no box at all (P1-6 c).
    const target = headTargets.find((n) => rectDistance(tip, n.rect) <= 1.5) ?? headTargets.find((n) => rectDistance(tip, n.rect) <= 6)
      // `lifelines` is declared by the live collector that runs before this
      // walk; the static variant reaches this line without one, so the fallback
      // is read defensively instead of throwing a temporal-dead-zone error that
      // turned the whole sequence family into a capture error.
      ?? lifelines.map((l) => ({ occurrence: `lifeline:${l.for ?? ""}`, rect: l.rect, lifeline: true }))
        .find((l) => Math.hypot(tip.x - (l.rect.x + l.rect.w / 2), 0) <= Math.max(1.5, l.rect.w / 2 + 1.5));
    return {
      for: edge?.occurrence ?? headEl.getAttribute("data-head-for") ?? null,
      kind: headEl.getAttribute("data-arrowhead-kind") ?? edge?.headKind ?? "filled-triangle",
      length: round3(along),
      width: round3(across),
      widthPerpendicular: round3(across),
      rect: inkBox,
      tip,
      baseMid,
      tipGap: target === undefined ? undefined : round3(rectDistance(tip, target.rect)),
      target: target?.occurrence,
      // H-6 « the head does not enter the node »: a tip that touches the border
      // (gap 0) is inside it by up to half a pixel of anti-aliasing, so the head
      // only enters when the tip is more than 0.5 px past the border (P1-6 b).
      entersNode: target === undefined ? undefined : (tip.x > target.rect.x + 0.5 && tip.x < target.rect.x + target.rect.w - 0.5 && tip.y > target.rect.y + 0.5 && tip.y < target.rect.y + target.rect.h - 0.5),
      // H-6 « the line never shows past the tip »: the painted stroke ends at
      // the tip the renderer published, which is what `data-edge-pullback`
      // trims. The last point of the drawn route is the tip itself, so a route
      // that stops short of the head base is an overshoot, not one that reaches
      // the target border.
      overshoot: last === undefined || target === undefined ? undefined : Math.hypot(last.x - tip.x, last.y - tip.y) > 1.5 && rectDistance(tip, target.rect) > 1,
      stroke: edge?.stroke,
      source: "painted-path",
    };
  };
  /** The head of an edge that carries `marker-end`: the marker is placed with
   * its reference point on the edge end, and its box is `markerWidth` ×
   * `markerHeight` in viewport units (`markerUnits`). Used only for such an
   * edge. A legacy edge that already paints its head as a path is skipped: its
   * painted box is what H-0 grades, the marker it names adds nothing. */
  const markerHeads = (root, edgesByOccurrence) => {
    const heads = [];
    const markers = [...root.querySelectorAll("marker")];
    const paintedFor = new Set([...root.querySelectorAll('[data-connector-part="head"]')]
      .map((el) => el.getAttribute("data-head-for") ?? el.closest("[data-scene-edge]")?.getAttribute("data-scene-edge"))
      .filter((for_) => typeof for_ === "string"));
    for (const edgeEl of [...root.querySelectorAll("[data-scene-edge]")]) {
      const ref = edgeEl.getAttribute("marker-end") ?? "";
      const id = ref.match(/^url\(#(.+)\)$/)?.[1];
      if (id === undefined) continue;
      const edgeOccurrence = edgeEl.getAttribute("data-scene-edge");
      if (paintedFor.has(edgeOccurrence)) continue;
      const edge = edgesByOccurrence.get(edgeOccurrence);
      const marker = markers.find((m) => m.id === id);
      if (edge === undefined || marker === undefined) continue;
      const vb = (marker.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
      const boxW = attrNum(marker, "markerWidth") ?? (vb.length === 4 ? vb[2] : undefined);
      const boxH = attrNum(marker, "markerHeight") ?? (vb.length === 4 ? vb[3] : undefined);
      const units = marker.getAttribute("markerUnits") ?? "strokeWidth";
      const viewScale = units === "strokeWidth" ? (edge.strokeWorld ?? 1) : 1;
      const refX = attrNum(marker, "refX") ?? 0;
      const refY = attrNum(marker, "refY") ?? 0;
      const pts = edge.points ?? [];
      const ends = pts.length > 0 ? pts[pts.length - 1] : null;
      if (ends === null || boxW === undefined || boxH === undefined) continue;
      const ctm = screenOf(edgeEl);
      const ownScale = ctm ? Math.hypot(ctm.a, ctm.b) : scale;
      const origin = { x: ends.x - refX * viewScale * ownScale, y: ends.y - refY * viewScale * ownScale };
      const tip = { x: ends.x, y: ends.y };
      const baseMid = { x: origin.x, y: origin.y + (boxH / 2) * viewScale * ownScale };
      const target = headTargets.find((n) => rectDistance(tip, n.rect) <= 1.5) ?? headTargets.find((n) => rectDistance(tip, n.rect) <= 6);
      heads.push({
        for: edgeOccurrence,
        kind: marker.getAttribute("data-arrowhead-kind") ?? "filled-triangle",
        length: round3(boxW * viewScale * ownScale),
        width: round3(boxH * viewScale * ownScale),
        widthPerpendicular: round3(boxH * viewScale * ownScale),
        rect: { x: Math.min(origin.x, tip.x), y: Math.min(origin.y, tip.y), w: Math.abs(tip.x - origin.x) || boxW * viewScale * ownScale, h: Math.abs(tip.y - origin.y) || boxH * viewScale * ownScale },
        tip,
        baseMid,
        tipGap: target === undefined ? undefined : round3(rectDistance(tip, target.rect)),
        target: target?.occurrence,
        entersNode: target === undefined ? undefined : (tip.x > target.rect.x + 0.5 && tip.x < target.rect.x + target.rect.w - 0.5 && tip.y > target.rect.y + 0.5 && tip.y < target.rect.y + target.rect.h - 0.5),
        overshoot: false,
        stroke: edge.stroke,
        source: "marker",
      });
    }
    return heads;
  };
  /** Painted heads of the scene edges and of the sequence messages, read in one
   * pass over the elements the hosts tag as connector parts. */
  const collectHeads = () => {
    const headEls = [...root.querySelectorAll('[data-connector-part="head"], [data-sequence-head]')];
    const owned = headEls.map((el) => {
      // An owner is named on the head (`data-head-for`), or it is the one
      // element the head is painted inside (its edge or its message group).
      // The message matrix is filled after the edges, so its lookup is made
      // when the head is read, never against a table that is still empty.
      const owner = el.getAttribute("data-head-for") ?? el.closest("[data-scene-edge]")?.getAttribute("data-scene-edge")
        ?? el.closest("[data-sequence-message]")?.getAttribute("data-sequence-message") ?? null;
      const edge = edgeTable.get(owner) ?? sequenceEdges.get(owner);
      const head = paintedHead(el, edge);
      if (head !== null && owner !== null) head.for = owner;
      return head;
    }).filter((h) => h !== null);
    return [...owned, ...markerHeads(root, edgeTable)];
  };
  // Read once, before the labels: a label needs the base of the head of its own
  // edge (L-4) and the route it is graded against. `sequenceEdges` is still
  // empty here: the message matrix below fills it, and reads the heads again
  // once it has, so a message head is never left without its edge.
  let sequenceEdges = new Map();
  let heads = collectHeads();
  const notes = [];
  const markers = [...root.querySelectorAll("marker")].map((el) => {
    const vb = (el.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
    const inner = el.querySelector("path");
    const innerStroke = inner ? attrNum(inner, "stroke-width") ?? 0 : 0;
    // A `<marker>` paints nothing of its own: it is a definition, and only an
    // edge that references it on a `marker-end` puts it on the page.
    const used = [...root.querySelectorAll("[data-scene-edge][marker-end]")].some((e) => (e.getAttribute("marker-end") ?? "").includes(el.id));
    return {
      for: null, cardinality: el.getAttribute("data-arrowhead-kind") ?? "arrow", gap: undefined, used, painted: used,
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
    for (const item of [...el.querySelectorAll("li, [data-legend-mark], [data-legend-style], [data-legend-entry]")]) {
      // A legend entry names what it stands for with `data-legend-entry`
      // (`status:new`, `status:existing`, `layer:business`, `link:dashed`); a
      // text word is never a key.
      const declared = item.getAttribute("data-legend-entry") ?? item.getAttribute("data-legend-mark");
      if (typeof declared === "string" && declared !== "") {
        const hit = declared.match(/^(status|layer|link|relation):(.+)$/);
        if (hit === null) legendEntries.push({ kind: "mark", key: declared });
        else if (hit[1] === "status") legendEntries.push({ kind: `status-${hit[2]}`, key: hit[2], status: hit[2] });
        else if (hit[1] === "link") legendEntries.push({ kind: "link-style", key: hit[2] });
        else legendEntries.push({ kind: hit[1], key: hit[2] });
      }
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
      // G-4 reads `legends[].entries`: the entries each legend paints are
      // published on the legend that paints them, not only in the flat list.
      entries: legendEntries,
    };
  });

  // ---- relations ----------------------------------------------------------
  // AM-2 grades the line and the ends of each relation against the table of
  // M-00. The fact is read off the painted element (`data-relation-type`,
  // `data-edge-arrowhead`, the dash pattern), never asserted: an edge that
  // publishes no relation is not graded, and a value that cannot be read is
  // reported as unmeasured instead of matching.
  const RELATION_ENDS = {
    composition: "filled-diamond", aggregation: "hollow-diamond", assignment: "filled-arrow",
    realization: "hollow-triangle", serving: "open-arrow", access: "open-arrow",
    influence: "open-arrow", triggering: "filled-arrow", flow: "filled-arrow",
    specialization: "hollow-triangle", association: "none",
  };
  const RELATION_LINES = {
    composition: "solid", aggregation: "solid", assignment: "solid", realization: "dashed",
    serving: "solid", access: "dotted", influence: "dashed", triggering: "solid",
    flow: "dashed", specialization: "solid", association: "solid",
  };
  const relationRows = edges.filter((e) => e.relationType !== undefined).map((e) => {
    const wantEnd = RELATION_ENDS[e.relationType];
    const wantLine = RELATION_LINES[e.relationType];
    const paintedEnd = e.headKind;
    const paintedLine = e.dashStyle;
    return {
      occurrence: e.occurrence, type: e.relationType, painted: true,
      lineStyle: paintedLine ?? null, ends: paintedEnd ?? null,
      lineMatches: wantLine === undefined || paintedLine === undefined ? undefined : paintedLine === wantLine,
      endsMatch: wantEnd === undefined || paintedEnd === undefined ? undefined : paintedEnd === wantEnd,
    };
  });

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
  // The sequence matrix below is read after the labels, but a message label
  // finds its span on the lifelines, and a head falls back on them: the list is
  // declared before the label and head passes that read it.
  let sequenceFrame = null;
  // The label of a sequence message is one of the message's painted `<text>`
  // lines, not a `data-scene-label` box: both are collected into the same
  // vocabulary, in painted px.
  const labelOfEdge = (el, occurrence) => {
    const r = box(el);
    // The words of the label and their size: an SVG label carries its
    // `font-size` on the group and its lines in `<text>` children; an HTML pill
    // carries a span. A label is pill-shaped only in the process and r7 hosts,
    // which mark it with `data-process-pill` or a connector mode; a rounded
    // surface alone is not a pill.
    const span = el.querySelector("text, span");
    const svgText = tagOf(span) === "text";
    const textEl = svgText ? span : (el.querySelector("span") ?? el);
    const ownMatrix = textEl !== null && textEl !== undefined && textEl.getScreenCTM ? textEl.getScreenCTM() : null;
    const ownScale = ownMatrix !== null ? Math.hypot(ownMatrix.a, ownMatrix.b) : scale;
    const fontWorld = svgText
      ? (attrNum(textEl, "font-size") ?? attrNum(el, "font-size") ?? 0)
      : (px(style(textEl, "fontSize")) ?? px(style(el, "fontSize")) ?? 0);
    const fontPainted = svgText ? fontWorld * ownScale : (px(style(textEl, "fontSize")) ?? 0);
    const words = uniq([...el.querySelectorAll("text")].map((t) => String(t.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean));
    const isPill = el.hasAttribute("data-process-pill") || el.getAttribute("data-connector-mode") === "r7";
    const centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    // The route in screen space, projected with the edge's own matrix (M-2):
    // a CSS transform of the world layer is not the same space as a
    // `getBoundingClientRect()` centre.
    // L-1 grades the pill's own geometry against the polyline of its edge:
    // whether the centre sits on the path is read from the rendered pill, and
    // how far the box reaches is read from its edges.
    const ptsScreen = routeOf(occurrence);
    const distanceToEdge = polylineDistance(centre, ptsScreen);
    const pillEdgeDistance = rectDistanceToPolyline({ x: r.x, y: r.y, w: r.w, h: r.h }, ptsScreen);
    const head = heads.find((h) => h.for === occurrence);
    let clearance = Number.POSITIVE_INFINITY;
    for (const [other, pts] of edgeGeom) {
      if (other === occurrence) continue;
      for (const p of pts) clearance = Math.min(clearance, rectDistance(p, { x: r.x, y: r.y, w: r.w, h: r.h }));
    }
    // A message/transition label sits on the straight run between its two
    // boxes: its span ends where the route meets the source and target rects.
    // A sequence message runs from one lifeline to another, and neither end
    // touches a participant box, so the lifelines are the ends of its span.
    const spanOf = () => {
      if (ptsScreen.length < 2) return null;
      const first = ptsScreen[0];
      const last = ptsScreen[ptsScreen.length - 1];
      const onLifeline = (p) => lifelines.map((l) => l.rect).find((r) => p.x >= r.x - 1 && p.x <= r.x + r.w + 1 && p.y >= r.y - 1 && p.y <= r.y + r.h + 1);
      const startLine = onLifeline(first);
      const endLine = onLifeline(last);
      if (startLine !== undefined && endLine !== undefined) {
        return { start: { x: startLine.x + startLine.w / 2, y: first.y }, end: { x: endLine.x + endLine.w / 2, y: last.y } };
      }
      const source = solidNodes.find((n) => rectDistance(first, n.rect) <= 1);
      const target = solidNodes.find((n) => rectDistance(last, n.rect) <= 1);
      if (source === undefined || target === undefined) return null;
      const exit = { x: Math.min(Math.max(centre.x, source.rect.x), source.rect.x + source.rect.w), y: Math.min(Math.max(centre.y, source.rect.y), source.rect.y + source.rect.h) };
      const entry = { x: Math.min(Math.max(centre.x, target.rect.x), target.rect.x + target.rect.w), y: Math.min(Math.max(centre.y, target.rect.y), target.rect.y + target.rect.h) };
      return { start: exit, end: entry };
    };
    const endpoints = spanOf();
    const centred = endpoints === null ? null : Math.abs((endpoints.start.x + endpoints.end.x) / 2 - centre.x) <= 2 && Math.abs((endpoints.start.y + endpoints.end.y) / 2 - centre.y) <= 2;
    const above = endpoints === null ? undefined : Math.min(endpoints.start.y, endpoints.end.y) - (r.y + r.h);
    // The border of a label box is the stroke of its own `<rect>` (SVG) or the
    // computed border of its element (HTML), in painted px — never the first
    // offset of a shadow.
    const rectEl = el.querySelector("rect");
    const borderWidth = svgText || tagOf(el) === "g"
      ? (attrNum(rectEl, "stroke-width") ?? 0) * (rectEl && screenOf(rectEl) ? Math.hypot(screenOf(rectEl).a, screenOf(rectEl).b) : scale)
      : (px(style(el, "borderTopWidth")) ?? 0);
    const radiusRaw = svgText || tagOf(el) === "g" ? (attrNum(rectEl, "rx") ?? 0) * (rectEl && screenOf(rectEl) ? Math.hypot(screenOf(rectEl).a, screenOf(rectEl).b) : scale) : (px(style(el, "borderTopLeftRadius")) ?? 0);
    // L-4: the gap between the pill and the base of the head of its own edge,
    // measured from the pill's edge, not its centre.
    const headGap = head === undefined ? undefined : rectDistance(head.baseMid, { x: r.x, y: r.y, w: r.w, h: r.h });
    // The paint surface of the label: the rectangle a reader sees, which is a
    // `<rect>` in an SVG pill and the element's own background in HTML. The
    // text box around it is taller than the pill (leading, line boxes), so L-1
    // is read on the surface when there is one.
    const surface = (() => {
      if (svgText && rectEl !== null && rectEl !== undefined) {
        const s = box(rectEl);
        if (s.w > 0 && s.h > 0) return s;
      }
      const opacityOfBackground = style(el, "backgroundColor") !== "" && style(el, "backgroundColor") !== "rgba(0, 0, 0, 0)";
      if (!svgText && opacityOfBackground) {
        const s = box(el);
        const paddingY = (px(style(el, "paddingTop")) ?? 0) + (px(style(el, "paddingBottom")) ?? 0);
        const inner = box(textEl);
        if (inner.h > 0 && inner.h + paddingY <= s.h + 1) return { x: s.x, y: inner.y - paddingY / 2, w: s.w, h: inner.h + paddingY };
        return s;
      }
      return null;
    })();
    const surfaceEdgeDistance = surface === null ? null : rectDistanceToPolyline(surface, ptsScreen);
    // The pill is the surface it paints: an SVG label group paints nothing
    // itself, and its text box is six pixels taller than the pill (leading),
    // so the box centre lands 3.48 px away from a route the pill covers.
    const surfaceCentre = surface === null ? centre : { x: surface.x + surface.w / 2, y: surface.y + surface.h / 2 };
    const surfaceCentreToEdge = polylineDistance(surfaceCentre, ptsScreen);
    return {
      for: occurrence,
      rect: { x: r.x, y: r.y, w: r.w, h: r.h },
      text: words.length > 0 ? words.join(" ") : String(el.textContent ?? "").replace(/\s+/g, " ").trim(),
      words,
      style: isPill ? "pill" : "plain",
      fontSize: round3(fontPainted),
      fontSizeWorld: round3(fontWorld),
      height: round3(r.h),
      radius: round3(radiusOfBox(radiusRaw, r.h)),
      radiusRaw: round3(radiusRaw),
      borderWidth: round3(borderWidth),
      fill: svgText ? (rectEl?.getAttribute("fill") ?? "") : style(el, "backgroundColor"),
      above: above === undefined ? undefined : round3(above),
      centred,
      distanceToEdge: Number.isFinite(distanceToEdge) ? round3(distanceToEdge) : null,
      pillEdgeDistance: Number.isFinite(pillEdgeDistance) ? round3(pillEdgeDistance) : null,
      surfaceEdgeDistance: Number.isFinite(surfaceEdgeDistance) ? round3(surfaceEdgeDistance) : null,
      surfaceCentreToEdge: Number.isFinite(surfaceCentreToEdge) ? round3(surfaceCentreToEdge) : null,
      surfaceHeight: surface === null ? undefined : round3(surface.h),
      headBaseGap: headGap === undefined ? undefined : round3(headGap),
      // How the label relates to its route: on it, or above/below it. A pill
      // painted over its line is ON it; the same pill a row higher needs a
      // leader or L-1 has been broken.
      // How the label relates to its route: on it, or beside it. The host
      // names the placement it chose (`data-on-path`), so a box drawn around
      // the route is never mistaken for a pill sitting on it.
      anchorSide: el.hasAttribute("data-on-path") ? "on" : (el.hasAttribute("data-scene-label") ? "off" : undefined),
      clearance: Number.isFinite(clearance) ? round3(clearance) : undefined,
    };
  };
  const labels = [
    ...[...root.querySelectorAll("[data-scene-label]")]
      .filter((el) => el.closest("[data-sequence-message]") === null)
      .map((el) => labelOfEdge(el, el.getAttribute("data-scene-label"))),
    // Sequence messages: the label is the painted text of the message group,
    // `data-label-gap` px above the stroke (L-8).
    ...[...root.querySelectorAll("[data-sequence-message]")].flatMap((el) => {
      const occurrence = el.getAttribute("data-sequence-message");
      const texts = [...el.querySelectorAll("[data-sequence-label]")];
      if (texts.length === 0) return [];
      const boxes = texts.map((t) => box(t));
      const r = { x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)), w: 0, h: 0 };
      r.w = Math.max(...boxes.map((b) => b.x + b.w)) - r.x;
      r.h = Math.max(...boxes.map((b) => b.y + b.h)) - r.y;
      const centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      const ptsScreen = messageRoute(el);
      const first = texts[0];
      const fontPx = (attrNum(first, "font-size") ?? 0) * (screenOf(first) ? Math.hypot(screenOf(first).a, screenOf(first).b) : scale);
      const below = ptsScreen.length === 0 ? undefined : Math.min(...ptsScreen.map((p) => p.y)) - (r.y + r.h);
      const span = ptsScreen.length === 0 ? null : { start: ptsScreen[0], end: ptsScreen[ptsScreen.length - 1] };
      return [{
        for: occurrence,
        rect: { x: r.x, y: r.y, w: r.w, h: r.h },
        text: texts.map((t) => String(t.textContent ?? "").trim()).join(" "),
        style: "plain",
        fontSize: round3(fontPx),
        fontSizeWorld: round3(fontPx),
        height: round3(r.h),
        radius: 0,
        borderWidth: 0,
        fill: "",
        above: below === undefined ? undefined : round3(below),
        centred: span === null ? null : Math.abs((span.start.x + span.end.x) / 2 - centre.x) <= 2,
        distanceToEdge: ptsScreen.length === 0 ? null : round3(polylineDistance(centre, ptsScreen)),
        // A message label is plain text on its own baseline: the painted text
        // box is the whole of it, so the surface is the box.
        pillEdgeDistance: ptsScreen.length === 0 ? null : round3(rectDistanceToPolyline(r, ptsScreen)),
        surfaceEdgeDistance: ptsScreen.length === 0 ? null : round3(rectDistanceToPolyline(r, ptsScreen)),
        surfaceCentreToEdge: ptsScreen.length === 0 ? null : round3(polylineDistance(centre, ptsScreen)),
        surfaceHeight: round3(r.h),
        headBaseGap: undefined,
        clearance: undefined,
      }];
    }),
  ];
  for (const edge of edges) {
    const label = labels.find((l) => l.for === edge.occurrence);
    edge.hasLabel = label !== undefined;
    edge.message = root.querySelector(`[data-sequence-message="${edge.occurrence}"]`) !== null;
    if (label !== undefined) edge.clearance = label.clearance;
    // A message never crosses a participant box of its own figure.
    if (edge.message) {
      const participants = nodes.filter((n) => n.kind === "participant" || n.kind === "card" && n.rect.h > n.rect.w * 2);
      edge.crossesParticipant = edge.points.some((p) => participants.some((n) => p.x > n.rect.x + 1 && p.x < n.rect.x + n.rect.w - 1 && p.y > n.rect.y + 1 && p.y < n.rect.y + n.rect.h - 1));
    }
  }

  // ---- sequence matrix (A-03) ---------------------------------------------
  // `sequence@1` paints its own time-space matrix inside one SVG. The host
  // tags participants, lifelines, messages and fragments with `data-sequence-*`
  // hooks, so the same criteria vocabulary grades them: a participant is a
  // node, a message is an edge with a head and a label.
  const sequenceInline = root.querySelector("[data-sequence-scene], .st-diagramSequence, .st-diagramSequence svg");
  if (sequenceInline !== null) {
    const svg = sequenceInline;
    // One box per participant: the header rect carries both hooks, so reading
    // them in one selector would count every participant twice.
    for (const el of [...svg.querySelectorAll("[data-sequence-header]")]) {
      const r = box(el);
      const name = (el.getAttribute("data-sequence-participant") ?? el.getAttribute("data-sequence-header") ?? "").trim();
      if (nodes.some((n) => n.occurrence === `participant:${name}`)) continue;
      nodes.push({ occurrence: `participant:${name}`, kind: "participant", rect: { x: r.x, y: r.y, w: r.w, h: r.h }, displayed: r.w > 0 && r.h > 0, text: [name], textLines: [name] });
    }
    for (const el of [...svg.querySelectorAll("[data-sequence-message]")]) {
      const occurrence = el.getAttribute("data-sequence-message");
      const path = el.querySelector('[data-connector-part="line"]') ?? el.querySelector("path");
      const points = path === null ? [] : polylineOf(path).map((p) => toScreenIn(path, p.x, p.y));
      const ve = path?.getAttribute("vector-effect") ?? "none";
      const world = attrNum(path ?? el, "stroke-width") ?? 0;
      const ctm = path !== null ? screenOf(path) : screenOf(el);
      const ownScale = ctm ? Math.hypot(ctm.a, ctm.b) : scale;
      const message = {
        occurrence, points, role: "message", vectorEffect: ve, strokeWorld: world,
        stroke: ve === "non-scaling-stroke" ? round3(world) : round3(world * ownScale),
        finalSegment: round3((() => {
          const segs = path === null ? [] : parseD(path.getAttribute("d") ?? "").filter((seg) => !seg.curved && Math.hypot(seg.dx, seg.dy) > 0.5);
          return (segs.length === 0 ? 0 : Math.hypot(segs[segs.length - 1].dx, segs[segs.length - 1].dy)) * ownScale;
        })()),
        message: true,
        crossesParticipant: false,
        hasLabel: false,
        kind: el.getAttribute("data-sequence-kind") ?? undefined,
        // The message family itself (sync, async, return, self): H-7 grades the
        // end symbol against the one the family entry of A-03 names (P1-6 c).
        messageKind: el.getAttribute("data-sequence-kind") ?? undefined,
      };
      // The message is one edge, registered under its own occurrence: the head
      // of that message and the label of that message are graded against it.
      sequenceEdges.set(occurrence, message);
      if (!edgeTable.has(occurrence)) {
        edges.push(message);
        edgeTable.set(occurrence, message);
      } else {
        sequenceEdges.set(occurrence, edgeTable.get(occurrence));
      }
    }
    // A lifeline is the dashed vertical of a participant: a painted mark the
    // matrix is built on, never a box of its own (it would be read as a node).
    for (const el of [...svg.querySelectorAll("[data-sequence-lifeline]")]) {
      const r = box(el);
      if (!(r.h > 0)) continue;
      lifelines.push({
        for: el.getAttribute("data-sequence-lifeline"),
        rect: { x: r.x, y: r.y, w: Math.max(r.w, 0.5), h: r.h },
        stroke: round3((attrNum(el, "stroke-width") ?? 0) * (screenOf(el) ? Math.hypot(screenOf(el).a, screenOf(el).b) : scale)),
      });
    }
    for (const el of [...svg.querySelectorAll("[data-sequence-fragment]")]) {
      const r = box(el);
      nodes.push({ occurrence: `fragment:${el.getAttribute("data-sequence-fragment")}`, kind: "fragment", rect: { x: r.x, y: r.y, w: r.w, h: r.h }, displayed: true, text: [el.getAttribute("data-sequence-fragment-kind") ?? ""] });
    }
    // The matrix is filled: the heads of its messages are read now, against the
    // edges they belong to, so no message head is left without its route.
    heads = collectHeads();
    // The sequence SVG is its own drawing: its viewBox is the frame that must
    // include every stroke (P-2).
    const seqBox = svg.getAttribute("viewBox") ?? svg.querySelector("svg")?.getAttribute("viewBox") ?? null;
    if (seqBox !== null) {
      const parts = seqBox.split(/\s+/).map(Number);
      const svgEl = svg.matches?.("svg") ? svg : svg.querySelector("svg");
      const m = svgEl !== null && svgEl !== undefined ? screenOf(svgEl) : null;
      if (parts.length === 4 && m !== null) {
        const a = toScreenIn(svgEl, parts[0], parts[1]);
        const b = toScreenIn(svgEl, parts[0] + parts[2], parts[1] + parts[3]);
        sequenceFrame = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      }
    }
  }

  // ---- texts --------------------------------------------------------------
  const texts = [];
  for (const nodeEl of [...root.querySelectorAll("[data-scene-occurrence]")]) {
    const owner = nodeEl.getAttribute("data-scene-occurrence");
    const ownerRect = nodeEl.getBoundingClientRect();
    for (const t of [...nodeEl.querySelectorAll("text")]) {
      // The name of a participant is a label of the sequence matrix, not text
      // lost in a box: it is collected as one too.
      if (t.hasAttribute("data-sequence-participant-label")) {
        const own = screenOf(t);
        const ownS = own ? Math.hypot(own.a, own.b) : scale;
        const size = round3((attrNum(t, "font-size") ?? 0) * ownS);
        texts.push({ value: String(t.textContent ?? "").trim(), owner, role: "shape-text", size, paintedSize: size, chrome: false, clipped: false, wordSplit: false });
        continue;
      }
      const value = String(t.textContent ?? "").trim();
      if (value === "") continue;
      const ownMatrix = screenOf(t);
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
        // An SVG text does not wrap: the host splits a row into one `<text>` per
        // line, so a word is only split when the renderer itself broke it and
        // left a fragment shorter than the rest of its own row (P2-9).
        wordSplit: value.split(/\s+/).length === 1 && /^[a-zà-ÿ]{1,3}$/i.test(value) && ink !== null && ink.width > 0 && ink.width < 12,
      });
    }
    // P2-11: the HTML text blocks of a card or a zone are text too — a live r7
    // card paints its header as HTML, and P-7, X-T2 and D-6 read it.
    const LINE_SELECTOR = ".st-diagramCard-kicker, .st-diagramCard-title, .st-diagramCard-line, .st-diagramCard-detail, .st-diagramCard-footerLine, .st-diagramZone-subtitle, .st-diagramZone-description";
    for (const t of [...nodeEl.querySelectorAll(`${LINE_SELECTOR}, p, h1, h2, h3, h4, span`)]) {
      if (t.querySelector(`${LINE_SELECTOR}, p, h1, h2, h3, h4`) !== null) continue;
      if (t.closest("svg") !== null) continue;
      const value = String(t.textContent ?? "").trim();
      if (value === "") continue;
      const tr = t.getBoundingClientRect();
      const lines = tr.height > 0 ? Math.max(1, Math.round(tr.height / Math.max(1, parseFloat(style(t, "lineHeight")) || tr.height))) : 1;
      texts.push({
        value, owner, role: "card-text",
        size: round3(px(style(t, "fontSize")) ?? 0),
        paintedSize: round3(px(style(t, "fontSize")) ?? 0),
        chrome: false,
        // A word is split when the text wraps inside one word, which the browser
        // reports as more lines than the words need.
        clipped: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1,
        wordSplit: lines > 1 && value.split(/\s+/).length === 1,
      });
    }
  }
  // The texts a sequence figure paints outside its occurrence groups: message
  // labels, participant names and fragment tags. They belong to no node, so the
  // node walk above never reaches them, and P-7 and SEQ-4 read them here.
  for (const t of [...root.querySelectorAll("[data-sequence-label], [data-sequence-participant-label], [data-sequence-fragment-tag]")]) {
    if (t.closest("[data-scene-occurrence]") !== null) continue;
    const value = String(t.textContent ?? "").trim();
    if (value === "") continue;
    const ctm = screenOf(t);
    const size = round3((attrNum(t, "font-size") ?? 0) * (ctm ? Math.hypot(ctm.a, ctm.b) : scale));
    texts.push({ value, owner: null, role: "sequence-text", size, paintedSize: size, chrome: false, clipped: false, wordSplit: false });
  }
  for (const t of [...root.querySelectorAll(".st-diagramSceneFigure-readout, figcaption, .st-diagramSceneFigure-legendLabel, .st-diagramSceneFigure-label")]) {
    const value = String(t.textContent ?? "").trim();
    if (value === "") continue;
    texts.push({ value, owner: null, role: "chrome", size: round3(px(style(t, "fontSize")) ?? 0), paintedSize: round3(px(style(t, "fontSize")) ?? 0), chrome: true, clipped: false, wordSplit: false });
  }

  const svgText = rootsvg?.getAttribute("viewBox") ?? null;
  const viewBox = svgText === null ? null : svgText.split(/\s+/).map(Number);
  // The two zoom controls are addressed by their position inside the figure
  // control strip, whatever their label is (« Zoom in » or « Zoom avant »):
  // the dossier page is French and the figure is the same component.
  const zoomStrip = isStatic ? null : root.querySelector(".st-diagramSceneFigure-controls");
  const zoomButtons = isStatic ? {} : (() => {
    const buttons = [...(zoomStrip?.querySelectorAll("button") ?? root.querySelectorAll("button"))];
    const label = (b) => (b.getAttribute("aria-label") ?? "").toLowerCase();
    // Each control is matched by its own accessible name, never by its place in
    // the strip: the dossier paints « Zoom arrière » first and « Zoom avant »
    // second, the English figure paints them the other way round (P1-4). A
    // button the labels do not name is recorded as unreachable, so a skipped
    // step stays a missing capture and is never read as a zoom that happened.
    const named = (pattern) => {
      const button = buttons.find((b) => pattern.test(label(b)));
      if (button === undefined) return null;
      return !button.disabled;
    };
    return {
      "zoom-in": named(/zoom (in|avant)|agrandir/i),
      "zoom-out": named(/zoom (out|arri[eè]re)|r[eé]duire/i),
      fit: named(/fit|ajust/i),
    };
  })();
  const zoomNow = isStatic ? 1 : Number(root.getAttribute("data-zoom") ?? "0");
  const columnEl = isStatic ? null : root.parentElement;
  const contentBox = unionOf(contentNodes);
  const perRow = rows.length === 0 ? 0 : Math.max(...rows.map((r) => r.items.length));
  const perColumn = columns.length === 0 ? 0 : Math.max(...columns.map((c) => c.items.length));
  const gap = rows.length > 1 ? Math.abs(rows[1].y - Math.max(...rows[0].items.map((i) => i.rect.y + i.rect.h))) : undefined;
  // The view box includes every stroke when each painted ink box sits inside
  // it, not when its origin happens to be non-positive.
  const strokeBounds = (() => {
    const shapes = [...root.querySelectorAll("rect, path, circle, ellipse, polyline, polygon, text")].filter((el) => el.closest("[data-scene-occurrence], [data-scene-edge], [data-scene-label]") !== null);
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const shape of shapes.slice(0, 4000)) {
      const r = box(shape);
      if (r.w === 0 && r.h === 0) continue;
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.w);
      maxY = Math.max(maxY, r.y + r.h);
    }
    return Number.isFinite(minX) ? { x: minX, y: minY, right: maxX, bottom: maxY } : null;
  })();
  const viewBoxScreen = viewBox !== null && viewBox.length === 4 && rootsvg !== null && screenOf(rootsvg) !== null
    ? (() => {
      const a = toScreenIn(rootsvg, viewBox[0], viewBox[1]);
      const b = toScreenIn(rootsvg, viewBox[0] + viewBox[2], viewBox[1] + viewBox[3]);
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
    })()
    : null;
  const viewBoxIncludesStrokes = strokeBounds === null || viewBoxScreen === null
    ? undefined
    : strokeBounds.x >= viewBoxScreen.x - 1 && strokeBounds.y >= viewBoxScreen.y - 1 && strokeBounds.right <= viewBoxScreen.right + 1 && strokeBounds.bottom <= viewBoxScreen.bottom + 1;
  const viewportRect = viewportEl !== null ? box(viewportEl) : null;
  // A figure pans inside its frame when its painted content is wider than the
  // viewport it is shown in and the host says so (or scrolls horizontally).
  const pansInsideFrame = viewportEl === null
    ? undefined
    : viewportEl.getAttribute("data-pans") === "true"
      || (contentBox !== null && viewportRect !== null && contentBox.w > viewportRect.w + 1 && (viewportEl.scrollWidth > viewportEl.clientWidth + 1 || style(viewportEl, "overflowX") === "auto"));
  // M-2 attests the method: the page reports how it measured, whether the
  // network refused it and whether it honours reduced motion. A page that never
  // asked for a network resource proves nothing about blocking, so the count
  // of requests the browser let past the offline layer is published beside the
  // count of refusals.
  const blockedRequests = typeof window.__diagramReferenceBlocked === "number" ? window.__diagramReferenceBlocked : undefined;
  const requestedRequests = typeof window.__diagramReferenceRequested === "number" ? window.__diagramReferenceRequested : undefined;
  // P1-5: the page is put offline by the runner (goOffline) and reads its own
  // navigator.onLine back, so it can attest it: `false` is the fact M-1 grades,
  // whether or not the figure asked for anything.
  const navigatorOnline = typeof navigator.onLine === "boolean" ? navigator.onLine : undefined;
  const matchMediaReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // A reduced-motion capture must also read one: the figure paints its final
  // state, and a transition still running would be measured mid-flight.
  const transitionRunning = [...(root.querySelectorAll ? root.querySelectorAll("*") : [])].slice(0, 400)
    .reduce((count, el) => count + el.getAnimations({ subtree: false }).filter((a) => a.playState === "running" && a.constructor.name === "CSSTransition").length, 0);

  return {
    pageShows: isStatic ? "static-svg" : "focus-dossier",
    figure: figureRect,
    svgViewBox: rootsvg?.getAttribute("viewBox") ?? null,
    frame: viewportEl !== null ? box(viewportEl) : figureRect,
    sequenceFrame,
    lifelines,
    column: columnEl !== null ? box(columnEl) : undefined,
    zoom: Number.isFinite(zoomNow) ? zoomNow : undefined,
    zoomButtons,
    ctmScale: round3(scale),
    devicePixelRatio: window.devicePixelRatio,
    // The device scale factor M-1 fixes is the one the page was told to use,
    // not the ratio it reports back: a reader's monitor does not change the
    // capture, the harness does.
    deviceScaleFactor: Number(document.querySelector("[data-diagram-reference-scale]")?.getAttribute("data-diagram-reference-scale") ?? "NaN"),
    reducedMotionMatched: matchMediaReduced && transitionRunning === 0,
    transitionRunning,
    blockedRequests,
    requestedRequests,
    navigatorOnline,
    nodes, edges: [...edges.filter((e) => e.occurrence !== undefined), ...leaders], heads, markers, labels, legends, legendEntries, texts,
    statuses, layers, relations: relationRows,
    // X-T1 and ERD-7 read the paint samples of every card and zone: the rows
    // were filled and then dropped from the returned object, so both criteria
    // were `na` in every capture and « tokens without fallback » was never
    // measured (P2-8).
    paintRows,
    linkStyles: uniq(edges.map((e) => (e.vectorEffect === "non-scaling-stroke" ? "fixed" : "world"))),
    notes,
    outsideFigure,
    // No renderer publishes a layout diagnostic: this attribute is read for the
    // day one does, and its absence is what W-2 reports as `na` instead of
    // grading half of its rule on an empty list (P2-9).
    layoutDiagnostics: [...root.querySelectorAll("[data-layout-diagnostic]")].map((el) => el.getAttribute("data-layout-diagnostic")).filter((code) => typeof code === "string" && code !== ""),
    layoutDiagnosticPublished: root.querySelector("[data-layout-diagnostic]") !== null,
    truncations,
    cardGroups: cardGroups.map((g) => ({ ...g, nested: nestedZones.filter((n) => n.inner === g.group || n.outer === g.group).length > 0 })),
    strayCards: strayCards.map((c) => c.occurrence),
    lanes,
    nestedZones,
    cards: { count: cardsList.length, perRow, perColumn, scales: uniq(cardsList.map((c) => round3(c.paintedScale ?? 1))) },
    contentBox,
    cardGap: gap,
    // The inner width a card is bounded by (P-4) is the width the figure
    // itself fills, never the window width.
    figureInnerWidth: finite(figureRect.w) && figureRect.w > 0 ? figureRect.w : (viewportEl !== null ? box(viewportEl).w : undefined),
    anatomy: root.getAttribute("data-anatomy") ?? undefined,
    // The sequence matrix is measured only when its own tagged parts are
    // published; the criteria report "not measured" until then (P1-11).
    sequenceHooks: root.querySelector("[data-sequence-participant], [data-sequence-header]") !== null
      && root.querySelector('[data-connector-part="head"]') !== null,
    viewBoxIncludesStrokes,
    viewBoxScreen,
    strokeBounds,
    pansInsideFrame,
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

/** One ratchet key per fixture, variant and criterion. The baseline stores the
 * verdict of every (fixture, variant, criterion) triple, so a failure that
 * appears in one capture while another capture of the same criterion keeps
 * failing is still a new entry, and `pass → na` is a change of state. */
const keyOf = (fixtureId, variant, criterion) => `${fixtureId} :: ${variant} :: ${criterion}`;

/** Per-criterion roll-up of one fixture, kept for the report. `worst` is the
 * worst verdict over the captures of the fixture; the gate never uses it to
 * hide a variant (the baseline is keyed by variant). */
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

/** Every captured verdict of the run, keyed by fixture, variant and criterion.
 * A skipped capture contributes nothing; a missing capture is reported by
 * M-3, not by the ratchet. */
function verdictRows(results) {
  const rows = new Map();
  for (const result of results) {
    for (const capture of result.captures ?? []) {
      for (const [criterion, value] of Object.entries(capture.verdicts ?? {})) {
        rows.set(keyOf(result.fixture, capture.variant, criterion), { fixture: result.fixture, variant: capture.variant, criterion, verdict: value?.verdict ?? "na", evidence: value?.evidence });
      }
    }
  }
  return rows;
}

/** The families whose plate exists but whose Focus dossier path does not yet
 * render: the BPMN and chart corpus (§4.B, §4.C). Their refusal is the proof
 * that the harness measures the family as it is today, and the report repeats
 * the exact message the build returns for them.
 *
 * The C-* fixtures are PLACEHOLDERS (P2-7): a chart is not a treegraph, and the
 * six chart families share the one `treegraph@1` scene, so what their plate
 * records is the refusal of the tree form, not of the chart form. Their record
 * says so (`placeholder`), and the report repeats it. */
const REFUSED_FAMILIES = new Set(["A-07", "B-01", "B-02", "B-03", "B-04", "B-05", "B-06", "B-07", "C-01", "C-02", "C-03", "C-04", "C-05", "C-06", "M-08", "M-09", "M-10", "M-11", "M-12"]);
const PLACEHOLDER_FIXTURES = new Set(["b-01-standard", "b-02-anonyme", "b-03-onglets", "b-04-archimate", "b-05-regard", "b-06-carte", "c-01-tree", "c-02-timeline", "c-03-trace", "c-04-waterfall", "c-05-sankey", "c-06-gantt"]);

/** A figure whose dossier carries no `diagram` section at all: the family has
 * no scene to build yet, so the plate can only record that (§4.4 « CIBLE
 * MANQUANTE » on the right half). */
const carriedSections = (dossier) => Array.isArray(dossier?.sections) ? dossier.sections : [];
const isTargetless = (fixture) => carriedSections(fixture.dossier).length === 0;

/** The six families of the corpus whose dossier carries no scene at all. Their
 * record says « no-scene » — nothing was refused and no plate is printed — and
 * the gate accepts that status for these six ids only (P2-4). */
const NO_SCENE_FIXTURES = new Set(["m-08", "m-09", "m-10", "m-11", "m-12", "b-07"]);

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
  // `--baseline-out <file>` writes the baseline to that file instead of the
  // committed one: the CI job banks the candidate beside the evidence and the
  // committed baseline stays untouched, so the gate below still reads it (P1-2).
  const BASELINE_OUT = opt("--baseline-out", null);
  const baselineWritePath = BASELINE_OUT === null ? expectedPath : path.resolve(BASELINE_OUT);
  const expectedBaseline = existsSync(expectedPath) ? JSON.parse(readFileSync(expectedPath, "utf8")) : { entries: [], passing: [] };
  // `entries` are the expected failures, `passing` the expected passes: both
  // are keyed by fixture, variant and criterion, so a criterion that loses its
  // selector turns `pass` into `na` and is caught instead of disappearing.
  const expectedEntries = expectedBaseline.entries ?? [];
  const expectedPassing = expectedBaseline.passing ?? [];

  /** Gate comparison shared by the capturing `--gate` run and the `--cached`
   * re-evaluation of a just-produced `--report` run. A verdict that differs
   * from the baseline is a change: a failure that is not listed is unexpected,
   * a listed failure that no longer fails is stale (ratchet), a listed pass
   * that is no longer a pass is a regression, and a fixture that could not be
   * captured at all fails the gate. */
  function evaluateGate(results) {
    const expectedFailures = new Map(expectedEntries.map((e) => [keyOf(e.fixture, e.variant, e.criterion), e]));
    const expectedPasses = new Map(expectedPassing.map((e) => [keyOf(e.fixture, e.variant, e.criterion), e]));
    const rows = verdictRows(results);
    const summary = {
      pass: 0, fail: 0, na: 0, keys: rows.size,
      unexpected: [], ratchetStale: [], vanished: [], captureErrors: [], expectedHits: [],
    };
    for (const [key, row] of rows) {
      if (row.verdict === "pass") { summary.pass += 1; continue; }
      if (row.verdict === "na") {
        summary.na += 1;
        // A criterion that goes from pass to na lost its evidence: a selector
        // moved, a hook disappeared. It is reported like any other change.
        if (expectedPasses.has(key)) summary.vanished.push(`${key} (pass → na)`);
        continue;
      }
      summary.fail += 1;
      if (expectedFailures.has(key)) summary.expectedHits.push(key);
      else summary.unexpected.push(key);
    }
    for (const [key, entry] of expectedFailures) {
      const row = rows.get(key);
      if (row?.verdict === "fail") continue;
      if (row === undefined) summary.vanished.push(`${key} (capture missing)`);
      else summary.ratchetStale.push(`${key} (now ${row.verdict})`);
    }
    for (const [key, entry] of expectedPasses) {
      const row = rows.get(key);
      if (row?.verdict === "pass") continue;
      if (row === undefined) summary.vanished.push(`${key} (capture missing)`);
      else summary.vanished.push(`${key} (pass → ${row.verdict})`);
    }
    // A fixture the harness could not capture at all is a failure of the
    // harness, never an absence to be skipped: a whole family can turn to
    // `capture-error` and keep a green gate otherwise.
    for (const result of results) {
      // A fixture whose dossier carries no scene has nothing to grade: the
      // gate accepts that status for the six ids that really have none, and for
      // no other fixture.
      if (result.status === "no-scene" && NO_SCENE_FIXTURES.has(result.fixture)) continue;
      if (result.status !== "capture-error" && result.status !== "error" && result.status !== "build-refused" && result.status !== "no-scene") continue;
      summary.captureErrors.push(`${result.fixture}: ${result.status}${result.error === undefined ? "" : ` — ${String(result.error).slice(0, 200)}`}`);
    }
    if (mode === "gate") {
      for (const key of summary.unexpected) console.error(`GATE unexpected failure: ${key}`);
      for (const key of summary.ratchetStale) console.error(`GATE ratchet entry no longer fails: ${key}`);
      for (const key of summary.vanished) console.error(`GATE verdict changed away from the baseline: ${key}`);
      for (const key of summary.captureErrors) console.error(`GATE capture error: ${key}`);
      const failed = summary.unexpected.length + summary.ratchetStale.length + summary.vanished.length + summary.captureErrors.length > 0;
      if (failed) {
        console.error("diagram-reference gate: FAILED");
        summary.gate = "FAILED";
        return summary;
      }
      console.log("diagram-reference gate: PASSED");
      summary.gate = "PASSED";
    }
    console.log(`criteria verdicts: ${summary.pass} pass, ${summary.fail} fail (${summary.expectedHits.length} expected, ${summary.unexpected.length} unexpected), ${summary.na} not applicable, ${summary.ratchetStale.length} stale ratchet entries, ${summary.vanished.length} lost passes, ${summary.captureErrors.length} capture errors, ${expectedPasses.size} expected passes`);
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
    // The exit code is the gate: the command CI runs must fail the job when the
    // ratchet fails, exactly as a capturing `--gate` run does (P1-1).
    process.exit(prior.summary.gate === "PASSED" ? 0 : 1);
  }

  await ensureBuild();
  if (BUILD_ONLY) {
    console.log(`build: the ${BUILD_CHAIN.length} workspaces the harness reads are up to date.`);
    process.exit(0);
  }

  const { assembleStandaloneDossier } = await import(path.join(ELEMENTS, "dist", "focus-kit.js"));
  const { buildDossierViews } = await import(path.join(ELEMENTS, "dist", "ports", "dossier-views.js"));
  const { renderDossierDiagramSvg } = await import(path.join(ELEMENTS, "dist", "ports", "diagram-svg.js"));
  const { baseDigest, canonicalJson } = await import("@sentropic/focus/editing");
  const puppeteer = await import("puppeteer-core");
  const kitManifest = JSON.parse(readFileSync(path.join(ELEMENTS, "dist", "focus-kit-manifest.json"), "utf8"));

  /** One measurement object: what the collector read in the page, plus the
   * attestations the runner can only pair with it (page URL, screenshot
   * paths, the fixture's stroke class). Network blocking, device pixel ratio
   * and reduced motion come from the page itself — an unread value stays
   * `undefined`, so M-1 and M-2 report it as unmeasured instead of satisfied. */
  function liveMeasurements(measured, meta) {
    const { offline: _offline, reducedMotion: _reducedMotion, deviceScaleFactor: _dsf, ...rest } = measured ?? {};
    const blocked = rest.blockedRequests;
    const requested = rest.requestedRequests;
    return {
      ...rest,
      ...meta,
      deviceScaleFactor: measured?.deviceScaleFactor,
      // Offline is the page's own state: the runner puts the page offline
      // (goOffline) and the page reads navigator.onLine back, so a
      // standalone dossier that requests nothing still attests it. A request that
      // the offline layer did not refuse, and that the interception had to abort
      // instead, means the browser was online: that is a `false`, never a `true`
      // (P1-5).
      offline: measured?.navigatorOnline === false
        && (typeof blocked !== "number" || typeof requested !== "number" || requested === 0 || blocked === requested)
        ? true
        : measured?.navigatorOnline === true ? false : undefined,
      reducedMotion: measured?.reducedMotionMatched === true ? true : (measured?.reducedMotionMatched === false ? false : undefined),
      transitionRunning: measured?.transitionRunning,
    };
  }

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
  let browser;
  // The profile and the browser go away on every way out, a signal included:
  // `exit` alone left two directories and three browsers behind (P2-1).
  disposeOnSignals(chromiumHome, () => browser);
  try {
    browser = await puppeteer.launch(launchOptions(chromiumHome.link));
  } catch (error) {
    console.error(`needs browser: ${error && error.message ? error.message : error}`);
    process.exit(1);
  }
  const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** A page that never reaches the network. The count of aborted requests is
   * published on the page itself (`window.__diagramReferenceBlocked`), so the
   * collector attests what happened instead of the runner asserting it. */
  async function newObservedPage(scaleFactor = 1) {
    const page = await browser.newPage();
    await page.setCacheEnabled(false);
    // The counter is armed before the page exists and every attempt — blocked
    // or not — is counted in it, so `0` means "nothing tried to leave" and not
    // "nothing was blocked".
    await page.evaluateOnNewDocument(() => {
      window.__diagramReferenceBlocked = 0;
      window.__diagramReferenceRequested = 0;
    });
    // The device scale factor M-1 asks for is published by the harness itself,
    // in the page, so the collector reads it instead of restating a constant.
    await page.evaluateOnNewDocument((dsf) => {
      document.addEventListener("DOMContentLoaded", () => {
        const marker = document.createElement("meta");
        marker.setAttribute("data-diagram-reference-scale", String(dsf));
        document.head.append(marker);
      });
    }, scaleFactor);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (!["http:", "https:"].includes(url.protocol)) { request.continue(); return; }
      // The page is offline (below), so a request that still reaches this
      // listener is one the network layer would have let through: refusing it
      // here and counting it as a refusal would make the page attest a block
      // the browser never performed, and a run that only ever sees this path is
      // exactly what `offline not measured` has to catch (P1-5).
      request.abort("internetdisconnected");
    });
    return page;
  }

  /** Put the page offline and read the browser's own state back. Chromium only
   * publishes the emulated network state to a document that is loading when it
   * is applied: `setOfflineMode(true)` issued before `goto("about:blank")` was
   * discarded by that navigation, and the empty document — but not the next one
   * — read `navigator.onLine === true`, so every live capture passed M-1 on a
   * browser that was online (P1-5). The setting is therefore applied before the
   * navigation it has to survive *and* re-applied after it, and the read below
   * is a proof: a page that still reports online is left unmeasured. */
  async function goOffline(page) {
    await page.setOfflineMode(true);
    const online = await page.evaluate(() => (typeof navigator.onLine === "boolean" ? navigator.onLine : null));
    if (online !== false) {
      throw new Error(`offline not applied: navigator.onLine is ${online === null ? "unreadable" : online}`);
    }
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
  /** Click the figure control whose accessible name matches `pattern`, the same
   * match the collector uses to decide which zoom step the figure can reach.
   * Addressing the strip by position clicked « Zoom arrière » for zoom in,
   * which is why 0 capture out of 220 ever left its fit (P1-4). */
  const clickControl = (page, pattern) => page.evaluate((source) => {
    const strip = document.querySelector("figure.st-diagramSceneFigure .st-diagramSceneFigure-controls");
    if (strip === null) return false;
    const wanted = new RegExp(source, "i");
    const button = [...strip.querySelectorAll("button")].find((b) => wanted.test((b.getAttribute("aria-label") ?? "").toLowerCase()));
    if (button === undefined || button.disabled) return false;
    button.click();
    return true;
  }, pattern.source);

  /** The two zoom controls, addressed by the name the collector matched them
   * on. Kept beside `clickControl` so the label a step relies on is written
   * once. */
  const ZOOM_IN = /zoom (in|avant)|agrandir/i;
  const ZOOM_OUT = /zoom (out|arri[eè]re)|r[eé]duire/i;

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
      if (!(await clickControl(page, forward ? ZOOM_IN : ZOOM_OUT))) break;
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
    // The profile the fixture's scene declares, read here so every consumer of
    // the metrics — the plate header included — names the same one.
    if (!isTargetless(fixture)) {
      const refs = (sectionOf(fixture.dossier).scene?.profileRefs ?? []).filter((r) => typeof r === "string");
      if (refs.length > 0) record.profile = refs.join(" + ");
    }
    if (PLACEHOLDER_FIXTURES.has(id)) record.placeholder = "the fixture is a stand-in: the form of the family is not carried by its scene";
    if (fixture.refusalNote !== undefined) record.refusalNote = String(fixture.refusalNote);
    console.log(`▸ ${id} (${family})`);

    // No scene means nothing to capture: the plate records the absence of the
    // fixture, never a silent pass. The family is listed here so the corpus
    // names it instead of leaving D0 without a plate for it (P2-7).
    if (isTargetless(fixture)) {
      // No scene is specified: nothing was refused, so the record carries no
      // refusal text, and the assembler writes no plate for it. The fixture is
      // still named in the corpus (P2-4).
      record.status = NO_SCENE_FIXTURES.has(id) ? "no-scene" : "absent";
      if (record.status === "absent") record.refusal = fixture.refusalNote ?? `no scene is specified for ${family} yet, so there is nothing to render`;
      results.push(record);
      continue;
    }

    // A family the dossiers do not carry yet: the standard build receives the
    // fixture's REAL dossier — never a stand-in, which would make it receive
    // `undefined` and refuse the absence instead of the document — and the
    // harness records the message that comes back and stops there (P1-13).
    const refusedByBuild = (() => {
      try {
        const options = dossierViews(fixture.dossier);
        if (options === undefined) throw new Error("buildDossierViews returned no options");
        assembleStandaloneDossier({ document: canonicalJson(fixture.dossier), manifest: canonicalJson(options.manifest), views: canonicalJson(options.views) });
        return null;
      } catch (error) {
        return String(error && error.message ? error.message : error).slice(0, 600);
      }
    })();
    if (refusedByBuild !== null && REFUSED_FAMILIES.has(family)) {
      record.status = "absent";
      record.refusal = refusedByBuild;
      results.push(record);
      continue;
    }
    if (refusedByBuild !== null) {
      // A family the plate corpus does carry is not allowed to be refused: the
      // dossier or the build is wrong, and the gate has to say so.
      record.status = "capture-error";
      record.error = `the build refused ${id}, a rendered family: ${refusedByBuild}`;
      console.error(`  ! ${id}: ${record.error}`);
      results.push(record);
      continue;
    }

    try {
      const dossier = fixture.dossier;
      if (dossier === undefined) throw new Error("the fixture carries no dossier");
      const options = dossierViews(dossier);
      if (options === undefined) throw new Error("buildDossierViews returned no options");
      const derivedViews = options.views;
      const html = assembleStandaloneDossier({ document: canonicalJson(dossier), manifest: canonicalJson(options.manifest), views: canonicalJson(options.views) });
      const pageFile = path.join(workDir, `${id}.html`);
      writeFileSync(pageFile, html);
      const pageUrl = `file://${pageFile}`;
      const section = sectionOf(dossier);
      const fixtureDir = path.join(capturesDir, id);
      mkdirSync(fixtureDir, { recursive: true });
      record.status = "rendered";

      // ---- static variants (M-3): injected SVG, measured in the browser ----
      // The static render takes the scene the standard build derives for the
      // section, not the authored one: a Mermaid-sourced section carries no
      // `scene` and the build lowers its source before layout. The companion
      // the assembly step just wrote is exactly that scene.
      let staticResult;
      try {
        if (derivedViews.diagrams[section.id] === undefined) throw new Error(`no derived scene for ${section.id}`);
        staticResult = renderDossierDiagramSvg({ id: section.id, alt: section.alt, scene: derivedViews.diagrams[section.id].scene });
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
          const svgBox = svg.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number) ?? [];
          // The injected page is wide and tall enough for the whole drawing at
          // 1:1, so no node falls outside a frame it never entered.
          const pageWidth = Math.min(4000, Math.max(1440, Math.ceil((svgBox[2] ?? 1440) + 4)));
          const pageHeight = Math.min(4000, Math.max(900, Math.ceil((svgBox[3] ?? 900) + 4)));
          const page = await newObservedPage();
          await page.setViewport({ width: pageWidth, height: pageHeight, deviceScaleFactor: 1 });
          await page.goto("about:blank", { waitUntil: "load" });
          await goOffline(page);
          await page.evaluate((svgText) => {
            document.body.style.margin = "0";
            const host = document.createElement("div");
            host.id = "static-host";
            host.innerHTML = svgText;
            document.body.append(host);
          }, svg);
          await settle(300);
          const measured = await page.evaluate(COLLECTOR, await page.$("#static-host"));
          // M-2: the injected pages sit at the document origin. A body margin
          // or a default inline offset would add itself to every measured
          // distance while the drawing's own matrix stayed unchanged, so the
          // host is checked to start at (0, 0) instead of being assumed to.
          record.staticOrigins = { ...(record.staticOrigins ?? {}), [variant]: { host: measured?.figure ? { x: measured.figure.x, y: measured.figure.y } : null } };
          const fullPath = path.join(fixtureDir, `${variant}-full.png`);
          const clipPath = path.join(fixtureDir, `${variant}.png`);
          await captureCropped(page, fullPath, clipPath, measured?.figure ?? null);
          const measurements = liveMeasurements(measured, {
            fixtureId: id, family, type: family, variant, theme: "light", viewportLabel: `${pageWidth}x${pageHeight}`,
            viewport: { width: pageWidth, height: pageHeight },
            pageUrl: "about:blank", screenshot: path.relative(OUT_DIR, fullPath), clip: path.relative(OUT_DIR, clipPath),
            strokeClass: fixture.strokeClass, zoomsAvailable: false,
          });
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
          await goOffline(page);
          await waitForFigure(page);
          if ((await page.$("figure.st-diagramSceneFigure")) === null) throw new Error("no live figure element");
          const fitZoom = await zoomOf(page);
          const fitProbe = await page.evaluate(COLLECTOR, await page.$("figure.st-diagramSceneFigure"));
          const zoomButtons = fitProbe.zoomButtons ?? {};
          // A control the labels do not name is `null`: the step it drives is
          // unmeasured, never a pass. `false` is a figure that really cannot
          // leave that zoom, which M-3 grades on the fit capture itself (P1-4).
          const controlsZoom = zoomButtons["zoom-in"] !== null || zoomButtons["zoom-out"] !== null;
          const steps = [
            { name: "live-fit", target: fitZoom, applies: true, control: null },
            { name: "live-double", target: fitZoom * 2, applies: zoomButtons["zoom-in"] !== null, control: zoomButtons["zoom-in"] === false ? "disabled" : "unreachable" },
            { name: "live-half", target: fitZoom / 2, applies: zoomButtons["zoom-out"] !== null, control: zoomButtons["zoom-out"] === false ? "disabled" : "unreachable" },
          ];
          const ratios = {};
          // The fit probe is a capture too: a missing ×2 or ×0.5 capture leaves
          // no verdict, so the fit capture of a figure whose zoom-in is enabled
          // carries the verdict, graded on whether the two off-fit captures were
          // really written (P1-4, P1-7 f).
          let fitPending = null;
          for (const step of steps) {
            const captureId = `${viewport.label}-${theme}-${step.name}`;
            if (!step.applies) {
              record.captures.push({ variant: captureId, skipped: "the figure controls publish no control for this zoom step", zoom: fitZoom, verdicts: {} });
              continue;
            }
            const reached = await driveZoom(page, step.target, await zoomOf(page));
            // A step the camera refused is not a capture: a figure whose
            // floor equals its ceiling (readout 100 % is the display
            // maximum) paints the fit twice, and a ×2 file that is the fit
            // would make M-3 and S-1 read a zoom that never happened.
            if (step.name !== "live-fit" && Math.abs(reached - fitZoom) < 1e-3) {
              record.captures.push({ variant: captureId, skipped: "the figure did not leave its fit zoom", zoom: reached, verdicts: {} });
              continue;
            }
            // The figure is brought to the top of the viewport before it is
            // measured and shot: a capture taken at scroll 0 cut the bottom of
            // every figure shorter than its own viewport (P1-8).
            const scrolled = await scrollFigureToTop(page);
            const fullPath = path.join(fixtureDir, `${captureId}-full.png`);
            const liveFigure = await page.$("figure.st-diagramSceneFigure");
            const measured = await page.evaluate(COLLECTOR, liveFigure);
            // The clipped figure is cut out of the full-viewport capture, so
            // `--verify` proves equality with what a reader saw, not with a
            // second rendering of the same element.
            const clipPath = path.join(fixtureDir, `${captureId}.png`);
            const clipRect = measured?.figure ?? null;
            await captureCropped(page, fullPath, clipPath, clipRect);
            const headRatio = measured.heads.find((h) => h.length !== undefined && h.stroke)?.length / measured.heads.find((h) => h.length !== undefined && h.stroke)?.stroke;
            const base = {
              fixtureId: id, family, type: family, variant: captureId, theme,
              viewportLabel: viewport.label, viewport: { width: viewport.width, height: viewport.height },
              pageUrl, screenshot: path.relative(OUT_DIR, fullPath), clip: path.relative(OUT_DIR, clipPath),
              strokeClass: fixture.strokeClass, zoomsAvailable: controlsZoom,
              zoomButtons, zoomRequested: step.target, fitZoom,
              // What the viewport could hold, and whether the figure fitted it:
              // a figure taller than its viewport is a cut plate, and the
              // capture says so instead of showing a missing bottom (P1-8).
              viewportFitsFigure: scrolled.fits, figureHeight: round3(scrolled.height), scrollY: round3(scrolled.scrollY),
              clipRect: clipRect === null ? null : { x: round3(clipRect.x), y: round3(clipRect.y), w: round3(clipRect.w), h: round3(clipRect.h) },
            };
            const measurements = { ...liveMeasurements(measured, base), zoom: measured.zoom ?? reached };
            measurements.ratios = {
              // `rest` is the ratio a capture carried before it was measured, and
              // `fit` the ratio the figure painted at fit: the fit capture writes
              // its own, an off-fit capture reads the fit capture's one.
              rest: ratios["live-fit"] ?? headRatio,
              fit: step.name === "live-fit" ? headRatio : ratios["live-fit"],
              current: headRatio,
              offFit: step.name !== "live-fit" && Number.isFinite(ratios["live-fit"]),
            };
            ratios[step.name] = headRatio;
            const capture = { variant: captureId, zoom: measurements.zoom, zoomReadout: measured.zoomReadout, clip: measurements.clip, verdicts: runCriteria(measurements), measurements };
            record.captures.push(capture);
            if (step.name === "live-fit") fitPending = capture;
          }
          // M-3 and H-4 on the fit capture: a figure whose zoom-in control is
          // enabled must have produced a ×2 capture, and H-4 must have a second
          // ratio to compare its fit ratio with — comparing the fit with itself
          // passed 95 times while no zoom ever happened (P1-4).
          if (fitPending !== null) {
            const offFit = record.captures.filter((c) => c.variant.startsWith(`${viewport.label}-${theme}-live-`) && c.variant !== fitPending.variant && c.skipped === undefined && c.measurements !== undefined);
            const measuredRatio = fitPending.measurements.ratios?.current;
            const otherRatio = offFit.map((c) => c.measurements.ratios?.current).find((r) => typeof r === "number" && Number.isFinite(r));
            fitPending.measurements.zoomEvidence = {
              ...(fitPending.measurements.zoomEvidence ?? {}),
              zoomInEnabled: zoomButtons["zoom-in"] === true,
              zoomOutEnabled: zoomButtons["zoom-out"] === true,
              offFitCaptures: offFit.length,
              // What the controls really reached, as a factor of the fit zoom: the
              // single number that says whether « zoom ×2 » happened (P2-1).
              factors: offFit.filter((c) => Number.isFinite(c.zoom) && Number.isFinite(fitZoom) && fitZoom > 0).map((c) => round3(c.zoom / fitZoom)),
            };
            fitPending.measurements.ratios = {
              ...fitPending.measurements.ratios,
              // A reference the figure really painted at another zoom; absent
              // when no off-fit capture exists, and H-4 then reports unmeasured.
              fit: typeof otherRatio === "number" ? otherRatio : measuredRatio,
              offFit: typeof otherRatio === "number",
            };
            fitPending.verdicts = runCriteria(fitPending.measurements);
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
  disposeChromiumHome(chromiumHome);

  for (const result of results) {
    if (result.status === "absent") console.log(`  absent ${result.fixture}: ${String(result.refusal ?? "").slice(0, 140)}`);
  }

  let commit = "unknown";
  const git = spawnSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" });
  if (git.status === 0) commit = git.stdout.trim();
  const elementsVersion = JSON.parse(readFileSync(path.join(ELEMENTS, "package.json"), "utf8")).version;

  // The evidence is written before the gate reads it: a failing gate must
  // still leave `metrics.json`, the captures and the per-capture measurements
  // for whoever has to look at them (P2-5).
  const summary = evaluateGate(results);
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

  if (WRITE_BASELINE) {
    // The baseline is the run itself: one row per (fixture, variant,
    // criterion), split into what fails and what passes. `na` is in neither
    // set — it is a state of its own, and a listed pass that becomes `na`
    // fails the gate.
    const rows = [...verdictRows(results).values()];
    const noteOf = (row) => {
      const known = (expectedEntries ?? []).find((e) => e.fixture === row.fixture && e.criterion === row.criterion && e.note !== undefined);
      return known?.note;
    };
    const entries = rows.filter((r) => r.verdict === "fail")
      .map((r) => ({ fixture: r.fixture, variant: r.variant, criterion: r.criterion, ...(noteOf(r) === undefined ? {} : { note: noteOf(r) }) }));
    const passing = rows.filter((r) => r.verdict === "pass").map((r) => ({ fixture: r.fixture, variant: r.variant, criterion: r.criterion }));
    const baseline = {
      contract: "diagram-reference-expected-failures/2",
      generatedBy: "capture.mjs --report --baseline",
      note: "Ratchet keyed by fixture, variant and criterion: `entries` are the reproduced failures, `passing` the reproduced passes. --gate fails on a failure that is not listed, on a listed failure that no longer fails, and on a listed pass that is no longer a pass (including pass → na, and a capture that errors out).",
      entries,
      passing,
    };
    writeFileSync(baselineWritePath, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`baseline: ${baselineWritePath} (${entries.length} expected failures, ${passing.length} expected passes)`);
  }
  const failing = results.flatMap((result) => (result.aggregated ?? []).filter((agg) => agg.verdict === "fail").map((agg) => `${result.fixture} :: ${agg.criterion}`));
  console.log(`failing: ${failing.length === 0 ? "none" : `${failing.length} — ${failing.join(", ")}`}`);
  if (mode === "gate") {
    const failed = summary.unexpected.length + summary.ratchetStale.length + summary.vanished.length + summary.captureErrors.length > 0;
    if (failed) {
      console.error("diagram-reference gate: FAILED");
      process.exit(1);
    }
    console.log("diagram-reference gate: PASSED");
  }
  process.exit(0);
}
