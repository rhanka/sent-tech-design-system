/**
 * Accessible-name witness of the Search field (PR 447, review r2 P2-1).
 *
 * WHAT IT PROVES
 * The clear button used to be a child of the field's <label>. A <button> nested
 * in a <label> contributes its accessible name to the label's text alternative,
 * so the input was announced as "Search invoices Clear search" as soon as the
 * field carried text — a Chromium reproduction the review filed. The port now
 * renders the button as a SIBLING of the label and lays it over the field box
 * with the port-only rules of src/styles.css. This check reads the input's
 * COMPUTED accessible name from a real Chromium (CDP 9333) before and after
 * typing, and asserts:
 *
 *   - the name is "Search invoices" both times;
 *   - the button is not inside the label (the structural witness: this is the
 *     assertion the old markup fails, whatever the tree says);
 *   - the button keeps the button role and its own label, "Clear search";
 *   - the port-only layout holds: the button sits inside the field box,
 *     vertically centred on it, and the input reserves its width.
 *
 * WHAT IT DOES NOT COVER
 * Screen readers themselves. Only the accessibility tree Chromium builds is
 * read, which is the tree every one of them consumes.
 *
 * The Chromium is the one already listening on CDP 9333 (the owner's long-lived
 * headless browser): this script opens ONE about:blank target on it, drives it
 * over the page-level protocol and closes it again. It never launches a second
 * browser and never touches the existing pages.
 *
 * Run with:  npm run test:browser:a11y   (from packages/components-preact)
 * Env:       CHROME_BIN (used only when nothing listens on 9333),
 *            SMOKE_CDP_PORT (default 9333)
 */
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PageSession,
  buildFixture,
  ensureBrowser,
  serve,
  withThemeStylesheet,
} from "./lib/harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = resolve(HERE, "..", "..");
const REPO_ROOT = resolve(PACKAGE_DIR, "..", "..");
const FIXTURES = join(HERE, "fixtures");
const THEME_CSS = join(REPO_ROOT, "packages", "themes", "css", "sent-tech.css");
const PORT = Number(process.env.SMOKE_CDP_PORT ?? 9333);

const INPUT = "#invoice-search";
const GROUP = ".st-search";
const CLEAR = ".st-search__clear";
const EXPECTED_NAME = "Search invoices";

