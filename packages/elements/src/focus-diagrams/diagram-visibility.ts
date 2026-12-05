/**
 * Diagram link paint visibility — the DS-wide check that every link stroke
 * and every arrowhead of a diagram really paints pixels in a real page.
 *
 * The check runs in headless Chromium through `playwright-core` (imported
 * dynamically; install it with `npm i -D playwright-core` where you use this
 * module) against a served page URL or a full HTML document, at the real
 * viewports readers use. For each discovered part it measures ONLY inside
 * the part's own screen-space mask, with animations frozen
 * (`prefers-reduced-motion` emulation plus a page-wide CSS animation pause),
 * and subtracts a baseline render made WITHOUT that part: the pixels that
 * differ inside the mask are the pixels the part itself painted. An
 * unrelated animation elsewhere on the page cannot stand in for a connector
 * any more, and a CSS rule that hides strokes at phone width fails at
 * 390x844 because the page is tested as served, in its real mount.
 *
 * A reader reaches a part by scrolling: the page, and the diagram's own
 * scrollable viewport when the document is wider or taller than the window.
 * The check scrolls the same way before measuring:
 *   - a marker arrowhead is measured at its tip point, scrolled into view
 *     through every scrollable ancestor and the window (scrolling the whole
 *     shaft would leave the tip clipped off-screen for long connectors);
 *   - a part larger than the window is measured band by band — the centre
 *     band first, then every band of its bounding box a reader can scroll
 *     to — until one of them shows the part's own paint. A connector that
 *     runs under full-width cards for most of its length still counts as
 *     visible when it paints in any reachable band.
 *
 * Discovered parts (the DS and Focus-kit diagram anatomy, valid for the live
 * `DiagramSceneFigure`, the standalone `renderSceneSvg` document and the
 * Focus kit's r7 connector groups):
 *   - shafts:  `[data-scene-edge]` elements and
 *              `g[data-relation-connector] path[data-connector-part="line"]`
 *   - heads:   `[data-connector-part="head"]` (id from `data-head-for`),
 *              `[data-flow-arrow]`,
 *              `g[data-relation-connector] path[data-connector-part="head"]`,
 *              and the `marker-end` arrowhead of any `[data-scene-edge]`
 *              shaft that has no separate head part.
 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import type { BrowserContext, Page } from "playwright-core";

/**
 * Handle installed inside Chromium by {@link PAGE_PROBE} through
 * `page.evaluate`. Typed here so the serialized callbacks below typecheck.
 */
declare global {
  // eslint-disable-next-line no-var
  var __dsVisibility: {
    prepare(selectorRoot: string | undefined): Promise<readonly { id: string; kind: DiagramLinkPartKind }[]>;
    band(index: number, fx: number, fy: number): Promise<{
      x: number; y: number; width: number; height: number; bandsX: number; bandsY: number;
    }>;
    hide(index: number): Promise<void>;
    restoreAndCount(index: number, mask: unknown, baseline: string, hidden: string): Promise<number>;
  };
}

/** Viewports the check runs at by default: desktop and phone. */
export interface DiagramVisibilityViewport {
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_DIAGRAM_VISIBILITY_VIEWPORTS: readonly DiagramVisibilityViewport[] = [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
];

/** Selectors the default discovery scans, exported so consumers can document the contract. */
export const DIAGRAM_VISIBILITY_PART_SELECTORS = {
  shafts: "[data-scene-edge], g[data-relation-connector] path[data-connector-part='line']",
  heads: "[data-connector-part='head'], [data-flow-arrow], g[data-relation-connector] path[data-connector-part='head']",
} as const;

export type DiagramLinkPartKind = "shaft" | "head";

export interface DiagramLinkPaintSample {
  /** The link identity: the `data-scene-edge` id, `data-head-for`/`data-flow-arrow` target, or `source -> target` for Focus-kit connector groups. */
  readonly id: string;
  readonly kind: DiagramLinkPartKind;
  /** Pixels inside the part's own mask that only the part's baseline render paints. */
  readonly paintedPixels: number;
}

export interface DiagramLinkPaintReport {
  readonly viewport: string;
  readonly parts: readonly DiagramLinkPaintSample[];
  /** `${id} (${kind})` for every part that painted fewer than `minPaintedPixels`. */
  readonly invisible: readonly string[];
}

/** Thrown by {@link assertDiagramLinksPaint} with every invisible part, per viewport. */
export class DiagramLinkVisibilityError extends Error {
  readonly failures: readonly { readonly viewport: string; readonly invisible: readonly string[] }[];

