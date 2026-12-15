#!/usr/bin/env node
/**
 * Browser check of the standalone artifact, on the Chromium already listening
 * on CDP 9333 (`/json/version`). Not a unit test: it opens the real file over
 * `file://` and asserts what a reader gets.
 *
 * CHECKED
 *  - the artifact opens from `file://` with zero CSP violations and zero
 *    network requests (the file load itself excluded);
 *  - DataTable sorting and filtering answer to a click, Tabs switching answers
 *    to a click, and the ARIA state moves with them;
 *  - a tampered instance whose relational CHECK is violated refuses the click
 *    and leaves the tab selection where it was (the projected checks are real);
 *  - comment drafts stay in memory and export as JSON and YAML;
 *  - with JavaScript disabled, every row, every panel and every section is
 *    still visible;
 *  - no element leaves the reader-visible viewport at 360, 390, 412 and 1440
 *    CSS pixels, and the computed presentation is real (fonts, tag colours,
 *    table borders);
 *  - the two status tags share one wrapping row instead of stacking;
 *  - the COMPUTED background and text colours follow `prefers-color-scheme`,
 *    and an explicit `data-theme` flips them the other way (r15: the export
 *    shipped the light block only, so both schemes rendered identical);
 *  - every screenshot covers its whole layout: a picture narrower than the page
 *    it was taken from is a cropped picture, which reads as a clipped title;
 *  - the artifact is re-rendered next to the pictures as `demo.html`, so the
 *    owner reviews the file that was actually measured;
 *  - screenshots land in `scratchpad/previews/focus-f1/`, or in
 *    `FOCUS_PREVIEW_DIR` when the lane runs from a worktree.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..", "..");
const repoRoot = resolve(packageRoot, "..", "..");
const previewDir = process.env.FOCUS_PREVIEW_DIR ?? resolve(repoRoot, "scratchpad", "previews", "focus-f1");
const artifactPath = resolve(packageRoot, ".focus-cache", "browser-check.html");
const CDP = process.env.FOCUS_CDP ?? "http://127.0.0.1:9333";

const failures = [];
const notes = [];

function check(condition, message, detail) {
  if (condition) {
    process.stdout.write(`ok   ${message}\n`);
    return true;
  }
  failures.push(detail === undefined ? message : `${message} (${detail})`);
  process.stdout.write(`FAIL ${message}${detail === undefined ? "" : ` (${detail})`}\n`);
  return false;
}

function build() {
  execFileSync(process.execPath, [resolve(packageRoot, "scripts", "build-standalone.mjs"), resolve(packageRoot, "fixtures", "dossier.demo.json"), "-o", artifactPath], {
    cwd: packageRoot,
    stdio: ["ignore", "pipe", "inherit"],
  });
  return pathToFileURL(artifactPath).href;
}

async function attach(page) {
  const violations = [];
  const requests = [];
  await page.evaluateOnNewDocument(() => {
    window.__focusViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__focusViolations.push({ directive: event.violatedDirective, uri: event.blockedURI, sample: event.sample });
    });
  });
  page.on("request", (request) => requests.push(request.url()));
  page.on("pageerror", (error) => violations.push({ directive: "pageerror", uri: String(error) }));
  return { violations, requests };
}

function isLocalOnly(url) {
  return url.startsWith("file://") || url.startsWith("data:") || url === "about:blank";
}

/**
 * The overflow oracle is TypeScript in `src/render/overflow.ts`, so the same
 * decision is unit-tested and flown here. esbuild turns it into one ES module
 * imported through a data URL: no build artifact to keep in sync.
 */
async function loadOracle() {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [resolve(packageRoot, "src", "render", "overflow.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
  });
  const code = result.outputFiles?.[0]?.text;
  if (code === undefined) throw new Error("esbuild produced no overflow oracle");
  return import(`data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`);
}