const failures = [];
function fail(label, detail = "") {
  failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
}
function ok(label) {
  console.log(`ok ${label}`);
}
function expectEqual(label, actual, expected) {
  if (actual === expected) ok(`${label}: ${JSON.stringify(actual)}`);
  else fail(label, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function expectTrue(label, condition, detail) {
  if (condition) ok(label);
  else fail(label, detail);
}

function needBuild() {
  for (const file of ["dist/index.js", "dist/styles.css"]) {
    if (!existsSync(join(PACKAGE_DIR, file))) {
      throw new Error(`packages/components-preact/${file} is missing: run \`npm run build\` first.`);
    }
  }
  if (!existsSync(THEME_CSS)) {
    throw new Error("packages/themes/css/sent-tech.css is missing: it is a checked-in build output.");
  }
}

// --- page driving ----------------------------------------------------------

async function navigate(page, url) {
  await page.send("Page.navigate", { url });
  const deadline = Date.now() + 30000;
  for (;;) {
    // The document is briefly absent while the navigation commits, so a failed
    // probe means "not ready yet", not "this page cannot be measured".
    let ready = false;
    try {
      ready = (await page.evaluate('document.documentElement?.dataset.ready === "1"')) === true;
    } catch {
      ready = false;
    }
    if (ready) return;
    if (Date.now() > deadline) throw new Error(`page never became ready: ${url}`);
    await new Promise((done) => setTimeout(done, 50));
  }
}

async function waitInPage(page, expression, label) {
  const deadline = Date.now() + 5000;
  for (;;) {
    if ((await page.evaluate(expression)) === true) return;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

/**
 * The accessibility node of one element, read from the browser's own tree:
 * `DOM.querySelector` gives the node, `Accessibility.getPartialAXTree` the
 * computed name and role. The entry whose `backendDOMNodeId` matches the queried
 * node is the element itself; the rest of the array holds its ancestors.
 */
async function accessibilityNode(page, selector) {
  const document = await page.send("DOM.getDocument", { depth: 0 });
  const { nodeId } = await page.send("DOM.querySelector", { nodeId: document.root.nodeId, selector });
  if (!nodeId) throw new Error(`no element for ${selector}`);
  const described = await page.send("DOM.describeNode", { nodeId });
  const { nodes } = await page.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
  const node = nodes.find((candidate) => candidate.backendDOMNodeId === described.node.backendNodeId) ?? nodes[0];
  return {
    name: node?.name?.value ?? null,
    role: node?.role?.value ?? null,
    ignored: node?.ignored === true,
  };
}

async function main() {
  needBuild();
  const work = mkdtempSync(join(tmpdir(), "pr447-search-a11y-"));

  let chrome;
  let server;
  let page;
  try {
    console.log("building the search fixture");
    const build = await buildFixture({
      fixturesDir: FIXTURES,
      name: "search",
      outDir: join(work, "search"),
    });
    withThemeStylesheet(build, THEME_CSS);

    const listening = await serve({ "": build });
    server = listening.server;
    const url = `http://127.0.0.1:${listening.port}/`;

    chrome = await ensureBrowser({ port: PORT, work });
    page = await PageSession.open(PORT);
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 1024,
      height: 768,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await navigate(page, url);
    await page.evaluate("document.fonts.ready.then(() => true)", { awaitPromise: true });
    ok("rendered the built Search with its published stylesheet");

    // 1. Before typing: the label names the input, nothing else does.
    const empty = await accessibilityNode(page, INPUT);
    expectEqual("input role", empty.role, "searchbox");
    expectEqual("accessible name of the empty field", empty.name, EXPECTED_NAME);
    expectTrue(
      "no clear button while the field is empty",
      (await page.evaluate(`document.querySelector("${CLEAR}") === null`)) === true,
    );

    // 2. Type, as a user would: the controlled field then offers the clear button.
    await page.evaluate(`document.querySelector("${INPUT}").focus()`);
    await page.send("Input.insertText", { text: "facture" });
    await waitInPage(page, `document.querySelector("${CLEAR}") !== null`, "the clear button");
    expectTrue(
      "the typed text reached the controlled field",
      (await page.evaluate(`document.querySelector("${INPUT}").value`)) === "facture",
    );

    // 3. After typing: the name is UNCHANGED. This is the review's defect.
    const filled = await accessibilityNode(page, INPUT);
    expectEqual("accessible name of the filled field", filled.name, EXPECTED_NAME);
    const clear = await accessibilityNode(page, CLEAR);
    expectEqual("clear button role", clear.role, "button");
    expectEqual("clear button accessible name", clear.name, "Clear search");

    // 4. The structural witness: the old markup nested the button in the label,
    //    which is what made its name part of the input's. It no longer is.
    const nesting = await page.evaluate(`(() => {
      const label = document.querySelector("${GROUP}")?.closest("label") ?? null;
      const button = document.querySelector("${CLEAR}");
      return {
        hasLabel: label !== null,
        labelContainsButton: label !== null && button !== null ? label.contains(button) : null,
        fieldContainsButton: button !== null ? button.closest(".st-field") !== null : false,
      };
    })()`);
    expectEqual("the field box still sits in a label", nesting.hasLabel, true);
    expectEqual("the clear button is outside the label", nesting.labelContainsButton, false);
    expectEqual("the clear button is still inside the field wrapper", nesting.fieldContainsButton, true);

    // 5. The port-only layout: the button lies inside the box, vertically
    //    centred on it, and the input reserves the width it occupies.
    const geometry = await page.evaluate(`(() => {
      const box = document.querySelector("${GROUP}").getBoundingClientRect();
      const button = document.querySelector("${CLEAR}").getBoundingClientRect();
      const input = document.querySelector("${INPUT}");
      const rect = input.getBoundingClientRect();
      const padding = Number.parseFloat(getComputedStyle(input).paddingInlineEnd);
      return {
        box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, height: box.height },
        button: { left: button.left, right: button.right, top: button.top, bottom: button.bottom, width: button.width, height: button.height },
        textEnd: rect.right - padding,
      };
    })()`);
    expectTrue(
      "the clear button is inside the field box",
      geometry.button.left >= geometry.box.left && geometry.button.right <= geometry.box.right,
      `button ${geometry.button.left}..${geometry.button.right} vs box ${geometry.box.left}..${geometry.box.right}`,
    );
    expectTrue(
      "the clear button keeps the 24 px glyph box of the Svelte baseline",
      Math.abs(geometry.button.width - 24) <= 0.5 && Math.abs(geometry.button.height - 24) <= 0.5,
      `${geometry.button.width}x${geometry.button.height}`,
    );
    const centreOffset = Math.abs(
      (geometry.button.top + geometry.button.bottom) / 2 - (geometry.box.top + geometry.box.bottom) / 2,
    );
    expectTrue(
      "the clear button is vertically centred on the field box",
      centreOffset <= 1,
      `centre offset ${centreOffset.toFixed(2)} px`,
    );
    expectTrue(
      "the input reserves the width of the clear button",
      geometry.textEnd <= geometry.button.left + 0.5,
      `text ends at ${geometry.textEnd.toFixed(2)}, button starts at ${geometry.button.left.toFixed(2)}`,
    );
    expectTrue(
      "the clear button sits at the right edge of the box",
      geometry.box.right - geometry.button.right <= 8,
      `${(geometry.box.right - geometry.button.right).toFixed(2)} px from the edge`,
    );

    // 6. Negative control: the same field with the clear button INSIDE the label,
    //    which is the markup the review measured. Chromium must announce both
    //    names there; a check that cannot fail would prove nothing.
    await navigate(page, `${url}?legacy=1`);
    const legacy = await accessibilityNode(page, "#legacy-search");
    expectEqual(
      "negative control: a nested clear button pollutes the field name",
      legacy.name,
      `${EXPECTED_NAME} Clear search`,
    );

    if (page.exceptions.length > 0) fail("page", page.exceptions.join(" | "));
    if (failures.length > 0) {
      console.error(`FAILED Search accessible name: ${failures.length} difference(s)`);
      process.exitCode = 1;
    } else {
      console.log(`Search accessible name passed: "${EXPECTED_NAME}" before and after typing`);
    }
  } finally {
    try { if (page !== undefined) await page.close(); } catch { /* already closed */ }
    try { if (chrome !== undefined) chrome.kill("SIGKILL"); } catch { /* already dead */ }
    try { if (server !== undefined) server.close(); } catch { /* already closed */ }
    if (process.env.KEEP_PR447_WORK !== "1") rmSync(work, { recursive: true, force: true });
  }
}

await main();
