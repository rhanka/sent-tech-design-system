import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { promoteFoldToggle } from "../../src/presentation/foldToggle.js";
import { renderCardSvg } from "../../src/presentation/renderCardSvg.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { planView, serializeView } from "../../src/views/index.js";
import { r7CategoryToneFixture } from "../../test-support/r7CategoryToneFixture.js";
import { bpmnFixtures } from "../../src/views/fixtures/index.js";
import { gardenTypeKey } from "../views/type-key-fixture.js";

// Real-hover contract for the +/- fold button (BRIEF-BOUTON items 2-4):
// rest transparent with no border, hover grey fill from the ghost icon-button
// token chain on the visible square only, invisible >= 44 px touch target,
// keyboard focus ring on the visible square. Three hosts: a raw standalone
// SVG, a scene page, and a dossier drawing (real renderer page.css).

const CHROME_CACHE =
  "/home/antoinefa/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell";

const LIGHT_TOKENS = `:root{
  --st-semantic-surface-raised:#ffffff;
  --st-semantic-surface-subtle:#f8fafc;
  --st-semantic-text-primary:#0f172a;
  --st-semantic-border-subtle:#e2e8f0;
  --st-semantic-border-strong:#64748b;
  --st-semantic-border-interactive:#2563eb;
  --st-semantic-action-secondaryHover:#e2e8f0;
  --st-component-button-secondaryHoverBackground:#e2e8f0;
  --st-component-control-hoverBackground:#f8fafc;
  --st-component-diagramZone-surface1:#ffffff;
  --st-component-diagramZone-surface2:#e9ebed;
}`;
const DARK_TOKENS = `html[data-color-mode="dark"]{
  --st-semantic-surface-raised:oklch(21% 0.015 250);
  --st-semantic-surface-subtle:oklch(19% 0.014 250);
  --st-semantic-text-primary:oklch(96% 0.005 250);
  --st-semantic-border-subtle:oklch(28% 0.014 250);
  --st-semantic-border-strong:oklch(42% 0.016 250);
  --st-semantic-border-interactive:oklch(72% 0.13 242);
  --st-semantic-action-secondaryHover:oklch(28% 0.014 250);
  --st-component-button-secondaryHoverBackground:oklch(28% 0.014 250);
  --st-component-control-hoverBackground:oklch(19% 0.014 250);
  --st-component-diagramZone-surface1:oklch(21% 0.015 250);
  --st-component-diagramZone-surface2:oklch(19% 0.014 250);
}`;
const PROBES = `<svg width="2" height="2" aria-hidden="true"><rect id="probe-raised" width="1" height="1" fill="var(--st-semantic-surface-raised)"/><rect id="probe-hover" x="1" width="1" height="1" fill="var(--st-component-button-secondaryHoverBackground)"/></svg>`;

/** Promotion shared with the dossier renderer: `promoteFoldToggle` (foldToggle.ts). */

let rawSceneSvg = "";

function sceneMarkup(): string {
  const fixture = r7CategoryToneFixture({ folded: true });
  const { svg } = renderSceneSvg({
    document: fixture.document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: fixture.presentation,
    hints: fixture.hints,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    collapsed: fixture.defaultFolds,
    targetWidth: 1000,
  });
  rawSceneSvg = svg;
  return promoteFoldToggle(svg);
}

const measure = (page: Page) =>
  page.evaluate(() => {
    const toggle = document.querySelector('.st-diagramCard-toggle[role="button"]')!;
    const rects = [...toggle.querySelectorAll(":scope > rect")].map((rect) => {
      const style = getComputedStyle(rect);
      const box = rect.getBoundingClientRect();
      return { cls: rect.getAttribute("class") ?? "", fill: style.fill, stroke: style.stroke, rx: style.rx, w: box.width, h: box.height };
    });
    const probe = (id: string) => {
      const el = document.getElementById(id);
      return el ? getComputedStyle(el).fill : null;
    };
    return { rects, raised: probe("probe-raised"), hoverToken: probe("probe-hover"), focused: document.activeElement === toggle || toggle.contains(document.activeElement) };
  });

async function hoverAndMeasure(page: Page, file: string, dark: boolean) {
  await page.goto(`file://${file}`);
  await page.evaluate((isDark) => {
    if (isDark) document.documentElement.dataset.colorMode = "dark";
  }, dark);
  await page.waitForSelector('.st-diagramCard-toggle[role="button"]');
  const toggle = page.locator('.st-diagramCard-toggle[role="button"]').first();
  await toggle.scrollIntoViewIfNeeded();
  const rest = await measure(page);
  const box = await toggle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.waitForTimeout(300);
  const hover = await measure(page);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(150);
  // Keyboard focus: Tab until the toggle holds focus (bounded).
  for (let i = 0; i < 40; i++) {
    const state = await measure(page);
    if (state.focused) break;
    await page.keyboard.press("Tab");
  }
  await page.waitForTimeout(150);
  const focused = await measure(page);
  return { rest, hover, focused };
}