  constructor(failures: readonly { readonly viewport: string; readonly invisible: readonly string[] }[]) {
    super(
      failures
        .filter((failure) => failure.invisible.length > 0)
        .map((failure) => `Invisible diagram links at ${failure.viewport}: ${failure.invisible.join(", ")}`)
        .join("; "),
    );
    this.name = "DiagramLinkVisibilityError";
    this.failures = failures;
  }
}

export interface DiagramVisibilityOptions {
  /** Viewports to check. Default: 1280x900 and 390x844. */
  readonly viewports?: readonly DiagramVisibilityViewport[];
  /** Page load timeout per viewport in milliseconds, for `url`/`html` targets. Default: 60000 — heavy scenes paint during load and loaded runners are slow. */
  readonly navigationTimeout?: number;
  /**
   * Chromium executable. Default: `DS_DIAGRAM_VISIBILITY_CHROMIUM`, then
   * `CHROME_BIN`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, `CHROMIUM_EXECUTABLE`,
   * the installed Playwright Chromium, then the newest build in the
   * Playwright browser cache. `undefined` lets Playwright resolve alone.
   */
  readonly executablePath?: string;
  /**
   * Persistent Chromium profile directory. Default: `DS_DIAGRAM_VISIBILITY_PROFILE`,
   * else `<cwd>/tmp/diagram-visibility-profile`. Paths under the OS temporary
   * roots (`/tmp`, `/var/tmp`) are refused wherever `TMPDIR` points: profiles
   * and caches belong under the consumer's worktree.
   */
  readonly profileDir?: string;
  readonly headless?: boolean;
  /** Extra Chromium launch arguments. Defaults to the CI-friendly `--no-sandbox --disable-dev-shm-usage`. */
  readonly args?: readonly string[];
  /** Selector limiting discovery, e.g. the dossier diagram mount. Default: the whole document. */
  readonly selectorRoot?: string;
  /** When set, discovery must find exactly these link ids (plus their arrowheads); a missing link fails. */
  readonly expectedLinkIds?: readonly string[];
  /** Painted pixels a part needs to count as visible. Default: 1. */
  readonly minPaintedPixels?: number;
}

export interface DiagramVisibilityTarget {
  /** A served page URL. The primary form: the page is tested exactly as served, in its real mount. */
  readonly url?: string;
  /** A full HTML document, loaded with `page.setContent`. Relative resources need a served URL instead. */
  readonly html?: string;
  /** An already-open Playwright page. Its browser is not managed here. */
  readonly page?: Page;
}

const PLAYWRIGHT_IMPORT_HELP = "playwright-core is required for diagram link paint visibility (npm i -D playwright-core); a system Chrome or Chromium is resolved automatically or via CHROME_BIN";

function scanPlaywrightChromiumCache(): string | undefined {
  const cache = process.env["PLAYWRIGHT_BROWSERS_PATH"] ?? join(homedir(), ".cache", "ms-playwright");
  let entries: readonly string[] = [];
  try {
    entries = readdirSync(cache, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return undefined;
  }
  const build = (name: string) => Number.parseInt(name.split("-")[1] ?? "", 10);
  let bestShell: readonly [string, string] | undefined;
  let bestFull: readonly [string, string] | undefined;
  for (const name of entries) {
    if (name.startsWith("chromium_headless_shell-")) {
      const candidate = join(cache, name, "chrome-headless-shell-linux64", "chrome-headless-shell");
      if (existsSync(candidate) && (bestShell === undefined || build(name) > build(bestShell[0]))) bestShell = [name, candidate];
    } else if (name.startsWith("chromium-")) {
      const candidate = join(cache, name, "chrome-linux64", "chrome");
      if (existsSync(candidate) && (bestFull === undefined || build(name) > build(bestFull[0]))) bestFull = [name, candidate];
    }
  }
  return (bestShell ?? bestFull)?.[1];
}

/** Resolve the Chromium executable the same way the DS browser witnesses do. */
export async function resolveDiagramVisibilityChromium(explicit?: string): Promise<string | undefined> {
  for (const candidate of [explicit, process.env["DS_DIAGRAM_VISIBILITY_CHROMIUM"], process.env["CHROME_BIN"],
    process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"], process.env["CHROMIUM_EXECUTABLE"]]) {
    if (candidate !== undefined && candidate.length > 0) {
      if (!existsSync(candidate)) throw new Error(`Diagram visibility Chromium executable not found: ${candidate}`);
      return candidate;
    }
  }
  let registryPath: string | undefined;
  try {
    const { chromium } = await import("playwright-core");
    registryPath = chromium.executablePath();
  } catch {
    throw new Error(PLAYWRIGHT_IMPORT_HELP);
  }
  if (registryPath !== undefined && existsSync(registryPath)) return registryPath;
  return scanPlaywrightChromiumCache();
}

/**
 * Resolve the persistent profile directory. The operating system's temporary
 * roots (`/tmp`, `/var/tmp`) are refused wherever `TMPDIR` points: profiles
 * and caches live under the consumer's worktree, never in the OS scratch area.
 */
export function resolveDiagramVisibilityProfileDir(explicit?: string): string {
  const candidate = explicit ?? process.env["DS_DIAGRAM_VISIBILITY_PROFILE"] ?? join(process.cwd(), "tmp", "diagram-visibility-profile");
  const absolute = resolve(candidate);
  const banned = [resolve("/tmp"), resolve("/var/tmp")];
  if (banned.some((root) => absolute === root || absolute.startsWith(root + sep))) {
    throw new Error(
      "Refusing a diagram-visibility Chromium profile under the OS temporary directory. "
      + "Pass profileDir (or DS_DIAGRAM_VISIBILITY_PROFILE) inside the worktree; profiles and caches never belong in /tmp.",
    );
  }
  return absolute;
}

async function launchVisibilityBrowser(options: DiagramVisibilityOptions): Promise<BrowserContext> {
  let chromium: import("playwright-core").BrowserType;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    throw new Error(PLAYWRIGHT_IMPORT_HELP);
  }
  const profileDir = resolveDiagramVisibilityProfileDir(options.profileDir);
  mkdirSync(profileDir, { recursive: true });
  const executablePath = await resolveDiagramVisibilityChromium(options.executablePath);
  // Chrome's singleton socket must fit Linux's Unix socket path limit, and its
  // temp files must stay out of the OS scratch area: chdir into the profile and
  // point TMPDIR at "." (the pattern of packages/elements eval-lineage.mjs), so
  // everything Chrome writes lands inside the profile under the worktree.
  const previousCwd = process.cwd();
  try {
    process.chdir(profileDir);
    return await chromium.launchPersistentContext(profileDir, {
      ...(executablePath === undefined ? {} : { executablePath }),
      headless: options.headless ?? true,
      args: [...(options.args ?? ["--no-sandbox", "--disable-dev-shm-usage"])],
      deviceScaleFactor: 1,
      env: { ...process.env, TMPDIR: "." },
    });
  } finally {
    process.chdir(previousCwd);
  }
}

/*
 * Everything between this marker and the next one runs INSIDE Chromium through
 * page.evaluate. It discovers the link parts, freezes animations, scrolls one
 * band of one part into the reader's reach (the tip point for a marker
 * arrowhead, a fraction of the bounding box otherwise — through every
 * scrollable ancestor and the window), hides exactly one part at a time and
 * counts the pixels that only the part's baseline render paints — inside that
 * band's mask only. The page holds no other state between calls.
 */
const PAGE_PROBE = String.raw`
(() => {
  const SELECTORS = {
    shafts: "[data-scene-edge], g[data-relation-connector] path[data-connector-part='line']",
    heads: "[data-connector-part='head'], [data-flow-arrow], g[data-relation-connector] path[data-connector-part='head']",
  };
  const parts = [];

  async function settle() {
    if (document.fonts && document.fonts.status !== "loaded") await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  }

  // Scrollable ancestors of the part: the diagram's own viewport when the
  // document is wider or taller than the window, then anything else up to
  // the body. These are the scrollers a reader uses to reach the part.
  function scrollableAncestors(element) {
    const out = [];
    for (let node = element.parentElement; node !== null; node = node.parentElement) {
      const style = getComputedStyle(node);
      const scrolls = style.overflowX === "auto" || style.overflowX === "scroll"
        || style.overflowY === "auto" || style.overflowY === "scroll";
      if (scrolls && (node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight)) out.push(node);
    }
    return out;
  }

  // The screen-space region a part occupies, and the point that must be
  // scrolled into the reader's reach: the tip box of a marker arrowhead, or
  // the bounding box with its (fx, fy) fraction point. Returns null when the
  // part has no screen geometry (e.g. display:none — nothing to scroll to).
  function anchorBox(part, fx, fy) {
    if (part.mode === "marker") {
      const ctm = part.element.getScreenCTM();
      if (ctm === null) return null;
      let side = 12;
      try {
        const markerRef = (part.element.getAttribute("marker-end") ?? "").match(/url\(#([^)]+)\)/);
        const marker = markerRef === null ? null : document.getElementById(markerRef[1]);
        const markerWidth = marker === null ? 7 : parseFloat(marker.getAttribute("markerWidth")) || 7;
        const userUnits = marker !== null && marker.getAttribute("markerUnits") === "userSpaceOnUse";
        const strokeCss = parseFloat(getComputedStyle(part.element).strokeWidth) || 0;
        const scale = Math.hypot(ctm.a, ctm.b);
        side = (userUnits ? markerWidth * scale : markerWidth * strokeCss * scale) + 8;
      } catch { /* a hidden or degenerate tip yields an empty mask below */ }
      const tip = part.element.getPointAtLength(part.element.getTotalLength()).matrixTransform(ctm);
      return {
        x: tip.x - side / 2 - 2, y: tip.y - side / 2 - 2, width: side + 4, height: side + 4,
        point: { x: tip.x, y: tip.y },
      };
    }
    const rect = part.element.getBoundingClientRect();
    return {
      x: rect.left, y: rect.top, width: rect.width, height: rect.height,
      point: { x: rect.left + rect.width * fx, y: rect.top + rect.height * fy },
    };
  }

  async function scrollPointIntoView(part, fx, fy) {
    for (let guard = 0; guard < 8; guard += 1) {
      const box = anchorBox(part, fx, fy);
      if (box === null) return;
      const point = box.point;
      // Centre the anchor point in every scrollable ancestor, then in the
      // window: a band is the window centred on its fraction of the part.
      // Browsers clamp scrollTo to the reachable range, so a point the reader
      // cannot centre simply stops moving and the loop ends.
      let moved = false;
      for (const scroller of scrollableAncestors(part.element)) {
        const clip = scroller.getBoundingClientRect();
        const left = scroller.scrollLeft + point.x - clip.left - clip.width / 2;
        const top = scroller.scrollTop + point.y - clip.top - clip.height / 2;
        if (Math.abs(left - scroller.scrollLeft) >= 1 || Math.abs(top - scroller.scrollTop) >= 1) {
          scroller.scrollTo({ left, top });
          moved = true;
        }
      }
      const root = document.scrollingElement;
      if (root !== null) {
        const left = root.scrollLeft + point.x - window.innerWidth / 2;
        const top = root.scrollTop + point.y - window.innerHeight / 2;
        if (Math.abs(left - root.scrollLeft) >= 1 || Math.abs(top - root.scrollTop) >= 1) {
          root.scrollTo({ left, top });
          moved = true;
        }
      }
      if (!moved) return;
      await settle();
    }
  }

  globalThis.__dsVisibility = {
    async prepare(selectorRoot) {
      const root = selectorRoot === undefined ? document : document.querySelector(selectorRoot);
      if (root === null) throw new Error("selectorRoot matched nothing: " + selectorRoot);
      if (document.getElementById("ds-diagram-visibility-freeze") === null) {
        const style = document.createElement("style");
        style.id = "ds-diagram-visibility-freeze";
        style.textContent = "*,*::before,*::after{animation-play-state:paused !important;transition:none !important;}";
        document.head.append(style);
      }
      for (const svg of document.querySelectorAll("svg")) {
        if (typeof svg.pauseAnimations === "function") svg.pauseAnimations();
      }
      const push = (element, id, kind, mode) => {
        if (element instanceof Element && !parts.some(part => part.element === element && part.kind === kind)) {
          parts.push({ element, id: String(id), kind, mode, savedStyle: null });
        }
      };
      for (const shaft of root.querySelectorAll(SELECTORS.shafts)) {
        const group = shaft.closest("g[data-relation-connector]");
        const id = shaft.getAttribute("data-scene-edge")
          ?? (group === null ? null : group.getAttribute("data-source") + " -> " + group.getAttribute("data-target"));
        if (id === null) continue;
        const marker = shaft.getAttribute("marker-end");
        push(shaft, id, "shaft", marker ? "stroke" : "element");
        const separateHead = [...root.querySelectorAll("[data-connector-part='head'][data-head-for]")]
          .some(head => head.getAttribute("data-head-for") === id);
        if (marker && !separateHead) push(shaft, id, "head", "marker");
      }
      for (const head of root.querySelectorAll(SELECTORS.heads)) {
        const group = head.closest("g[data-relation-connector]");
        const id = head.getAttribute("data-head-for") ?? head.getAttribute("data-flow-arrow")
          ?? (group === null ? null : group.getAttribute("data-source") + " -> " + group.getAttribute("data-target"));
        if (id === null) continue;
        push(head, id, "head", "element");
      }
      await settle();
      return parts.map(part => ({ id: part.id, kind: part.kind }));
    },

    async band(index, fx, fy) {
      const part = parts[index];
      await scrollPointIntoView(part, fx, fy);
      await settle();
      const box = anchorBox(part, fx, fy);
      const width = window.innerWidth, height = window.innerHeight;
      if (box === null) return { x: 0, y: 0, width: 0, height: 0, bandsX: 1, bandsY: 1 };
      const style = getComputedStyle(part.element);
      const ctm = part.element.getScreenCTM();
      const scale = ctm === null ? 1 : Math.hypot(ctm.a, ctm.b);
      const strokeCss = parseFloat(style.strokeWidth) || 0;
      const onScreen = style.vectorEffect === "non-scaling-stroke" ? strokeCss : strokeCss * scale;
      const inflate = part.mode === "marker" ? 0 : (part.kind === "shaft" ? Math.max(2, onScreen / 2 + 2) : 2);
      const mask = {
        x: Math.max(0, Math.floor(box.x - inflate)),
        y: Math.max(0, Math.floor(box.y - inflate)),
        width: Math.max(0, Math.min(Math.ceil(box.x + box.width + inflate), width)),
        height: Math.max(0, Math.min(Math.ceil(box.y + box.height + inflate), height)),
      };
      mask.width = Math.max(0, mask.width - mask.x);
      mask.height = Math.max(0, mask.height - mask.y);
      return {
        ...mask,
        bandsX: Math.max(1, Math.ceil(box.width / Math.max(1, width))),
        bandsY: Math.max(1, Math.ceil(box.height / Math.max(1, height))),
      };
    },

    hide(index) {
      const part = parts[index];
      part.savedStyle = part.element.getAttribute("style");
      if (part.mode === "marker") part.element.style.setProperty("marker-end", "none", "important");
      else if (part.mode === "stroke") part.element.style.setProperty("stroke", "transparent", "important");
      else part.element.style.setProperty("opacity", "0", "important");
    },

    async restoreAndCount(index, mask, pngBaseline, pngHidden) {
      const decode = async png => {
        const bytes = Uint8Array.from(atob(png), char => char.charCodeAt(0));
        return createImageBitmap(new Blob([bytes], { type: "image/png" }));
      };
      const baseline = await decode(pngBaseline);
      const hidden = await decode(pngHidden);
      const canvas = new OffscreenCanvas(mask.width, mask.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(baseline, -mask.x, -mask.y);
      const withPart = context.getImageData(0, 0, mask.width, mask.height).data;
      context.clearRect(0, 0, mask.width, mask.height);
      context.drawImage(hidden, -mask.x, -mask.y);
      const withoutPart = context.getImageData(0, 0, mask.width, mask.height).data;
      baseline.close();
      hidden.close();
      let painted = 0;
      for (let i = 0; i < withPart.length; i += 4) {
        if (withPart[i] !== withoutPart[i] || withPart[i + 1] !== withoutPart[i + 1]
          || withPart[i + 2] !== withoutPart[i + 2] || withPart[i + 3] !== withoutPart[i + 3]) painted += 1;
      }
      const part = parts[index];
      if (part.savedStyle === null) part.element.removeAttribute("style");
      else part.element.setAttribute("style", part.savedStyle);
      await settle();
      return painted;
    },
  };
  return globalThis.__dsVisibility;
})()`;

/** One band of a part: the mask measured at one scroll position. */
interface DiagramVisibilityBand {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly bandsX: number;
  readonly bandsY: number;
}

/**
 * Measure painted pixels for every discovered link part on an open page, at
 * the page's current viewport. Animations are frozen first. Each part is
 * measured where a reader can scroll to it: the centre band first, then the
 * remaining bands of parts larger than the window, until paint is found.
 */
export async function measureDiagramLinkPaint(page: Page, options: DiagramVisibilityOptions = {}): Promise<DiagramLinkPaintReport> {
  const minPainted = options.minPaintedPixels ?? 1;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(PAGE_PROBE);
  const discovered = await page.evaluate(
    (selectorRoot: string | undefined) => globalThis.__dsVisibility.prepare(selectorRoot),
    options.selectorRoot,
  ) as readonly { id: string; kind: DiagramLinkPartKind }[];

  const measureBand = async (index: number, mask: { x: number; y: number; width: number; height: number }): Promise<number> => {
    if (mask.width <= 0 || mask.height <= 0) return 0;
    const baseline = (await page.screenshot({ type: "png" })).toString("base64");
    await page.evaluate((i: number) => globalThis.__dsVisibility.hide(i), index);
    const hidden = (await page.screenshot({ type: "png" })).toString("base64");
    return await page.evaluate(
      (call: { i: number; m: unknown; a: string; b: string }) => globalThis.__dsVisibility.restoreAndCount(call.i, call.m, call.a, call.b),
      { i: index, m: mask, a: baseline, b: hidden },
    ) as number;
  };

  const parts: DiagramLinkPaintSample[] = [];
  for (let index = 0; index < discovered.length; index += 1) {
    const found = discovered[index];
    if (found === undefined) throw new Error(`Diagram visibility discovery returned no part ${index}`);
    const call = (fx: number, fy: number) => page.evaluate(
      (band: { i: number; fx: number; fy: number }) => globalThis.__dsVisibility.band(band.i, band.fx, band.fy),
      { i: index, fx, fy },
    ) as Promise<DiagramVisibilityBand>;

    // The centre of the part is where most parts already paint.
    const centre = await call(0.5, 0.5);
    let paintedPixels = await measureBand(index, centre);
    const measured = new Set<string>(["0.5,0.5"]);
    if (paintedPixels < minPainted && (centre.bandsX > 1 || centre.bandsY > 1)) {
      // A part larger than the window is measured band by band, centre
      // outward, until one band shows the part's own paint.
      const fractions: { fx: number; fy: number; distance: number }[] = [];
      for (let bx = 0; bx < centre.bandsX; bx += 1) {
        for (let by = 0; by < centre.bandsY; by += 1) {
          const fx = (bx + 0.5) / centre.bandsX;
          const fy = (by + 0.5) / centre.bandsY;
          if (!measured.has(`${fx},${fy}`)) fractions.push({ fx, fy, distance: Math.abs(fx - 0.5) + Math.abs(fy - 0.5) });
        }
      }
      fractions.sort((a, b) => a.distance - b.distance);
      for (const fraction of fractions) {
        const band = await call(fraction.fx, fraction.fy);
        paintedPixels = Math.max(paintedPixels, await measureBand(index, band));
        if (paintedPixels >= minPainted) break;
      }
    }
    parts.push({ id: found.id, kind: found.kind, paintedPixels });
  }
  const expected = options.expectedLinkIds;
  const missing = expected === undefined ? [] : expected.filter((id) => !discovered.some((part) => part.id === id));
  const invisible = [
    ...parts.filter((part) => part.paintedPixels < minPainted).map((part) => `${part.id} (${part.kind})`),
    ...missing.map((id) => `${id} (missing)`),
  ].sort();
  return { viewport: "current", parts, invisible };
}

/**
 * Assert that every link stroke and arrowhead of the diagram(s) on the target
 * page really paints pixels, at every viewport. Throws
 * {@link DiagramLinkVisibilityError} listing the invisible link ids.
 */
export async function assertDiagramLinksPaint(
  target: DiagramVisibilityTarget,
  options: DiagramVisibilityOptions = {},
): Promise<readonly DiagramLinkPaintReport[]> {
  const viewports = options.viewports ?? DEFAULT_DIAGRAM_VISIBILITY_VIEWPORTS;
  const navigationTimeout = options.navigationTimeout ?? 60_000;
  const ownBrowser = target.page === undefined && (target.url !== undefined || target.html !== undefined);
  const context = ownBrowser ? await launchVisibilityBrowser(options) : undefined;
  const reports: DiagramLinkPaintReport[] = [];
  try {
    for (const viewport of viewports) {
      const page = target.page ?? await context!.newPage();
      try {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        if (target.url !== undefined) await page.goto(target.url, { waitUntil: "load", timeout: navigationTimeout });
        else if (target.html !== undefined) await page.setContent(target.html, { waitUntil: "load", timeout: navigationTimeout });
        else if (target.page === undefined) throw new Error("Diagram visibility needs one of url, html or page");
        const report = await measureDiagramLinkPaint(page, options);
        reports.push({ ...report, viewport: `${viewport.width}x${viewport.height}` });
      } finally {
        if (target.page === undefined) await page.close();
      }
    }
  } finally {
    if (context !== undefined) await context.close();
  }
  const failures = reports.filter((report) => report.invisible.length > 0)
    .map((report) => ({ viewport: report.viewport, invisible: report.invisible }));
  if (failures.length > 0) throw new DiagramLinkVisibilityError(failures);
  return reports;
}
