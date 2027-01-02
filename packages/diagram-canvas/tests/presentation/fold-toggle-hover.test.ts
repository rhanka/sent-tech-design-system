import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { planView, serializeView } from "../../src/views/index.js";
import { r7CategoryToneFixture } from "../../test-support/r7CategoryToneFixture.js";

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

/** Same promotion the dossier renderer and live hosts apply to engine glyphs. */
function promote(svg: string): string {
  return svg.replace(
    /(data-toggle="true"[^>]*?data-collapsed="(true|false)"[^>]+) aria-hidden="true">/g,
    (_, attributes: string, collapsed: string) =>
      attributes + ` role="button" tabindex="0" aria-expanded="${collapsed === "false"}">`,
  );
}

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
  return promote(svg);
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
    const executablePath =
      process.env["PAGES_TEST_CHROMIUM"] ?? (existsSync(CHROME_CACHE) ? CHROME_CACHE : undefined);
    browser = await chromium.launch(executablePath ? { executablePath } : {});
  }, 120000);

  afterAll(async () => {
    await browser?.close();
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
});
