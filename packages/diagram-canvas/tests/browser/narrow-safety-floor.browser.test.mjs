#!/usr/bin/env node
/**
 * PR #441 lot L6a browser witness (safety floor):
 * Over all 16 combinations (sentropic-tools, archimate@2, cluster-mesh,
 * process@1 × 360/390 × Svelte/Vue), FAILS on any clipped ink or any painted
 * text under 10 CSS px, or zoom clamped at 0.30. Also verifies 1440 px desktop
 * stays byte-identical (target = null and zooms unchanged).
 *
 * Usage:
 *   CHROME_BIN=/path/to/chromium node packages/diagram-canvas/tests/browser/narrow-safety-floor.browser.test.mjs [outJson]
 *   CDP=http://127.0.0.1:9333 node packages/diagram-canvas/tests/browser/narrow-safety-floor.browser.test.mjs [outJson]
 *
 * Port 9222 is never used.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CDP = process.env.CDP ?? (process.env.CHROME_BIN ? undefined : "http://127.0.0.1:9333");
if (CDP !== undefined && CDP.includes(":9222")) {
  throw new Error("port 9222 is forbidden; use CDP 9333 only");
}
const outJson = process.argv[2];

const SCENES = ["sentropic-tools", "archimate@2", "governance-flow", "process@1"];
/**
 * L6d: the website's own four scenes, assembled the way the site assembles them
 * (see `narrow-safety-floor-scenes.ts`). Reported in their own table.
 */
const SITE_SCENES = ["site:cluster-mesh-federation", "site:ds-archimate", "site:h2a-workflow", "site:sentropic-tools"];
const HOSTS = [
  { name: "svelte", page: "narrow-safety-floor.html" },
  { name: "vue", page: "narrow-safety-floor-vue.html" },
];
const WIDTHS = [360, 390];
const HEIGHT = 844;
const DESKTOP = { width: 1440, height: 900 };
const DESKTOP_EXPECTED_ZOOMS = {
  "sentropic-tools": { svelte: 0.397, vue: 0.397 },
  "archimate@2": { svelte: 0.8, vue: 0.62 },
  "governance-flow": { svelte: 0.3, vue: 0.3 },
  "process@1": { svelte: 1, vue: 1 },
  // L6d: the website's four scenes, pinned on their first desktop run.
  "site:cluster-mesh-federation": { svelte: 0.62, vue: 0.62 },
  "site:ds-archimate": { svelte: 0.8, vue: 0.62 },
  "site:h2a-workflow": { svelte: 1, vue: 1 },
  "site:sentropic-tools": { svelte: 0.397, vue: 0.397 },
};
/** L6d: two phone screens a scene may paint (owner target, reported per row). */
const HEIGHT_BUDGET = { "site:cluster-mesh-federation": 1280, "site:ds-archimate": 1280, "site:h2a-workflow": 1280, "site:sentropic-tools": 1280, "governance-flow": 3000 };

const server = await createServer({
  configFile: false,
  envDir: false,
  root: ROOT,
  tsconfig: "tsconfig.base.json",
  plugins: [svelte(), vue()],
  optimizeDeps: { noDiscovery: true, include: ["svelte", "svelte/internal/client", "@lucide/svelte", "vue"] },
  server: { host: "127.0.0.1", port: 0, watch: null },
});
await server.listen();
const port = server.httpServer.address().port;