/** Read real painted pixels from a screenshot (BRIEF-BOUTON-3 item 1). */
async function samplePng(page: Page, png: Buffer, points: { x: number; y: number }[]) {
  return page.evaluate(async ({ b64, pts }) => {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("png decode failed"));
      img.src = `data:image/png;base64,${b64}`;
    });
    const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return pts.map((p) => {
      const d = ctx.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!, d[3]!];
    });
  }, { b64: png.toString("base64"), pts: points });
}

function expectButtonContract(result: Awaited<ReturnType<typeof hoverAndMeasure>>, dark: boolean) {
  const visible = (r: Awaited<ReturnType<typeof measure>>) => r.rects.find((rect) => rect.cls !== "hit")!;
  const hit = (r: Awaited<ReturnType<typeof measure>>) => r.rects.find((rect) => rect.cls === "hit")!;
  // Rest: transparent, no border. Touch target invisible and at least 44 px.
  expect(visible(result.rest).fill).toBe("rgba(0, 0, 0, 0)");
  expect(visible(result.rest).stroke).toBe("none");
  expect(hit(result.rest).fill).toBe("rgba(0, 0, 0, 0)");
  expect(hit(result.rest).w).toBeGreaterThanOrEqual(43.9);
  expect(hit(result.rest).h).toBeGreaterThanOrEqual(43.9);
  // Hover: the visible square takes the ghost-token grey, rounded, distinct
  // from the card ground; the hit rect stays transparent.
  expect(visible(result.hover).fill).not.toBe("rgba(0, 0, 0, 0)");
  if (result.hover.hoverToken !== null) expect(visible(result.hover).fill).toBe(result.hover.hoverToken);
  if (result.hover.raised !== null) expect(visible(result.hover).fill).not.toBe(result.hover.raised);
  expect(parseFloat(visible(result.hover).rx)).toBeGreaterThan(0);
  expect(hit(result.hover).fill).toBe("rgba(0, 0, 0, 0)");
  if (!dark) expect(visible(result.hover).fill).toBe("rgb(226, 232, 240)");
  // Focus: ring stroke on the visible square, never on the hit rect.
  expect(result.focused.focused).toBe(true);
  expect(visible(result.focused).stroke).not.toBe("none");
  expect(hit(result.focused).stroke).toBe("none");
}