/** Every element's box, plus whether an ancestor is allowed to contain it. */
async function probeLayout(page) {
  return page.evaluate(() => {
    const label = (element) => {
      const parts = [];
      for (let node = element; node !== null && node.nodeType === 1 && parts.length < 4; node = node.parentElement) {
        let part = node.tagName.toLowerCase();
        if (node.id !== "") part += `#${node.id}`;
        else if (typeof node.className === "string" && node.className.trim() !== "") part += `.${node.className.trim().split(/\s+/).join(".")}`;
        parts.unshift(part);
      }
      return parts.join(" > ");
    };
    const probes = [];
    for (const element of document.querySelectorAll("body *")) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      let contained = false;
      for (let ancestor = element.parentElement; ancestor !== null && ancestor !== document.body; ancestor = ancestor.parentElement) {
        if (getComputedStyle(ancestor).overflowX !== "visible") {
          contained = true;
          break;
        }
      }
      probes.push({ path: label(element), left: rect.left, right: rect.right, contained });
    }
    return {
      // The reader's usable width: the viewport minus a classic scrollbar.
      viewport: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      probes,
    };
  });
}

/** CSS width of a PNG, read from its IHDR chunk. */
function pngWidthCss(path, deviceScaleFactor) {
  return readFileSync(path).readUInt32BE(16) / deviceScaleFactor;
}

function auditOverflow(oracle, layout, width, state) {
  check(
    layout.scrollWidth <= layout.viewport + 1,
    `the page does not scroll sideways at ${width}px ${state}`,
    `${layout.scrollWidth} > ${layout.viewport}`,
  );
  const report = oracle.overflowViolations(layout.probes, layout.viewport);
  check(
    report.violations.length === 0,
    `no element leaves the ${layout.viewport}px viewport at ${width}px ${state}`,
    report.violations.slice(0, 3).join(" | "),
  );
}

function auditCapture(oracle, target, requested, deviceScaleFactor, layout) {
  const picture = pngWidthCss(target, deviceScaleFactor);
  const violations = oracle.captureViolations({ requested, layout, picture });
  check(violations.length === 0, `the ${requested}px picture covers the layout it was taken from`, violations.join(" | "));
}

/** The two status tags: their boxes, their display, and how far they overlap. */
async function probeTags(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".focus-card__body > .st-tag")].map((tag) => {
      const rect = tag.getBoundingClientRect();
      return {
        text: (tag.textContent ?? "").trim(),
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        display: getComputedStyle(tag).display,
      };
    });
    const [first, second] = boxes;
    return {
      count: boxes.length,
      boxes,
      overlap: first === undefined || second === undefined ? null : Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top),
    };
  });
}

function auditTagRow(tags, width) {
  check(tags.count === 2, `both status tags are rendered at ${width}px`, String(tags.count));
  check(
    tags.boxes.every((box) => box.display === "inline-flex"),
    `the status tags stay inline at ${width}px`,
    tags.boxes.map((box) => box.display).join(","),
  );
  check(
    tags.overlap !== null && tags.overlap > 0,
    `the two status tags share one row at ${width}px`,
    tags.boxes.map((box) => `${Math.round(box.top)}→${Math.round(box.bottom)}`).join(" / "),
  );
  check(
    tags.boxes.length === 2 && tags.boxes[1].left >= tags.boxes[0].right,
    `the second tag follows the first instead of stacking, at ${width}px`,
    tags.boxes.map((box) => `${Math.round(box.left)}→${Math.round(box.right)}`).join(" / "),
  );
}

/**
 * The COMPUTED colours of the frame, plus their relative luminance.
 *
 * The stylesheet can carry a dark block and still lose the cascade, which is
 * exactly how the export shipped light-only: the assertion has to read what the
 * engine resolved, not what the CSS says. `oklch()` is what the Sent Tech dark
 * tokens resolve to, so the luminance is measured by painting one pixel and
 * reading it back instead of parsing a colour syntax.
 */
async function probeColours(page) {
  return page.evaluate(() => {
    const luminance = (colour) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d");
      context.fillStyle = "#000000";
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
      const channel = (value) => {
        const scaled = value / 255;
        return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
    };
    const html = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const card = document.querySelector(".st-card");
    return {
      scheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
      background: html.backgroundColor,
      text: body.color,
      cardBackground: card === null ? null : getComputedStyle(card).backgroundColor,
      backgroundLuminance: luminance(html.backgroundColor),
      textLuminance: luminance(body.color),
      colorScheme: html.colorScheme,
      override: document.documentElement.getAttribute("data-theme"),
    };
  });
}

/**
 * Colour schemes, and the explicit `data-theme` override.
 *
 * Runs on the CDP browser the rest of this file already uses: the media feature
 * is emulated through the same connection, never by launching a second
 * browser. Each pass reloads the artifact so the pictures show the default
 * state of the dossier and nothing an earlier assertion changed.
 */
