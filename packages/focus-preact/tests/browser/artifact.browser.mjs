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
 *  - comment drafts stay in memory and export as JSON and YAML;
 *  - with JavaScript disabled, every row, every panel and every section is
 *    still visible;
 *  - no horizontal overflow at 360, 412 and 1440 CSS pixels, and the computed
 *    presentation is real (fonts, tag colours, table borders);
 *  - screenshots land in `scratchpad/previews/focus-f1/`.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..", "..");
const repoRoot = resolve(packageRoot, "..", "..");
const previewDir = resolve(repoRoot, "scratchpad", "previews", "focus-f1");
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
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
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
      bookmark: text(".focus-header__meta"),
    };
  });
  check(audit.scrollWidth <= audit.innerWidth + 1, `no horizontal overflow at ${width}px`, `${audit.scrollWidth} > ${audit.innerWidth}`);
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
  check(audit.bookmark.includes("sentropic.focus.preact@1.0.0"), "the snapshot line is rendered", audit.bookmark.slice(0, 60));
  return audit;
}

async function main() {
  const fileUrl = build();
  const browser = await puppeteer.connect({ browserURL: CDP });
  mkdirSync(previewDir, { recursive: true });

  const page = await browser.newPage();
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
  check(yaml.startsWith("format: focus-comments/v1"), "the YAML export starts with the format key", yaml.split("\n")[0]);
  check(yaml.includes("anchor: card-decision"), "the YAML export carries the anchor", yaml.slice(0, 120));
  const stored = await page.evaluate(() => Object.keys(window.localStorage).length + Object.keys(window.sessionStorage).length);
  check(stored === 0, "nothing was written to storage", String(stored));

  // Presentation audit at the three reference widths, with screenshots.
  for (const width of [360, 412, 1440]) {
    // Screenshots show the default state of the dossier: reload so an earlier
    // assertion cannot change what the owner is asked to look at.
    await page.setViewport({ width, height: 900, deviceScaleFactor: 2 });
    await page.goto(fileUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-focus-islands-ready") === "true", { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 150));
    await auditPresentation(page, width);
    const target = resolve(previewDir, `demo-${width}.png`);
    await page.screenshot({ path: target, fullPage: true });
    notes.push(`screenshot ${target}`);
  }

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
  await noJs.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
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
  await noJs.screenshot({ path: noJsShot, fullPage: true });
  notes.push(`screenshot ${noJsShot}`);
  await noJsClient.send("Emulation.setScriptExecutionDisabled", { value: false });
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