function readFigure() {
  const figure = document.querySelector("figure.st-diagramSceneFigure");
  if (figure === null) return null;
  const zoom = Number(figure.getAttribute("data-zoom"));
  const viewport = figure.querySelector(".st-diagramSceneFigure-viewport");
  const frame = viewport.getBoundingClientRect();
  const paints = (element) => {
    if (element.closest("defs,[hidden],[data-flow-hit],[data-flow-node]") !== null) return false;
    for (let node = element; node !== null && node !== figure; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
    }
    return true;
  };
  const texts = [];
  for (const element of figure.querySelectorAll(
    "[data-scene-label],.st-diagramCard-title,.st-diagramCard-subtitle,.st-diagramCard-kicker,"
    + ".st-diagramCard-line,.st-diagramCard-detail,.st-diagramCard-footerLine,.st-diagramZone-title,"
    + ".st-diagramCardHeader-title,.st-diagramSceneFigure-flowBadge,.st-diagramSceneFigure-legendTitle,"
    + ".st-diagramSceneFigure-legendLabel,svg text",
  )) {
    if (!paints(element)) continue;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const px = Number.parseFloat(getComputedStyle(element).fontSize) * zoom;
    if (!Number.isFinite(px)) continue;
    texts.push({ px, cls: (element.getAttribute("class") ?? element.tagName).slice(0, 44) });
  }
  const painted = [...figure.querySelectorAll("[data-scene-occurrence],[data-scene-label],[data-flow-badge],[data-scene-legend]")]
    .filter(paints)
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  const left = Math.min(...painted.map((box) => box.left));
  const right = Math.max(...painted.map((box) => box.right));
  const top = Math.min(...painted.map((box) => box.top));
  const bottom = Math.max(...painted.map((box) => box.bottom));
  texts.sort((a, b) => a.px - b.px);
  const extent = figure.querySelector(".st-diagramSceneFigure-extent");
  // PR #441 L6c (design §2): text quality, not just text size.
  //
  // `sourceTitles` is what the presentation authored, exposed by the entry page;
  // every rendered title/header line is compared against those words. A rendered
  // token that is not a source word but *is* inside one is a word the painter
  // split (« Composan | ts »): the floor said nothing about it, this does.
  const sourceTitles = window.safetyFloorTitles ?? {};
  const ownTitleLines = (root) => [...root.querySelectorAll(".st-diagramCard-title")]
    .filter((node) => node.closest("[data-scene-occurrence]") === root)
    .map((node) => (node.textContent ?? "").trim())
    .filter((text) => text !== "");
  const brokenWords = [];
  const zoneEllipsis = [];
  const zoneLinesOverBudget = [];
  for (const holder of figure.querySelectorAll("[data-scene-occurrence]")) {
    const lines = ownTitleLines(holder);
    if (lines.length === 0) continue;
    const id = holder.getAttribute("data-scene-occurrence");
    const source = sourceTitles[id];
    const isZone = holder.querySelector(".st-diagramZone-pos") !== null;
    if (isZone) {
      for (const line of lines) if (line.includes("…")) zoneEllipsis.push(`${id}: ${line}`);
      if (lines.length > 2) zoneLinesOverBudget.push(`${id}: ${lines.length}`);
    }
    if (typeof source !== "string") continue;
    // The design system breaks at spaces *and* at its separators (`·/_.-`,
    // `HEADER_WORD_TOKENS`); a rendered token must be a whole run of those
    // tokens — never a fragment of one.
    const tokens = source.match(/[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu) ?? [];
    const words = new Set();
    for (let start = 0; start < tokens.length; start += 1) {
      let joined = "";
      for (let end = start; end < tokens.length; end += 1) {
        joined += tokens[end];
        words.add(joined);
      }
    }
    for (const line of lines) {
      for (const token of line.split(/\s+/u).filter(Boolean)) {
        const clean = token.replace(/…$/u, "");
        if (clean === "" || words.has(clean)) continue;
        if (source.includes(clean)) brokenWords.push(`${id}: "${clean}" of "${source}"`);
      }
    }
  }
  const labels = [...figure.querySelectorAll("[data-scene-label]")].map((node) => {
    const spans = [...node.querySelectorAll("span")].map((span) => (span.textContent ?? "").trim()).filter(Boolean);
    return {
      id: node.getAttribute("data-scene-label"),
      lines: spans.length,
      text: (node.textContent ?? "").trim(),
      title: node.getAttribute("title") ?? node.getAttribute("aria-label"),
    };
  });
  return {
    zoom,
    layoutTarget: figure.getAttribute("data-layout-target"),
    frameWidth: frame.width,
    frameHeight: frame.height,
    ink: { left: left - frame.left, right: right - frame.left },
    painted: { width: right - left, height: bottom - top, ratio: (bottom - top) / (right - left) },
    scrollWidth: viewport.scrollWidth,
    clientWidth: viewport.clientWidth,
    textMin: texts.length === 0 ? null : Math.round(texts[0].px * 100) / 100,
    textMax: texts.length === 0 ? null : Math.round(texts[texts.length - 1].px * 100) / 100,
    smallest: texts.slice(0, 3).map((entry) => `${entry.cls}@${entry.px.toFixed(1)}`),
    world: extent === null ? null : { width: extent.style.width, height: extent.style.height },
    svg: {
      paths: [...figure.querySelectorAll("[data-scene-edge]")].map((el) => ({
        id: el.getAttribute("data-scene-edge"),
        tag: el.tagName.toLowerCase(),
        d: el.getAttribute("d"),
        points: el.getAttribute("points"),
        mode: el.getAttribute("data-connector-mode"),
        arrowhead: el.getAttribute("data-edge-arrowhead"),
        emphasis: el.getAttribute("data-edge-emphasis"),
        strokeStyle: el.getAttribute("data-edge-stroke"),
        tip: el.getAttribute("data-edge-tip"),
        pullback: el.getAttribute("data-edge-pullback"),
        dash: el.getAttribute("stroke-dasharray"),
      })),
      heads: [...figure.querySelectorAll('[data-connector-part="head"]')].map((el) => ({
        id: el.getAttribute("data-head-for"),
        d: el.getAttribute("d"),
        emphasis: el.getAttribute("data-edge-emphasis"),
      })),
      flowArrows: [...figure.querySelectorAll("[data-flow-arrow]")].map((el) => ({
        id: el.getAttribute("data-flow-arrow"),
        d: el.getAttribute("d"),
        transform: el.getAttribute("transform"),
      })),
      leaders: [...figure.querySelectorAll("[data-scene-leader]")].map((el) => ({
        id: el.getAttribute("data-scene-leader"),
        tag: el.tagName.toLowerCase(),
        d: el.getAttribute("d"),
        points: el.getAttribute("points"),
      })),
      archimate: [...figure.querySelectorAll("[data-archimate-live-edge]")].map((el) => ({
        id: el.getAttribute("data-archimate-live-edge"),
        html: el.innerHTML,
      })),
    },
    // r7 P3: `svg.leaders` reads the `data-scene-leader` attribute, which the
    // Svelte/Vue renderers stamp on a classic leader *only in portrait*
    // (`data-scene-leader={portrait ? … : undefined}`), so on its own it cannot
    // tell "no leader at 1440" from "leaders without the attribute". Count the
    // leader *shapes* too — the `-edge` lines of the connector layer that are
    // neither a route nor a head — and require the attribute to cover them:
    // measured 0/0 on all 16 desktop records (no label leaves its route at
    // 1440) and 4/4, 1/1, 2/2 … in portrait, both hosts. A desktop leader that
    // appears without the attribute fails the invariant instead of vanishing
    // from the record; stamping it would change the serialized SVG and needs a
    // baseline recapture with a fresh `provenance.capturedFrom`.
    leaderShapeCount: [...figure.querySelectorAll(
      "g[data-scene-connectors] path.st-diagramSceneFigure-edge, g[data-scene-connectors] polyline.st-diagramSceneFigure-edge",
    )].filter((el) => el.getAttribute("data-scene-edge") === null
      && el.getAttribute("data-connector-part") === null
      && el.closest("[data-archimate-live-edge]") === null).length,
    textQuality: {
      brokenWords,
      zoneEllipsis,
      zoneLinesOverBudget,
      labelCount: labels.length,
      labelsOverTwoLines: labels.filter((label) => label.lines > 2).map((label) => `${label.id}: ${label.lines}`),
      labelsWithoutTooltip: labels.filter((label) => label.title === null).map((label) => label.id),
    },
  };
}

const records = [];
/** L6d owner height targets, reported: they never mask an L6a hard failure. */
const budgetsMissed = [];
let failures = 0;
let skips = 0;
const check = (ok, label, detail) => {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail === undefined ? "" : ` — ${detail}`}`);
};
const skip = (label, reason) => {
  skips += 1;
  console.log(`SKIP ${label} — ${reason}`);
};

async function measure(host, scene, viewport) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  try {
    await page.setViewport({ ...viewport, deviceScaleFactor: 1, isMobile: viewport.width < 800, hasTouch: viewport.width < 800 });
    const url = `http://127.0.0.1:${port}/packages/diagram-canvas/tests/browser/${host.page}?scene=${encodeURIComponent(scene)}`;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      errors.length = 0;
      await page.goto(url, { timeout: 60_000 });
      try {
        await page.waitForFunction(() => {
          const figure = document.querySelector("figure.st-diagramSceneFigure");
          return figure !== null && !figure.hasAttribute("data-scene-layout-pending")
            && figure.querySelector("[data-scene-occurrence],[data-segment]") !== null;
        }, { timeout: 15_000 });
        break;
      } catch (waitError) {
        const transientNet = errors.some((e) => e.includes("ERR_NETWORK_CHANGED"));
        if (transientNet && attempt < 2) continue;
        throw new Error(`timeout waiting for ${host.name} ${scene} @${viewport.width} (errors: ${errors.join(" | ") || "none"}): ${waitError instanceof Error ? waitError.message : String(waitError)}`);
      }
    }
    await page.evaluate(() => document.fonts.ready);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await page.waitForFunction(() => {
      const figure = document.querySelector("figure.st-diagramSceneFigure");
      return figure !== null && !figure.hasAttribute("data-scene-layout-pending")
        && figure.querySelector('[aria-busy="true"]') === null;
    }, { timeout: 15_000 });
    const painted = await page.evaluate(readFigure);
    return { painted, errors };
  } finally {
    await page.close();
  }
}