async function auditColourSchemes(page, client, oracle, fileUrl) {
  const deviceScaleFactor = 2;
  const measured = {};
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const width of [1440, 390]) {
      await page.setViewport({ width, height: 900, deviceScaleFactor });
      await client.send("Emulation.setScrollbarsHidden", { hidden: true });
      await page.goto(fileUrl, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.getAttribute("data-focus-islands-ready") === "true", { timeout: 10_000 });
      await new Promise((r) => setTimeout(r, 150));

      const colours = await probeColours(page);
      check(colours.scheme === scheme, `the ${scheme} pass really renders in ${scheme} mode at ${width}px`, colours.scheme);
      check(colours.colorScheme === scheme, `color-scheme is ${scheme} at ${width}px`, colours.colorScheme);
      if (measured[scheme] === undefined) measured[scheme] = colours;

      auditTagRow(await probeTags(page), width);
      const layout = await probeLayout(page);
      auditOverflow(oracle, layout, width, `in ${scheme} mode`);

      const target = resolve(previewDir, `demo-${width}-${scheme}.png`);
      await page.screenshot({ path: target, fullPage: true });
      auditCapture(oracle, target, width, deviceScaleFactor, layout.viewport);
      await client.send("Emulation.setScrollbarsHidden", { hidden: false });
      notes.push(`screenshot ${target}`);
    }
  }

  const { light, dark } = measured;
  check(light.background !== dark.background, "the computed background follows prefers-color-scheme", `${light.background} vs ${dark.background}`);
  check(light.text !== dark.text, "the computed text colour follows prefers-color-scheme", `${light.text} vs ${dark.text}`);
  check(
    dark.backgroundLuminance < light.backgroundLuminance,
    "the dark scheme paints a darker background",
    `${dark.backgroundLuminance.toFixed(3)} < ${light.backgroundLuminance.toFixed(3)}`,
  );
  check(
    dark.textLuminance > dark.backgroundLuminance && light.textLuminance < light.backgroundLuminance,
    "each scheme keeps the text on the other side of its background",
    `light ${light.textLuminance.toFixed(3)} text / ${light.backgroundLuminance.toFixed(3)} background, dark ${dark.textLuminance.toFixed(3)} text / ${dark.backgroundLuminance.toFixed(3)} background`,
  );
  check(light.cardBackground !== dark.cardBackground, "the cards are rethemed in both schemes", `${light.cardBackground} vs ${dark.cardBackground}`);

  // The explicit override wins against the opposite OS preference, both ways.
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  const forcedLight = await probeColours(page);
  check(
    forcedLight.background === light.background && forcedLight.text === light.text,
    "data-theme=light wins over a dark OS",
    `${forcedLight.background} / ${forcedLight.text}`,
  );
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const forcedDark = await probeColours(page);
  check(
    forcedDark.background === dark.background && forcedDark.text === dark.text,
    "data-theme=dark wins over a light OS",
    `${forcedDark.background} / ${forcedDark.text}`,
  );
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  await page.emulateMediaFeatures([]);
}

async function readState(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll(".st-dataTable tbody tr")];
    return {
      ready: document.documentElement.getAttribute("data-focus-islands-ready"),
      islands: document.querySelectorAll("[data-focus-island]").length,
      hydrated: document.querySelectorAll("[data-focus-hydrated]").length,
      runtimeErrors: [...document.querySelectorAll("[data-focus-runtime-error]")].map((element) => element.getAttribute("data-focus-runtime-error")),
      rows: rows.length,
      firstCells: rows.map((row) => row.querySelector("td")?.textContent?.trim() ?? ""),
      panels: [...document.querySelectorAll('[role="tabpanel"]')].map((panel) => ({
        id: panel.id,
        hidden: panel.hasAttribute("hidden"),
        text: panel.textContent?.trim().slice(0, 40) ?? "",
      })),
      selected: [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.getAttribute("aria-selected")),
      ariaSort: [...document.querySelectorAll(".st-dataTable th")].map((cell) => cell.getAttribute("aria-sort")),
      violations: window.__focusViolations ?? [],
    };
  });
}

