/**
 * Visual-parity witness of the two Preact screens (PR 447, review r1 P1-2).
 *
 * WHAT IT PROVES
 * The Preact release shipped the DOM of ListReportPage and ObjectPage with no
 * stylesheet, so a consumer received unstyled pages. Both screens now carry the
 * Svelte baseline CSS (packages/components-preact/src/styles.css, composed by
 * scripts/build-styles.mjs, published as ./styles.css). This check renders the
 * two screens from the BUILT Preact package and from the Svelte baseline source
 * in one Chromium (CDP port 9333), at 1440 and 412 CSS px, and compares
 *   - the geometry of the key layout boxes (2 px tolerance) and
 *   - the computed style of those boxes (font size, padding, background),
 * then writes a PNG of every render for the human preview.
 *
 * WHY THE NEGATIVE CONTROL
 * A geometry check that passes is only worth something if it can fail: the same
 * Preact build is served a second time WITHOUT ./styles.css, and the check
 * asserts that this bare render diverges from the Svelte baseline on several
 * keys. That is the difference between proving parity and proving nothing.
 *
 * WHAT IT DOES NOT COVER
 * Only those two screens. Their components are the ones this check measures,
 * although the stylesheet now carries the rules of every component the package
 * exports (see the package README and tests/packaging/dist-styles-coverage).
 * Text rendering depends on the installed fonts, so a
 * geometry tolerance is used rather than pixel equality; the PNGs are there for
 * the human eye, which is what a preview is for.
 *
 * The Chromium is the one already listening on CDP 9333 (the owner's long-lived
 * headless browser): this script opens ONE about:blank target on it, drives it
 * over the page-level protocol and closes it again. It never launches a second
 * browser and never touches the existing pages. The static server, the page
 * session and the Chromium lookup are shared with
 * `search-a11y.browser.test.mjs` through `lib/harness.mjs`.
 *
 * Run with:  npm run test:browser   (from packages/components-preact)
 * Env:       CHROME_BIN (used only when nothing listens on 9333),
 *            SMOKE_CDP_PORT (default 9333),
 *            PR447_PREVIEW_DIR (PNG destination)
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PageSession, buildFixture, ensureBrowser, serve, withThemeStylesheet } from "./lib/harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = resolve(HERE, "..", "..");
const REPO_ROOT = resolve(PACKAGE_DIR, "..", "..");
const FIXTURES = join(HERE, "fixtures");
const PREVIEW_DIR =
  process.env.PR447_PREVIEW_DIR ?? resolve(REPO_ROOT, "..", "..", "scratchpad", "previews", "pr447");
const THEME_CSS = join(REPO_ROOT, "packages", "themes", "css", "sent-tech.css");
const PORT = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const TOLERANCE = 2;

// Key layout boxes of each screen, measured by selector on both legs.
const KEYS = {
  list: {
    root: ".st-lrp",
    header: ".st-lrp__header",
    appTitle: ".st-lrp__appTitle",
    body: ".st-lrp__body",
    aside: ".st-lrp__aside",
    main: ".st-lrp__main",
    titlebar: ".st-lrp__titlebar",
    pageTitle: ".st-lrp__pageTitle",
    titleActions: ".st-lrp__titleActions",
    toolbar: ".st-lrp__toolbar",
    sidenav: ".st-sidenav",
    dataTable: ".st-dataTable",
  },
  object: {
    root: ".st-op",
    breadcrumb: ".st-breadcrumb",
    header: ".st-op__header",
    titleRow: ".st-op__titleRow",
    title: ".st-op__title",
    actions: ".st-op__actions",
    kpiRow: ".st-op__kpi-row",
    fields: ".st-op__fields",
    dl: ".st-op__dl",
    related: ".st-op__related",
    dataTable: ".st-dataTable",
  },
};

const failures = [];
function fail(label, detail = "") {
  failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
}
function ok(label) {
  console.log(`ok ${label}`);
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


// --- Renders and comparison ----------------------------------------------

// Runs inside the page: one measurement per selector, box plus the computed
// style a stylesheet is responsible for.
function measureInPage(keys) {
  const result = {};
  for (const [name, selector] of Object.entries(keys)) {
    const element = document.querySelector(selector);
    if (element === null) {
      result[name] = null;
      continue;
    }
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    result[name] = {
      x: Math.round(box.x * 100) / 100,
      y: Math.round(box.y * 100) / 100,
      width: Math.round(box.width * 100) / 100,
      height: Math.round(box.height * 100) / 100,
      fontSize: style.fontSize,
      paddingInlineStart: style.paddingInlineStart,
      backgroundColor: style.backgroundColor,
      display: style.display,
    };
  }
  return result;
}

async function render(page, url, keys, shot) {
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
    if (ready) break;
    if (Date.now() > deadline) throw new Error(`page never became ready: ${url}`);
    await new Promise((done) => setTimeout(done, 50));
  }
  await page.evaluate("document.fonts.ready.then(() => true)", { awaitPromise: true });
  const boxes = await page.evaluate(`(${measureInPage.toString()})(${JSON.stringify(keys)})`);
  if (shot !== undefined) {
    mkdirSync(dirname(shot), { recursive: true });
    const metrics = await page.send("Page.getLayoutMetrics");
    const size = metrics.cssContentSize ?? metrics.contentSize;
    const shotResult = await page.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 },
    });
    writeFileSync(shot, Buffer.from(shotResult.data, "base64"));
  }
  return boxes;
}

function compare(reference, candidate, { tolerance = TOLERANCE } = {}) {
  const details = [];
  for (const name of Object.keys(reference)) {
    const want = reference[name];
    const have = candidate[name];
    if (want === null || have === null) {
      if (want === null && have === null) continue;
      details.push(`${name}: missing on one leg (svelte ${want === null ? "absent" : "present"}, preact ${have === null ? "absent" : "present"})`);
      continue;
    }
    for (const property of ["x", "y", "width", "height"]) {
      if (Math.abs(want[property] - have[property]) > tolerance) {
        details.push(`${name}.${property}: svelte ${want[property]} vs preact ${have[property]} (tolerance ${tolerance} px)`);
      }
    }
    for (const property of ["fontSize", "paddingInlineStart", "backgroundColor", "display"]) {
      if (want[property] !== have[property]) {
        details.push(`${name}.${property}: svelte ${want[property]} vs preact ${have[property]}`);
      }
    }
  }
  return details;
}


/** Add the theme stylesheet (checked-in build output) to a fixture build. */
const withThemeCss = (outDir) => withThemeStylesheet(outDir, THEME_CSS);