let browser;
let profile;
try {
  if (CDP === undefined) {
    profile = mkdtempSync(path.join(tmpdir(), "narrow-safety-floor-chrome-profile-"));
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_BIN,
      userDataDir: profile,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
  } else {
    browser = await puppeteer.connect({ browserURL: CDP, defaultViewport: null });
  }
  for (const [section, scenes] of [["ds", SCENES], ["site", SITE_SCENES]]) {
    console.log(`\n== ${section} scenes (360 / 390, Svelte + Vue) ==`);
    for (const host of HOSTS) {
      for (const scene of scenes) {
        for (const width of WIDTHS) {
          const { painted, errors } = await measure(host, scene, { width, height: HEIGHT });
          const record = { kind: "narrow", section, host: host.name, scene, width, height: HEIGHT, painted, errors };
          records.push(record);
          const label = `${host.name.padEnd(6)} ${scene.padEnd(26)} @${width}`;
          if (painted === null) {
            check(false, label, "no figure");
            continue;
          }
          const budget = HEIGHT_BUDGET[scene];
          console.log(
            `${label} zoom=${painted.zoom} target=${painted.layoutTarget} `
            + `painted=${painted.painted.width.toFixed(0)}x${painted.painted.height.toFixed(0)} H/W=${painted.painted.ratio.toFixed(2)} `
            + `budget=${budget === undefined ? "n/a" : painted.painted.height <= budget ? "ok" : `MISS(${budget})`} `
            + `text=${painted.textMin}/${painted.textMax} ink=${painted.ink.left.toFixed(1)}..${painted.ink.right.toFixed(1)} `
            + `scroll=${painted.scrollWidth}/${painted.clientWidth} smallest=${painted.smallest.join(",")}`,
          );
          check(painted.layoutTarget === "narrow", `${label} narrow layout`, String(painted.layoutTarget));
          check(painted.zoom > 0.30 + 1e-6, `${label} zoom above 0.30 floor`, String(painted.zoom));
          check(painted.textMin !== null && painted.textMin >= 10 - 1e-6, `${label} text >= 10 CSS px`, String(painted.textMin));
          check(painted.ink.left >= -0.5, `${label} ink left in frame`, painted.ink.left.toFixed(2));
          check(painted.ink.right <= painted.frameWidth + 0.5, `${label} ink right in frame`, `${painted.ink.right.toFixed(2)} / ${painted.frameWidth}`);
          check(painted.scrollWidth <= painted.clientWidth + 1, `${label} no horizontal overflow`, `${painted.scrollWidth}/${painted.clientWidth}`);
          check(errors.length === 0, `${label} no page errors`, errors.slice(0, 2).join(" | "));
          // PR #441 L6c: the three text-quality rules, measured on the paint.
          const quality = painted.textQuality;
          check(quality.brokenWords.length === 0, `${label} no word broken across lines`, quality.brokenWords.slice(0, 3).join(" | "));
          check(quality.zoneEllipsis.length === 0, `${label} no ellipsis in zone headers`, quality.zoneEllipsis.slice(0, 3).join(" | "));
          check(quality.zoneLinesOverBudget.length === 0, `${label} zone headers on <= 2 lines`, quality.zoneLinesOverBudget.slice(0, 3).join(" | "));
          check(quality.labelsOverTwoLines.length === 0, `${label} link labels on <= 2 lines`, quality.labelsOverTwoLines.slice(0, 3).join(" | "));
          check(quality.labelsWithoutTooltip.length === 0, `${label} link labels carry their full text`, quality.labelsWithoutTooltip.slice(0, 3).join(" | "));
          check(
            painted.svg.leaders.length === painted.leaderShapeCount,
            `${label} every leader shape is attributed`,
            `${painted.svg.leaders.length}/${painted.leaderShapeCount}`,
          );
          if (painted.painted.height > budget) {
            console.log(`MISS ${label} painted height ${painted.painted.height.toFixed(0)} > owner target ${budget}`);
            budgetsMissed.push(`${host.name}/${scene}@${width}=${painted.painted.height.toFixed(0)}/${budget}`);
          }
        }
      }
    }
  }

  console.log("\n== desktop 1440 (byte-identical) ==");
  const desktopBasePath = fileURLToPath(new URL("./narrow-safety-floor-desktop-base.json", import.meta.url));
  const desktopBase = JSON.parse(readFileSync(desktopBasePath, "utf8"));
  // r7 P3: the baseline names the commit it was captured from, and both halves
  // of that claim are checked here instead of trusted.
  //
  // 1. `payloadSha256` is the digest of everything in the file but the
  //    provenance block, so the 16 frozen hashes cannot be edited under an
  //    unchanged stamp.
  // 2. The payload committed at `capturedFrom` is byte-identical to the payload
  //    now, so the file is unchanged since that commit — the release of the
  //    baseline is a recorded code state, not "whatever HEAD happened to
  //    paint". A recapture must therefore bump `capturedFrom` in the diff.
  //
  // A depth-1 clone cannot see the commit; that is reported as an explicit
  // SKIP with a reason rather than passed.
  const desktopBasePayload = Object.fromEntries(Object.entries(desktopBase).filter(([key]) => key !== "provenance"));
  const desktopBaseSha = createHash("sha256").update(JSON.stringify(desktopBasePayload)).digest("hex");
  const provenance = desktopBase.provenance;
  const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }).trim();
  check(
    typeof provenance?.capturedFrom === "string" && /^[0-9a-f]{40}$/.test(provenance.capturedFrom),
    "baseline records the commit it was captured from",
    String(provenance?.capturedFrom),
  );
  check(
    provenance?.payloadSha256 === desktopBaseSha,
    "baseline payload unchanged since it was stamped",
    `${desktopBaseSha.slice(0, 12)} vs ${String(provenance?.payloadSha256).slice(0, 12)}`,
  );
  let capturedCommit = null;
  try {
    capturedCommit = git("rev-parse", "--verify", `${String(provenance?.capturedFrom)}^{commit}`);
  } catch {
    capturedCommit = null;
  }
  if (capturedCommit === null) {
    const isShallow = git("rev-parse", "--is-shallow-repository") === "true";
    if (isShallow) {
      skip(
        "baseline provenance history check",
        `shallow clone missing ${String(provenance?.capturedFrom)} (fetch full history to verify it)`,
      );
    } else {
      check(
        false,
        "baseline provenance needs the captured commit in history",
        `missing ${String(provenance?.capturedFrom)}`,
      );
    }
  } else {
    check(capturedCommit === provenance.capturedFrom, "baseline provenance commit resolves", capturedCommit);
    let ancestor = true;
    try {
      git("merge-base", "--is-ancestor", capturedCommit, "HEAD");
    } catch {
      ancestor = false;
    }
    check(ancestor, "baseline provenance commit is in this history", provenance.capturedFrom);
    const committed = JSON.parse(git("show", `${capturedCommit}:${path.relative(ROOT, desktopBasePath)}`));
    const committedPayload = JSON.stringify(Object.fromEntries(Object.entries(committed).filter(([key]) => key !== "provenance")));
    check(
      committedPayload === JSON.stringify(desktopBasePayload),
      "baseline file unchanged since the commit it was captured from",
      provenance.capturedFrom,
    );
  }
  for (const scene of [...SCENES, ...SITE_SCENES]) {
    for (const host of HOSTS) {
      const { painted, errors } = await measure(host, scene, DESKTOP);
      const record = { kind: "desktop", host: host.name, scene, width: DESKTOP.width, height: DESKTOP.height, painted, errors };
      records.push(record);
      const label = `desktop ${host.name.padEnd(6)} ${scene.padEnd(26)} @1440`;
      const expectedZoom = DESKTOP_EXPECTED_ZOOMS[scene]?.[host.name];
      check(painted !== null && painted.layoutTarget === null, `${label} target is null`, String(painted?.layoutTarget));
      if (expectedZoom === undefined) {
        console.log(`TODO ${label} zoom=${painted?.zoom} (pin DESKTOP_EXPECTED_ZOOMS for the site scenes)`);
      } else {
        check(painted !== null && Math.abs(painted.zoom - expectedZoom) < 1e-6, `${label} zoom unchanged`, `${painted?.zoom} (expected ${expectedZoom})`);
      }
      const baseKey = `${host.name}:${scene}`;
      // Commit 4c349df8c aligned Vue's global styles.css `.st-diagramSceneFigure-edgeLabel`
      // with DiagramSceneFigureBase.vue and Svelte so `--st-diagram-overview-edge-label-size`
      // applies instead of falling back to 18px; at 1440 zoom=0.30 (`governance-flow`),
      // Vue now matches origin/main Svelte rather than origin/main Vue's stale CSS cascade.
      const expectedKey = baseKey === "vue:governance-flow" ? "svelte:governance-flow" : baseKey;
      const baseEntry = desktopBase[expectedKey];
      const actualSvg = painted === null ? "" : JSON.stringify(painted.svg);
      const expectedSvg = baseEntry === undefined ? "" : JSON.stringify(baseEntry.svg);
      const actualSha = createHash("sha256").update(actualSvg).digest("hex");
      const svgMatch = baseEntry !== undefined && actualSha === baseEntry.sha256 && actualSvg === expectedSvg;
      check(
        svgMatch,
        `${label} serialized SVG (paths and heads) matches base`,
        svgMatch ? actualSha.slice(0, 12) : `${actualSha.slice(0, 12)} != ${baseEntry?.sha256?.slice(0, 12) ?? "missing"}`,
      );
      check(errors.length === 0, `${label} no page errors`, errors.slice(0, 2).join(" | "));
      // r7 P3: the 16 `leaders` arrays are empty because the 1440 paint has no
      // leader geometry — every desktop label sits on its own route, and the
      // descriptor selector finds the leaders wherever they exist (4/4, 1/1,
      // 2/2 … in portrait, both hosts). The attribute-vs-shape invariant keeps
      // that statement honest: a leader painted here without
      // `data-scene-leader` fails instead of being recorded as nothing.
      check(
        painted !== null && painted.svg.leaders.length === painted.leaderShapeCount,
        `${label} every leader shape is attributed`,
        `${painted?.svg.leaders.length}/${painted?.leaderShapeCount}`,
      );
    }
  }
} finally {
  if (browser !== undefined) {
    if (CDP === undefined) await browser.close();
    else await browser.disconnect();
  }
  if (profile !== undefined) rmSync(profile, { recursive: true, force: true });
  await server.close();
}

if (outJson !== undefined) {
  mkdirSync(path.dirname(outJson), { recursive: true });
  writeFileSync(outJson, `${JSON.stringify(records, null, 2)}\n`);
}
console.log(`\n${records.length} records, ${failures} failures${skips > 0 ? `, ${skips} skipped` : ""}`);
if (budgetsMissed.length > 0) {
  console.log(`owner height targets missed (${budgetsMissed.length}): ${budgetsMissed.join(", ")}`);
}
process.exitCode = failures === 0 ? 0 : 1;