/**
 * A tampered artifact: one Tabs instance with three labels and two panels.
 *
 * WHY THIS IS THE NEGATIVE CONTROL FOR P2-A
 * The instance's own state stays valid (`active: 0`), so hydration succeeds; the
 * only thing wrong is a RELATIONAL fact — the label list and the panel slot have
 * different lengths, and index 2 is outside the panels. Those are exactly the
 * `checks` the client projection must carry. A build that ships them refuses the
 * click and the selection does not move; a build that dropped them applies it.
 */
const TABS_LABELS = "&quot;labels&quot;:[&quot;Conformité&quot;,&quot;Performance&quot;]";
const TABS_LABELS_THREE = "&quot;labels&quot;:[&quot;Conformité&quot;,&quot;Performance&quot;,&quot;Budget&quot;]";

function tamperTabs(html) {
  const parts = html.split(TABS_LABELS);
  if (parts.length !== 2) throw new Error(`expected exactly one Tabs label array in the artifact, found ${parts.length - 1}`);
  return parts.join(TABS_LABELS_THREE);
}

async function auditProjectedChecks(browser, html) {
  const tamperedPath = resolve(packageRoot, ".focus-cache", "browser-check-checks.html");
  writeFileSync(tamperedPath, tamperTabs(html), "utf8");
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(tamperedPath).href, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelectorAll('[role="tab"]').length === 3, { timeout: 10_000 });
  const before = await readState(page);
  check(before.selected.length === 3, "the tampered instance offers a third tab label", String(before.selected.length));
  const third = await page.evaluateHandle(() => [...document.querySelectorAll('[role="tab"]')][2]);
  await third.asElement().click();
  await new Promise((resolveWaiter) => setTimeout(resolveWaiter, 120));
  const after = await readState(page);
  check(after.selected.join(",") === "true,false,false", "a violated check leaves the tab selection unchanged", after.selected.join(","));
  check(after.runtimeErrors.includes("CHECK_FAILED"), "the refusal names CHECK_FAILED", after.runtimeErrors.join(","));
  check(after.panels.filter((panel) => !panel.hidden).length === 1, "no panel is revealed by a refused tab change", JSON.stringify(after.panels.map((panel) => panel.hidden)));
  await page.close();
}

async function auditPresentation(page, width) {
  const audit = await page.evaluate(() => {
    const text = (selector) => document.querySelector(selector)?.textContent?.trim() ?? "";
    const style = (selector) => {
      const element = document.querySelector(selector);
      return element === null ? null : getComputedStyle(element);
    };
    const tag = style(".st-tag");
    const tile = style(".st-tile");
    const table = style(".st-dataTable");
    const title = style(".focus-header__title");
    const card = style(".st-card");
    return {
      titleSize: title === null ? 0 : Number.parseFloat(title.fontSize),
      titleFamily: title === null ? "" : title.fontFamily,
      tagBackground: tag === null ? "" : tag.backgroundColor,
      tagRadius: tag === null ? "" : tag.borderRadius,
      tileBackground: tile === null ? "" : tile.backgroundColor,
      cardBorder: card === null ? "" : `${card.borderTopWidth} ${card.borderTopStyle}`,
      tableBorderSpacing: table === null ? "" : table.borderCollapse,
      headerBorder: (() => {
        const header = document.querySelector(".st-dataTable th");
        return header === null ? "" : getComputedStyle(header).borderBottomWidth;
      })(),
      lastColumnAlign: (() => {
        const cells = [...document.querySelectorAll(".st-dataTable thead th")];
        const last = cells[cells.length - 1];
        return last === undefined ? "" : getComputedStyle(last).textAlign;
      })(),
      firstColumnAlign: (() => {
        const first = document.querySelector(".st-dataTable thead th");
        return first === null ? "" : getComputedStyle(first).textAlign;
      })(),
      firstRowText: text(".st-dataTable tbody tr .st-cell__content"),
      tabCount: document.querySelectorAll('[role="tab"]').length,
      panelCount: document.querySelectorAll('[role="tabpanel"]').length,
      commentButtons: document.querySelectorAll("[data-focus-comment-add]").length,
      provenance: text(".focus-provenance__line"),
      provenanceOpen: document.querySelector(".focus-provenance")?.hasAttribute("open") ?? true,
      headerText: text(".focus-header"),
    };
  });
  check(audit.titleSize >= 20, `title is a real heading at ${width}px`, `${audit.titleSize}px`);
  check(audit.titleFamily !== "", "title inherits the theme font family", audit.titleFamily);
  check(audit.tagBackground !== "rgba(0, 0, 0, 0)", "tags have a painted background", audit.tagBackground);
  check(audit.tagRadius !== "0px", "tags are rounded", audit.tagRadius);
  check(audit.tileBackground !== "rgba(0, 0, 0, 0)", "tiles have a painted background", audit.tileBackground);
  check(audit.cardBorder.endsWith("solid"), "cards have a border", audit.cardBorder);
  check(audit.headerBorder !== "" && audit.headerBorder !== "0px", "the table header is ruled", audit.headerBorder);
  // The DS base rule outranks its own --end modifier; the Focus layer restates it.
  check(audit.lastColumnAlign === "end", "the numeric columns are end-aligned", audit.lastColumnAlign);
  check(audit.firstColumnAlign === "start", "the label column stays start-aligned", audit.firstColumnAlign);
  check(audit.tabCount === 2 && audit.panelCount === 2, "two tabs and two panels", `${audit.tabCount}/${audit.panelCount}`);
  check(audit.commentButtons === 1, "the comment panel is wired", String(audit.commentButtons));
  check(audit.provenance.includes("sentropic.focus.preact@1.0.0"), "the provenance names the snapshot", audit.provenance.slice(0, 60));
  check(audit.provenance.includes("sha256:"), "the provenance carries the snapshot digest", audit.provenance.slice(-24));
  check(!audit.provenanceOpen, "provenance starts collapsed");
  check(!audit.headerText.includes("sha256:"), "the header no longer carries the digest line", audit.headerText.slice(0, 60));
  return audit;
}