// The negative control: same build, component stylesheet removed. The theme
// variables stay, so only the component layout is gone - exactly the defect the
// review reported for consumers.
function withoutComponentCss(outDir, target) {
  cpSync(outDir, target, { recursive: true });
  const html = readFileSync(join(target, "index.html"), "utf8");
  const stripped = html.replace(/\s*<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]*"[^>]*>/g, "");
  if (stripped === html) throw new Error("no component stylesheet link found in the Preact build");
  writeFileSync(join(target, "index.html"), stripped);
  return target;
}

async function main() {
  needBuild();
  const work = mkdtempSync(join(tmpdir(), "pr447-parity-"));
  mkdirSync(PREVIEW_DIR, { recursive: true });

  let chrome;
  let server;
  let page;
  try {
    console.log("building the two fixtures");
    const preactDir = withThemeCss(
      await buildFixture({ fixturesDir: FIXTURES, name: "preact", outDir: join(work, "preact") }),
    );
    const sveltePlugin = (await import("@sveltejs/vite-plugin-svelte")).svelte({ configFile: false });
    const svelteDir = withThemeCss(
      await buildFixture({ fixturesDir: FIXTURES, name: "svelte", plugins: [sveltePlugin], outDir: join(work, "svelte") }),
    );
    const bareDir = withoutComponentCss(preactDir, join(work, "preact-bare"));

    const listening = await serve({ "/preact-bare": bareDir, "/preact": preactDir, "/svelte": svelteDir });
    server = listening.server;
    const origin = `http://127.0.0.1:${listening.port}`;
    ok(`served the three builds on ${origin}`);

    chrome = await ensureBrowser({ port: PORT, work });
    page = await PageSession.open(PORT);

    let mismatches = 0;
    let negativeControlDivergences = 0;
    for (const [width, height] of [[1440, 900], [412, 900]]) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      for (const screen of ["list", "object"]) {
        const query = `?screen=${screen}`;
        const keys = KEYS[screen];
        const label = `${screen}@${width}`;
        const reference = await render(page, `${origin}/svelte/${query}`, keys, join(PREVIEW_DIR, `svelte-${label}.png`));
        const candidate = await render(page, `${origin}/preact/${query}`, keys, join(PREVIEW_DIR, `preact-${label}.png`));
        if (process.env.PR447_DEBUG === "1") {
          console.log(`debug ${label} svelte ${JSON.stringify(reference, null, 1)}`);
          console.log(`debug ${label} preact ${JSON.stringify(candidate, null, 1)}`);
        }
        const details = compare(reference, candidate);
        mismatches += details.length;
        if (details.length === 0) {
          ok(`${label}: key boxes and computed styles match the Svelte baseline`);
        } else {
          for (const detail of details) fail(label, detail);
        }

        // The bare render (no ./styles.css) must FAIL the same comparison: a
        // passing check that cannot fail would prove nothing.
        const bare = await render(page, `${origin}/preact-bare/${query}`, keys);
        const bareDetails = compare(reference, bare);
        negativeControlDivergences += bareDetails.length;
        if (bareDetails.length >= 3) {
          ok(`${label}: negative control diverges without ./styles.css (${bareDetails.length} keys)`);
        } else {
          fail(`${label}/negative-control`, `the bare render only diverged on ${bareDetails.length} keys`);
        }
      }
    }

    if (page.exceptions.length > 0) fail("page", page.exceptions.join(" | "));
    if (mismatches === 0) ok(`both screens match the Svelte baseline at 1440 and 412 (PNGs in ${PREVIEW_DIR})`);
    if (negativeControlDivergences === 0) fail("negative-control", "dropping ./styles.css changed nothing");
    if (failures.length > 0) {
      console.error(`FAILED visual parity: ${failures.length} difference(s)`);
      process.exitCode = 1;
    } else {
      console.log("Visual parity passed (Preact screens vs Svelte baselines)");
    }
  } finally {
    try { if (page !== undefined) await page.close(); } catch { /* already closed */ }
    try { if (chrome !== undefined) chrome.kill("SIGKILL"); } catch { /* already dead */ }
    try { if (server !== undefined) server.close(); } catch { /* already closed */ }
    if (process.env.KEEP_PR447_WORK !== "1") rmSync(work, { recursive: true, force: true });
  }
}

await main();