describe("fold toggle hover (real Chromium)", () => {
  let browser: Browser;
  let dir: string;
  let legendSvg = "";
  let wideLegendSvg = "";
  let wideLegendScale = 0;
  const files: Record<string, string> = {};

  beforeAll(async () => {
    const foundation = await readFile(new URL("../../../tokens/src/foundation.ts", import.meta.url), "utf8");
    expect(foundation).toContain('"#e2e8f0"'); // slate 20: the literal ending the token chain
    dir = await mkdtemp(join(tmpdir(), "fold-toggle-"));
    const pageCss = await readFile(
      new URL("../../../decision-dossier/renderer/page.css", import.meta.url),
      "utf8",
    );
    const scene = sceneMarkup();
    const html = (body: string, extraCss = "") =>
      `<!doctype html><style>${LIGHT_TOKENS}${DARK_TOKENS}${extraCss}</style>${PROBES}${body}`;
    files.scene = join(dir, "scene.html");
    await writeFile(files.scene, html(`<div class="st-diagramSceneFigure">${scene}</div>`));
    files.sceneInert = join(dir, "scene-inert.svg");
    await writeFile(files.sceneInert, rawSceneSvg);
    files.dossier = join(dir, "dossier.html");
    await writeFile(
      files.dossier,
      html(
        `<div data-dossier-drawing data-variant="wide"><div class="st-diagramView-stage">${scene}</div></div>`,
        pageCss,
      ),
    );
    const plan = await planView(
      {
        cards: [
          { id: "frame", type: "grouping", title: "Frame", container: true },
          { id: "leaf", type: "node", title: "Leaf", parent: "frame" },
        ],
        links: [],
      },
      { title: "Raw", prefix: "raw-", notation: "simple", layout: "architecture", collapsed: ["frame"], locale: "en" },
    );
    files.raw = join(dir, "raw.html");
    await writeFile(files.raw, `<!doctype html><body style="margin:0;background:#fff">${serializeView(plan)}</body>`);

    // Exported card SVG for the pixel test: inert file and promoted (active) page.
    const cardResult = renderCardSvg({
      entityId: "card", title: "Title", body: ["Body"],
      toggle: { collapsed: true, label: "Expand" },
    }, defaultCardMeasure);
    expect(cardResult.kind).toBe("rendered");
    if (cardResult.kind !== "rendered") throw new Error("card fixture did not render");
    files.cardSvg = join(dir, "card.svg");
    await writeFile(files.cardSvg, cardResult.svg);
    files.cardStripped = join(dir, "card-stripped.svg");
    await writeFile(files.cardStripped, cardResult.svg.replace(/<style>[\s\S]*?<\/style>/g, ""));
    files.cardActive = join(dir, "card-active.html");
    await writeFile(files.cardActive, `<!doctype html><body style="margin:0;background:#fff">${promoteFoldToggle(cardResult.svg)}</body>`);

    // BPMN collapsed marker: no fold button painted, so no stylesheet at all.
    const bpmnFx = bpmnFixtures.find((f) => f.id === "fold-marker")!;
    const bpmnSvg = serializeView(await planView(bpmnFx.graph, {
      title: "Diagram", prefix: "a-", notation: "bpmn", layout: "workflow",
      ...(bpmnFx.collapsed ? { collapsed: bpmnFx.collapsed } : {}),
    }));
    expect(bpmnSvg).not.toContain("<style");
    expect(bpmnSvg).not.toContain("data-fold-button");
    files.bpmn = join(dir, "bpmn.html");
    await writeFile(files.bpmn, html(bpmnSvg));

    // Legend-wrapped drawing: fit must come from the drawing, not the wrapper.
    const legendPlan = await planView(gardenTypeKey("en"), {
      title: "G", prefix: "g-", layout: "architecture", notation: "archimate",
      typeKey: true, collapsed: ["garden"], containerWidth: 420,
    });
    legendSvg = serializeView(legendPlan);
    files.legend = join(dir, "legend.html");
    await writeFile(files.legend, html(`<div style="width:420px">${legendSvg}</div>`));

    // Legend wider than the capped drawing (B3 remaining case): the 560 px
    // type key exceeds plan.width * plan.maxDisplayScale, so the drawing is
    // really applied at the cap, not at width / plan.width.
    const smallGraph: Parameters<typeof planView>[0] = {
      cards: [
        { id: "frame", type: "facility", title: "Frame", container: true, marker: { kind: "archimate", name: "facility" } },
        { id: "leaf", type: "application-component", title: "Leaf", parent: "frame", marker: { kind: "archimate", name: "application-component" } },
        { id: "peer", type: "business-actor", title: "Peer", marker: { kind: "archimate", name: "business-actor" } },
      ],
      links: [{ id: "l", from: "peer", to: "leaf", type: "association", label: "Uses" }],
      legend: [{ label: "Daily monitoring", tone: "blue" }],
    };
    const wideLegendPlan = await planView(smallGraph, {
      title: "G", prefix: "g-", layout: "architecture", notation: "archimate",
      typeKey: true, collapsed: ["frame"], containerWidth: 900,
    });
    const keyWidth = Number(wideLegendPlan.legend!.root.attrs.width);
    expect(keyWidth).toBeGreaterThan(wideLegendPlan.width * wideLegendPlan.maxDisplayScale);
    wideLegendSvg = serializeView(wideLegendPlan);
    wideLegendScale = Math.min(keyWidth / wideLegendPlan.width, wideLegendPlan.maxDisplayScale);
    files.legendWide = join(dir, "legend-wide.html");
    await writeFile(files.legendWide, html(`<div style="width:900px">${wideLegendSvg}</div>`));

    // Live dossier stage at 390 px: shipped sheets (page.css + host.css) and
    // the real gestures zoom publisher (applied-scale.js, inlined).
    const hostCss = await readFile(new URL("../../contracts/host.css", import.meta.url), "utf8");
    const bpmnCss = await readFile(new URL("../../contracts/bpmn.css", import.meta.url), "utf8");
    const widePlan = await planView(gardenTypeKey("en"), {
      title: "G", prefix: "g-", layout: "architecture", notation: "archimate",
      collapsed: ["garden"], containerWidth: 1000,
    });
    const liveSvg = serializeView(widePlan).replace(/<style>[\s\S]*?<\/style>/, "");
    const appliedScaleJs = (await readFile(
      new URL("../../../decision-dossier/renderer/applied-scale.js", import.meta.url), "utf8",
    )).replace("export function", "function");
    files.dossier390 = join(dir, "dossier390.html");
    await writeFile(files.dossier390, html(
      `<div data-dossier-drawing data-variant="phone" style="width:390px"><div class="st-diagramView-stage">${liveSvg}</div></div>` +
      `<script>${appliedScaleJs}
const stageEl = document.querySelector(".st-diagramView-stage");
const drawingEl = stageEl.querySelector("svg");
window.syncZoom = () => { const applied = appliedDiagramScale(drawingEl); if (applied) stageEl.style.setProperty("--st-diagram-zoom", String(applied)); };
new ResizeObserver(window.syncZoom).observe(stageEl);
window.syncZoom();</script>`,
      pageCss + hostCss,
    ));

    // Real dossier page code (BRIEF-BOUTON-3 item 2): the initial frame comes
    // from the renderer's own drawingFrame(), and gestures.js (attachDrawings,
    // with its activate/replaceDrawing fold wiring) is bundled from source by
    // esbuild — only the Svelte runtime and the explore-only Svelte component
    // it imports are stubbed. Hover, focus, Enter and Space run that code.
    const { drawingFrame } = await import("../../../decision-dossier/renderer/drawing.js");
    const dossierFixture = r7CategoryToneFixture({ folded: false });
    const dossierVisual = {
      id: "real-dossier", kind: "diagram", title: "Real dossier",
      scene: dossierFixture.document, presentation: dossierFixture.presentation,
      hints: dossierFixture.hints, collapsed: [] as string[],
    };
    const realFrame = drawingFrame(dossierVisual, "real-dossier-wide", "en");
    expect(realFrame.containers.length).toBeGreaterThan(0);
    expect(realFrame.problems).toEqual([]);
    expect(realFrame.svg).toContain('role="button" tabindex="0" aria-expanded="true"');
    const esbuild = createRequire(import.meta.url)("esbuild") as {
      build: (options: Record<string, unknown>) => Promise<{ outputFiles: { text: string }[] }>;
    };
    const gesturesPath = fileURLToPath(new URL("../../../decision-dossier/renderer/gestures.js", import.meta.url));
    const bundle = await esbuild.build({
      stdin: {
        contents: `import { attachDrawings } from ${JSON.stringify(gesturesPath)};\nglobalThis.attachDrawings = attachDrawings;`,
        loader: "js", resolveDir: dirname(gesturesPath),
      },
      bundle: true, write: false, format: "iife", platform: "browser", target: "es2022",
      plugins: [{
        name: "fold-toggle-test-stubs",
        setup(build: {
          onResolve: (options: { filter: RegExp }, cb: () => { path: string; namespace: string }) => void;
          onLoad: (options: { filter: RegExp; namespace: string }, cb: (args: { path: string }) => { contents: string; loader: string }) => void;
        }) {
          build.onResolve({ filter: /^svelte$/ }, () => ({ path: "svelte-stub", namespace: "stub" }));
          build.onResolve({ filter: /\.svelte$/ }, () => ({ path: "component-stub", namespace: "stub" }));
          build.onLoad({ filter: /.*/, namespace: "stub" }, (args: { path: string }) => ({
            contents: args.path === "svelte-stub"
              ? "export const flushSync = (fn) => fn(); export const mount = () => {};"
              : "export default class {};",
            loader: "js",
          }));
        },
      }],
    });
    const bundleJs = bundle.outputFiles[0]!.text.replaceAll("</script", "<\\/script");
    const visualJson = JSON.stringify(dossierVisual).replaceAll("</script", "<\\/script");
    files.realDossier = join(dir, "real-dossier.html");
    await writeFile(files.realDossier, html(
      `<div data-dossier-drawing="real-dossier" data-variant="wide"` +
      ` data-containers='${JSON.stringify(realFrame.containers)}' data-collapsed='${JSON.stringify(realFrame.collapsed)}'>` +
      `<div class="st-diagramView-controls" role="group" aria-label="Zoom 100%"><span data-drawing-zoom aria-hidden="true">100%</span></div>` +
      `<div class="st-diagramView-stage" role="region" tabindex="0" aria-label="Interactive diagram">${realFrame.svg}</div>` +
      `<p hidden role="status" data-drawing-error>Fold refused</p></div>` +
      `<script>${bundleJs}</script>` +
      `<script>attachDrawings(document, { context: { visuals: [${visualJson}] }, questions: [], annexes: [] }, "en");</script>`,
      pageCss + hostCss,
    ));

    // Two SVGs on one page plus foreign host content reusing the toggle class.
    files.two = join(dir, "two.html");
    await writeFile(files.two, html(scene + bpmnSvg +
      `<div class="st-diagramCard-toggle" role="button" id="foreign"><svg width="60" height="30"><rect id="foreign-1" width="20" height="20" fill="red"/><rect id="foreign-hit" class="hit" x="10" y="10" width="5" height="5" fill="blue"/></svg></div>`));

    // Strict CSP live page: linked shipped stylesheets only, no <style>, no
    // style attributes in the drawing tree.
    await writeFile(join(dir, "tokens.css"), LIGHT_TOKENS);
    await writeFile(join(dir, "host.css"), hostCss);
    await writeFile(join(dir, "bpmn.css"), bpmnCss);
    const cspSvg = liveSvg.replace(/ style="--st-diagram-fit:[^"]*"/, "");
    files.csp = join(dir, "csp.html");
    await writeFile(files.csp, `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'">` +
      `<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="host.css">` +
      `<div class="st-diagramView"><div class="st-diagramView-stage">${cspSvg}</div></div>`);
    // CI shard jobs install no Playwright browser: they provide Chrome for
    // Testing through PAGES_TEST_CHROMIUM / CHROME_BIN (see verify.yml).
    // Fall back to the author's local cache, then Playwright's own download.
    const executablePath =
      process.env["PAGES_TEST_CHROMIUM"] || process.env["CHROME_BIN"] ||
      (existsSync(CHROME_CACHE) ? CHROME_CACHE : undefined);
    browser = await chromium.launch(executablePath ? { executablePath } : {});
  }, 120000);

  afterAll(async () => {
    await browser?.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("fills the visible square on hover in a raw standalone SVG", async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    try {
      expectButtonContract(await hoverAndMeasure(page, files.raw!, false), false);
    } finally {
      await page.close();
    }
  }, 120000);

  it("fills the visible square on hover in a scene page, light and dark", async () => {
    for (const dark of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
      try {
        expectButtonContract(await hoverAndMeasure(page, files.scene!, dark), dark);
      } finally {
        await page.close();
      }
    }
  }, 120000);

  it("fills the visible square on hover in a dossier drawing, light and dark", async () => {
    for (const dark of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
      try {
        expectButtonContract(await hoverAndMeasure(page, files.dossier!, dark), dark);
      } finally {
        await page.close();
      }
    }
  }, 120000);

  it("leaves BPMN collapsed markers square, outline-only and unstyled", async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    try {
      await page.goto(`file://${files.bpmn!}`);
      await page.waitForSelector('.st-diagramCard-toggle[data-toggle="true"]');
      const readMarker = () => page.evaluate(() => {
        const marker = document.querySelector<SVGGElement>('.st-diagramCard-toggle[data-toggle="true"]')!;
        const rect = marker.querySelector("rect")!;
        const cs = getComputedStyle(rect);
        return {
          rx: parseFloat(cs.rx) || 0, fill: cs.fill, stroke: cs.stroke, strokeWidth: cs.strokeWidth,
          hasFoldAttr: marker.hasAttribute("data-fold-button"),
          styleEls: marker.ownerSVGElement?.querySelectorAll("style").length ?? -1,
        };
      });
      const rest = await readMarker();
      expect(rest.rx).toBe(0);
      expect(rest.fill).toBe("rgba(0, 0, 0, 0)");
      expect(rest.stroke).not.toBe("none");
      expect(rest.hasFoldAttr).toBe(false);
      expect(rest.styleEls).toBe(0);
      const box = await page.locator('.st-diagramCard-toggle[data-toggle="true"]').first().boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await page.waitForTimeout(300);
      const hover = await readMarker();
      expect(hover.fill).toBe("rgba(0, 0, 0, 0)");
      expect(hover.rx).toBe(0);
      await page.locator('.st-diagramCard-toggle[data-toggle="true"]').first().focus();
      await page.waitForTimeout(150);
      const focused = await readMarker();
      expect(focused.stroke).toBe(rest.stroke);
      expect(focused.strokeWidth).toBe(rest.strokeWidth);
    } finally {
      await page.close();
    }
  }, 120000);

  it("keeps a 44 px target on a legend-wrapped drawing at its applied scale", async () => {
    expect(legendSvg.match(/--st-diagram-fit:/g)).toHaveLength(1);
    expect(/<svg[^>]*>/.exec(legendSvg)![0]).not.toContain("--st-diagram-fit");
    const fit = Number(/--st-diagram-fit:([\d.]+)/.exec(legendSvg)![1]);
    expect(fit).toBeGreaterThan(0);
    expect(fit).toBeLessThan(1);
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    try {
      await page.goto(`file://${files.legend!}`);
      await page.waitForSelector('.st-diagramCard-toggle[role="button"]');
      const m = await measure(page);
      const hit = m.rects.find((rect) => rect.cls === "hit")!;
      expect(hit.w).toBeGreaterThanOrEqual(43.9);
      expect(hit.h).toBeGreaterThanOrEqual(43.9);
    } finally {
      await page.close();
    }
  }, 120000);

  it("keeps a 44 px target when the legend is wider than the capped drawing", async () => {
    const fit = Number(/--st-diagram-fit:([\d.]+)/.exec(wideLegendSvg)![1]);
    expect(fit).toBeCloseTo(wideLegendScale, 12);
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    try {
      await page.goto(`file://${files.legendWide!}`);
      await page.waitForSelector('.st-diagramCard-toggle[role="button"]');
      const hit = (await measure(page)).rects.find((rect) => rect.cls === "hit")!;
      expect(hit.w).toBeGreaterThanOrEqual(43.9);
      expect(hit.h).toBeGreaterThanOrEqual(43.9);
    } finally {
      await page.close();
    }
  }, 120000);

  it("keeps a 44 px target in a 390 px dossier stage, at fit and after zoom", async () => {
    const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
    try {
      await page.goto(`file://${files.dossier390!}`);
      await page.waitForSelector('[data-fold-button]');
      const hitSize = () => page.evaluate(() => {
        const hit = document.querySelector("[data-fold-button] rect.hit")!;
        const r = hit.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      const atFit = await hitSize();
      expect(atFit.w).toBeGreaterThanOrEqual(43.9);
      expect(atFit.h).toBeGreaterThanOrEqual(43.9);
      // Zoom like gestures.setZoom: pin the stage width, then republish scale.
      await page.evaluate(() => {
        const stage = document.querySelector(".st-diagramView-stage")!;
        stage.setAttribute("style", `${stage.getAttribute("style") ?? ""};--st-view-width:780px`);
        (window as unknown as { syncZoom: () => void }).syncZoom();
      });
      await page.waitForTimeout(300);
      const zoomed = await hitSize();
      expect(zoomed.w).toBeGreaterThanOrEqual(43.9);
      expect(zoomed.h).toBeGreaterThanOrEqual(43.9);
    } finally {
      await page.close();
    }
  }, 120000);

  it("does not leak fold rules to a sibling BPMN svg or foreign host content", async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    try {
      await page.goto(`file://${files.two!}`);
      await page.waitForSelector('[data-fold-button]');
      const foreign = await page.evaluate(() => {
        const plain = document.getElementById("foreign-1")!;
        const hit = document.getElementById("foreign-hit")!;
        return {
          plainFill: getComputedStyle(plain).fill,
          hitFill: getComputedStyle(hit).fill,
          hitW: hit.getBoundingClientRect().width,
        };
      });
      expect(foreign.plainFill).toBe("rgb(255, 0, 0)");
      expect(foreign.hitFill).toBe("rgb(0, 0, 255)");
      expect(foreign.hitW).toBe(5);
      const marker = page.locator('.st-diagramCard-toggle[data-toggle="true"]:not([data-fold-button])').first();
      const mbox = await marker.boundingBox();
      expect(mbox).not.toBeNull();
      await page.mouse.move(mbox!.x + mbox!.width / 2, mbox!.y + mbox!.height / 2);
      await page.waitForTimeout(300);
      const markerState = await page.evaluate(() => {
        const el = document.querySelector('.st-diagramCard-toggle[data-toggle="true"]:not([data-fold-button])')!;
        const rect = el.querySelector("rect")!;
        const cs = getComputedStyle(rect);
        return { rx: parseFloat(cs.rx) || 0, fill: cs.fill };
      });
      expect(markerState.rx).toBe(0);
      expect(markerState.fill).toBe("rgba(0, 0, 0, 0)");
    } finally {
      await page.close();
    }
  }, 120000);

  it("paints nothing in the touch target of an exported SVG opened alone, inert and active", async () => {
    const geometry = (page: Page) => page.evaluate(() => {
      const svg = document.querySelector("svg")!;
      const toggle = document.querySelector(".st-diagramCard-toggle")!;
      const visible = toggle.querySelector(":scope > rect:not(.hit)")!;
      const hit = toggle.querySelector(":scope > rect.hit")!;
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
      return { svg: box(svg), visible: box(visible), hit: box(hit) };
    });
    const inside = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
      x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

    // Inert: the exported .svg file alone, no stylesheet beyond its own.
    const page = await browser.newPage({ viewport: { width: 700, height: 400 } });
    try {
      await page.goto(`file://${files.cardSvg!}`);
      // No width/height attributes: only the active-button CSS sizes the hit
      // rect, so inert it has no painted area and cannot overflow the card.
      await page.waitForSelector("rect.hit", { state: "attached" });
      const g = await geometry(page);
      const sample = { x: g.visible.x + g.visible.w + 4, y: g.visible.y + g.visible.h + 4 };
      expect(g.hit.w).toBe(0);
      expect(g.hit.h).toBe(0);
      expect(inside(g.visible, sample.x, sample.y)).toBe(false);
      const png = await page.locator("svg").screenshot();
      const [painted, background] = await samplePng(page, png, [
        { x: sample.x - g.svg.x, y: sample.y - g.svg.y },
        { x: 12, y: g.svg.h - 12 },
      ]);
      expect(painted).toEqual(background);
    } finally {
      await page.close();
    }

    // Active: same exported SVG promoted to a button and hovered.
    const active = await browser.newPage({ viewport: { width: 700, height: 400 } });
    try {
      await active.goto(`file://${files.cardActive!}`);
      await active.waitForSelector('.st-diagramCard-toggle[role="button"]');
      const toggle = active.locator('.st-diagramCard-toggle[role="button"]').first();
      const box = await toggle.boundingBox();
      expect(box).not.toBeNull();
      await active.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await active.waitForTimeout(300);
      const g = await geometry(active);
      const corner = { x: g.hit.x + 2, y: g.hit.y + 2 };
      const onVisible = { x: g.visible.x + 3, y: g.visible.y + 3 };
      expect(inside(g.hit, corner.x, corner.y)).toBe(true);
      expect(inside(g.visible, corner.x, corner.y)).toBe(false);
      expect(inside(g.visible, onVisible.x, onVisible.y)).toBe(true);
      const png = await active.locator("svg").screenshot();
      const [hitCorner, visibleHover, background] = await samplePng(active, png, [
        { x: corner.x - g.svg.x, y: corner.y - g.svg.y },
        { x: onVisible.x - g.svg.x, y: onVisible.y - g.svg.y },
        { x: 12, y: g.svg.h - 12 },
      ]);
      expect(hitCorner).toEqual(background);
      expect(visibleHover).not.toEqual(background);
    } finally {
      await active.close();
    }

    // No stylesheet at all (sanitizer stripped every <style>): the target's own
    // fill attribute alone must keep it invisible.
    const stripped = await browser.newPage({ viewport: { width: 700, height: 400 } });
    try {
      await stripped.goto(`file://${files.cardStripped!}`);
      await stripped.waitForSelector("rect.hit", { state: "attached" });
      const g = await geometry(stripped);
      const sample = { x: g.visible.x + g.visible.w + 4, y: g.visible.y + g.visible.h + 4 };
      expect(g.hit.w).toBe(0);
      expect(g.hit.h).toBe(0);
      expect(inside(g.visible, sample.x, sample.y)).toBe(false);
      const png = await stripped.locator("svg").screenshot();
      const [painted, background] = await samplePng(stripped, png, [
        { x: sample.x - g.svg.x, y: sample.y - g.svg.y },
        { x: 12, y: g.svg.h - 12 },
      ]);
      expect(painted).toEqual(background);
    } finally {
      await stripped.close();
    }

    // Inert standalone scene SVG: the mirrored pair around the toggle sits on
    // container background either way, so the painted pixels must match.
    // (The inert hit rect itself is zero-sized: see the card case above.)
    const scenePage = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    try {
      await scenePage.goto(`file://${files.sceneInert!}`);
      await scenePage.waitForSelector("rect.hit", { state: "attached" });
      const g = await geometry(scenePage);
      const inHit = { x: g.visible.x + g.visible.w + 4, y: g.visible.y + g.visible.h + 4 };
      const mirrored = { x: g.visible.x - 4, y: g.visible.y - 4 };
      expect(g.hit.w).toBe(0);
      expect(g.hit.h).toBe(0);
      expect(inside(g.visible, inHit.x, inHit.y)).toBe(false);
      expect(inside(g.hit, mirrored.x, mirrored.y)).toBe(false);
      const png = await scenePage.screenshot({
        clip: { x: g.svg.x, y: g.svg.y, width: g.svg.w, height: g.svg.h },
      });
      const [painted, background] = await samplePng(scenePage, png, [
        { x: inHit.x - g.svg.x, y: inHit.y - g.svg.y },
        { x: mirrored.x - g.svg.x, y: mirrored.y - g.svg.y },
      ]);
      expect(painted).toEqual(background);
    } finally {
      await scenePage.close();
    }
  }, 120000);

  it("works under strict style-src 'self' with linked shipped stylesheets only", async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors: string[] = [];
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
    page.on("pageerror", (err) => errors.push(String(err)));
    try {
      await page.goto(`file://${files.csp!}`);
      await page.waitForSelector('[data-fold-button]');
      // Live hosts publish the applied scale at runtime (CSSOM, not markup).
      await page.evaluate(() => {
        const stage = document.querySelector<HTMLDivElement>(".st-diagramView-stage")!;
        const svg = stage.querySelector("svg")!;
        const applied = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        stage.style.setProperty("--st-diagram-zoom", String(applied));
      });
      const tree = await page.evaluate(() => ({
        styleEls: document.querySelectorAll("style").length,
        toggleStyleAttr: document.querySelector("[data-fold-button]")!.getAttribute("style"),
      }));
      expect(tree.styleEls).toBe(0);
      expect(tree.toggleStyleAttr).toBeNull();
      const rest = await measure(page);
      const box = await page.locator('[data-fold-button]').first().boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await page.waitForTimeout(300);
      const hover = await measure(page);
      await page.locator('[data-fold-button]').first().focus();
      await page.waitForTimeout(150);
      const focused = await measure(page);
      expectButtonContract({ rest, hover, focused }, false);
      expect(errors.filter((e) => e.includes("Content Security Policy"))).toEqual([]);
    } finally {
      await page.close();
    }
  }, 120000);

  it("folds and unfolds by keyboard through the real dossier gestures code", async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    try {
      await page.goto(`file://${files.realDossier!}`);
      await page.waitForSelector('[data-dossier-drawing] [data-fold-button][role="button"]');
      const state = (occurrence?: string) => page.evaluate((wanted) => {
        const figure = document.querySelector("[data-dossier-drawing]")!;
        const scope = wanted
          ? figure.querySelector(`[data-scene-occurrence="${wanted}"]`)!
          : figure;
        const toggle = scope.querySelector<SVGGElement>('[data-fold-button][role="button"]')!;
        const visible = toggle.querySelector(":scope > rect:first-of-type")!;
        const cs = getComputedStyle(visible);
        const activeOccurrence = document.activeElement?.closest?.("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence");
        return {
          collapsed: JSON.parse(figure.getAttribute("data-collapsed") ?? "[]") as string[],
          containers: JSON.parse(figure.getAttribute("data-containers") ?? "[]") as string[],
          expanded: toggle.getAttribute("aria-expanded"),
          focused: document.activeElement === toggle,
          focusedOccurrence: activeOccurrence,
          cursor: getComputedStyle(toggle).cursor,
          fill: cs.fill,
          stroke: cs.stroke,
          refused: (figure.querySelector("[data-drawing-error]") as HTMLElement)?.hidden === false,
        };
      }, occurrence);
      const initial = await state();
      expect(initial.containers.length).toBeGreaterThan(0);
      expect(initial.collapsed).toEqual([]);
      expect(initial.expanded).toBe("true");
      expect(initial.cursor).toBe("pointer");

      // Hover through the bundled gestures page: visible square fills.
      const toggleBox = await page.locator('[data-fold-button][role="button"]').first().boundingBox();
      expect(toggleBox).not.toBeNull();
      await page.mouse.move(toggleBox!.x + toggleBox!.width / 2, toggleBox!.y + toggleBox!.height / 2);
      await page.waitForTimeout(300);
      const hovered = await state();
      expect(hovered.fill).not.toBe("rgba(0, 0, 0, 0)");

      // Keyboard focus by Tab, then the focus ring paints on the square.
      for (let i = 0; i < 40 && !(await state()).focused; i++) await page.keyboard.press("Tab");
      await page.waitForTimeout(150);
      const focused = await state();
      expect(focused.focused).toBe(true);
      expect(focused.stroke).not.toBe("none");
      const containerId = focused.focusedOccurrence!;
      expect(containerId).toBeTruthy();
      expect(focused.containers).toContain(containerId);

      // Enter folds the container through gestures.activate -> drawingFrame.
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      const folded = await state(containerId);
      expect(folded.refused).toBe(false);
      expect(folded.collapsed).toEqual([containerId]);
      expect(folded.expanded).toBe("false");
      expect(folded.focused).toBe(true);

      // Space unfolds it again.
      await page.keyboard.press(" ");
      await page.waitForTimeout(300);
      const unfolded = await state(containerId);
      expect(unfolded.refused).toBe(false);
      expect(unfolded.collapsed).toEqual([]);
      expect(unfolded.expanded).toBe("true");
      expect(unfolded.focused).toBe(true);
    } finally {
      await page.close();
    }
  }, 120000);
});