async function main() {
  const fileUrl = build();
  const browser = await puppeteer.connect({ browserURL: CDP });
  mkdirSync(previewDir, { recursive: true });
  // The file the pictures were taken from, next to the pictures: the owner
  // reviews the artifact that was measured, not a rebuild of it.
  writeFileSync(resolve(previewDir, "demo.html"), readFileSync(artifactPath, "utf8"), "utf8");
  notes.push(`artifact ${resolve(previewDir, "demo.html")}`);

  const page = await browser.newPage();
  const client = await page.createCDPSession();
  const { violations, requests } = await attach(page);
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  await page.goto(fileUrl, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.getAttribute("data-focus-islands-ready") === "true", { timeout: 10_000 });

  let state = await readState(page);
  check(state.islands === 2 && state.hydrated === 2, "both islands hydrated", `${state.hydrated}/${state.islands}`);
  check(state.runtimeErrors.length === 0, "no runtime refusal", state.runtimeErrors.join(","));
  check(state.rows === 4, "the static table has four rows", String(state.rows));
  check(state.panels.length === 2, "both panels are in the DOM after hydration", String(state.panels.length));
  check(state.panels.filter((panel) => !panel.hidden).length === 1, "one panel is visible after hydration", JSON.stringify(state.panels.map((panel) => panel.hidden)));
  check(state.selected.join(",") === "true,false", "the first tab is selected", state.selected.join(","));

  // Sorting: click the first column header, twice, and watch the order flip.
  const before = state.firstCells;
  check(before[0] === "HTML autonome", "the initial order is the pinned ascending sort", before.join(","));
  await page.click(".st-dataTable th .st-dataTable__sortBtn");
  await new Promise((r) => setTimeout(r, 120));
  state = await readState(page);
  const first = state.firstCells;
  check(first[0] === "Site statique", "one click sorts descending", first.join(","));
  check(state.ariaSort[0] === "descending", "aria-sort follows the descending sort", state.ariaSort.join(","));
  await page.click(".st-dataTable th .st-dataTable__sortBtn");
  await new Promise((r) => setTimeout(r, 120));
  state = await readState(page);
  const second = state.firstCells;
  check(second[0] === "HTML autonome", "a second click sorts ascending again", second.join(","));
  check(state.ariaSort[0] === "ascending", "aria-sort follows the ascending sort", state.ariaSort.join(","));
  check(first.join("|") !== second.join("|"), "sorting changes the row order", `${first.join(",")} -> ${second.join(",")}`);

  // Filtering: a query that matches nothing, then a query that matches one row.
  await page.type(".focus-datatable__input", "pdf");
  await new Promise((r) => setTimeout(r, 120));
  const filtered = await readState(page);
  check(filtered.rows === 1, "filtering narrows the table", String(filtered.rows));
  check(
    (await page.$eval(".focus-datatable__count", (element) => element.textContent ?? "")).includes("/ 4"),
    "the row counter reports the unfiltered total",
  );
  await page.$eval(".focus-datatable__input", (element) => {
    element.value = "";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await new Promise((r) => setTimeout(r, 120));
  check((await readState(page)).rows === 4, "clearing the filter restores every row");

  // Tabs: switch to the second evidence panel.
  const tabs = await page.$$('[role="tab"]');
  await tabs[1].click();
  await new Promise((r) => setTimeout(r, 120));
  state = await readState(page);
  check(state.selected.join(",") === "false,true", "the second tab becomes selected", state.selected.join(","));
  check(state.panels[0].hidden && !state.panels[1].hidden, "the second panel replaces the first", JSON.stringify(state.panels.map((panel) => panel.hidden)));

  // The projected checks are the ones the runtime evaluates (review P2-A).
  await auditProjectedChecks(browser, readFileSync(artifactPath, "utf8"));

  // Comment drafts: memory only, exported on demand.
  await page.type("[data-focus-comment-body]", "Vérifier la mention du plafond de taille.");
  await page.click("[data-focus-comment-add]");
  await new Promise((r) => setTimeout(r, 80));
  const draftCount = await page.$$eval("[data-focus-comment-seq]", (items) => items.length);
  check(draftCount === 1, "a draft is stored in memory", String(draftCount));
  await page.click('[data-focus-comment-export="json"]');
  await new Promise((r) => setTimeout(r, 80));
  const json = await page.$eval("[data-focus-comment-output]", (element) => element.textContent ?? "");
  let parsedJson = null;
  try {
    parsedJson = JSON.parse(json);
  } catch {
    parsedJson = null;
  }
  check(parsedJson !== null && parsedJson.count === 1, "the JSON export parses and carries one draft", json.slice(0, 40));
  check(parsedJson !== null && parsedJson.drafts[0].anchor === "card-decision", "the draft is anchored", parsedJson === null ? "" : String(parsedJson.drafts[0].anchor));
  await page.click('[data-focus-comment-export="yaml"]');
  await new Promise((r) => setTimeout(r, 80));
  const yaml = await page.$eval("[data-focus-comment-output]", (element) => element.textContent ?? "");
  // Every string is quoted and escaped (review P2-9), keys included.
  check(yaml.startsWith('"format": "focus-comments/v1"'), "the YAML export starts with the quoted format key", yaml.split("\n")[0]);
  check(yaml.includes('"anchor": "card-decision"'), "the YAML export carries the quoted anchor", yaml.slice(0, 120));
  const stored = await page.evaluate(() => Object.keys(window.localStorage).length + Object.keys(window.sessionStorage).length);
  check(stored === 0, "nothing was written to storage", String(stored));

  // Presentation audit at the three reference widths, with screenshots.
  const oracle = await loadOracle();
  const deviceScaleFactor = 2;
  for (const width of [360, 412, 1440]) {
    // Screenshots show the default state of the dossier: reload so an earlier
    // assertion cannot change what the owner is asked to look at.
    await page.setViewport({ width, height: 900, deviceScaleFactor });
    await page.goto(fileUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-focus-islands-ready") === "true", { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 150));
    await auditPresentation(page, width);

    // Ordinary reader: a classic scrollbar takes 15 CSS px off the viewport.
    // This is the narrowest the layout ever gets, so it is audited first.
    auditOverflow(oracle, await probeLayout(page), width, "behind a scrollbar");

    // Capture state. A classic scrollbar disappears during a full-page capture,
    // so the engine reflows the page to `width` and then crops the picture at
    // `width - 15`: every full-width box loses its right edge. Hiding the bar
    // makes layout width, viewport width and picture width the same number.
    await client.send("Emulation.setScrollbarsHidden", { hidden: true });
    await page.goto(fileUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-focus-islands-ready") === "true", { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 150));
    const captureLayout = await probeLayout(page);
    auditOverflow(oracle, captureLayout, width, "at the capture width");
    const target = resolve(previewDir, `demo-${width}.png`);
    await page.screenshot({ path: target, fullPage: true });
    auditCapture(oracle, target, width, deviceScaleFactor, captureLayout.viewport);
    await client.send("Emulation.setScrollbarsHidden", { hidden: false });
    notes.push(`screenshot ${target}`);
  }

  // Colour schemes: the two reference widths, light and dark, with the four
  // pictures the owner reviews. Runs on the same CDP browser.
  await auditColourSchemes(page, client, oracle, fileUrl);

  // Network and CSP: everything above ran against the file, nothing was fetched.
  const external = requests.filter((url) => !isLocalOnly(url));
  check(external.length === 0, "no network request", external.slice(0, 3).join(", "));
  const collected = await page.evaluate(() => window.__focusViolations ?? []);
  check(collected.length === 0 && violations.length === 0, "no CSP violation", JSON.stringify(collected.slice(0, 2)) + JSON.stringify(violations.slice(0, 2)));

  // JavaScript disabled: the document must still be complete.
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
  const noJs = await browser.newPage();
  const noJsClient = await noJs.createCDPSession();
  await noJsClient.send("Emulation.setScriptExecutionDisabled", { value: true });
  await noJsClient.send("Emulation.setScrollbarsHidden", { hidden: true });
  await noJs.setViewport({ width: 1440, height: 1000, deviceScaleFactor: deviceScaleFactor });
  await noJs.goto(fileUrl, { waitUntil: "load" });
  const inert = await noJs.evaluate(() => ({
    rows: document.querySelectorAll(".st-dataTable tbody tr").length,
    panels: [...document.querySelectorAll('[role="tabpanel"]')].filter((panel) => !panel.hasAttribute("hidden")).length,
    hiddenPanels: document.querySelectorAll('[role="tabpanel"][hidden]').length,
    sections: document.querySelectorAll("[data-focus-anchor]").length,
    cards: [...document.querySelectorAll(".st-card")].map((card) => card.textContent?.trim().slice(0, 20) ?? ""),
    tags: document.querySelectorAll(".st-tag").length,
    tiles: document.querySelectorAll(".st-tile").length,
    readyAttribute: document.documentElement.getAttribute("data-focus-islands-ready"),
    text: document.body.innerText,
  }));
  check(inert.rows === 4, "every table row is visible without JavaScript", String(inert.rows));
  check(inert.panels === 2 && inert.hiddenPanels === 0, "every tab panel is visible without JavaScript", `${inert.panels} visible / ${inert.hiddenPanels} hidden`);
  check(inert.sections >= 10, "every anchor is rendered without JavaScript", String(inert.sections));
  check(inert.cards.length === 3, "every card is visible without JavaScript", String(inert.cards.length));
  check(inert.tags === 2 && inert.tiles === 3, "tags and tiles are rendered without JavaScript", `${inert.tags}/${inert.tiles}`);
  check(inert.readyAttribute === null, "no runtime marker without JavaScript", String(inert.readyAttribute));
  for (const needle of ["Décision demandée", "Conformité", "Comparaison des options d'export", "Risque modéré", "Couverture des contrats"]) {
    check(inert.text.includes(needle), `the inert document shows "${needle}"`);
  }
  const noJsShot = resolve(previewDir, "demo-nojs-1440.png");
  const inertLayout = await probeLayout(noJs);
  auditOverflow(oracle, inertLayout, 1440, "with JavaScript disabled");
  await noJs.screenshot({ path: noJsShot, fullPage: true });
  auditCapture(oracle, noJsShot, 1440, deviceScaleFactor, inertLayout.viewport);
  notes.push(`screenshot ${noJsShot}`);
  await noJsClient.send("Emulation.setScriptExecutionDisabled", { value: false });
  await noJsClient.send("Emulation.setScrollbarsHidden", { hidden: false });
  await noJs.close();

  // Keep the size report next to the screenshots: the owner reads sizes, not gates.
  const sizes = execFileSync(process.execPath, [resolve(packageRoot, "scripts", "build-standalone.mjs"), resolve(packageRoot, "fixtures", "dossier.demo.json"), "-o", artifactPath], {
    cwd: packageRoot,
    encoding: "utf8",
  });
  writeFileSync(resolve(previewDir, "sizes.txt"), `${sizes}`, "utf8");
  process.stdout.write(`\n${sizes}\n`);
  process.stdout.write(notes.map((note) => `${note}\n`).join(""));

  await page.close();
  browser.disconnect();

  if (failures.length > 0) {
    process.stderr.write(`\n${failures.length} browser check(s) failed:\n${failures.map((failure) => `  - ${failure}`).join("\n")}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write("\nall browser checks passed\n");
}

await main();
