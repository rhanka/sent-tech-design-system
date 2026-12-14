/**
 * Browser geometry regression test for CommentAuthorship (and the
 * ReviewModeToggle count chunk) with the full French label pack.
 *
 * A long sponsor name used to sit in a `white-space: nowrap` segment: at
 * 260-300 px it overflowed its box, and the « · » separator opened the
 * sponsor's own line. The sponsor text must now wrap INSIDE the name
 * (only « au nom d' » plus the first word stay unbreakable) with no
 * overflow beyond a 260 px box, and the separator must be hidden as soon
 * as the sponsor segment wraps onto its own line.
 *
 * Run with:
 *   node packages/components-svelte/src/lib/CommentAuthorship.browser.test.mjs
 * optionally with COMMENT_AUTHORSHIP_CDP_PORT set. The harness connects
 * to the already-running Chromium over CDP (port 9333 by default, never
 * 9222) and launches no browser of its own.
 * Exit 0 on pass, 1 with failing assertions.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const { join } = path;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const AUTHORSHIP_SOURCE = join(HERE, "CommentAuthorship.svelte");
const TOGGLE_SOURCE = join(HERE, "ReviewModeToggle.svelte");
const LOCALIZATION_TEST = join(HERE, "..", "ReviewLocalization.test.ts");

const CDP_PORT = process.env.COMMENT_AUTHORSHIP_CDP_PORT ?? "9333";
if (CDP_PORT === "9222") throw new Error("port 9222 is forbidden; use CDP on 9333");
const CDP_URL = `http://127.0.0.1:${CDP_PORT}`;

function findRepoRoot(start) {
  let dir = start;
  for (;;) {
    try {
      const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      if (manifest.workspaces !== undefined) return dir;
    } catch {
      /* keep walking up */
    }
    const parent = path.resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("no package.json with workspaces found above " + start);
}
const WORKTREE_ROOT = findRepoRoot(HERE);

// Tooling (vite + puppeteer-core) lives in the repo-root node_modules; in
// the bare worktrees used for PR #431 it may only exist in the main
// checkout, an ancestor of the worktree root (tmp/wt-<lane>). Probe the
// root, then each ancestor, nearest first.
function findToolingRoot() {
  const candidates = [];
  let dir = WORKTREE_ROOT;
  for (;;) {
    candidates.push(dir);
    const parent = path.resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  for (const root of candidates) {
    if (
      existsSync(join(root, "node_modules", ".bin", "vite")) &&
      existsSync(join(root, "node_modules", "puppeteer-core", "lib", "puppeteer", "puppeteer-core.js"))
    ) {
      return root;
    }
  }
  throw new Error("vite + puppeteer-core not found under " + candidates.join(", "));
}
const TOOLING_ROOT = findToolingRoot();

// Full French pack, extracted verbatim from ReviewLocalization.test.ts so
// this test can never drift from the pack the jsdom sweep asserts.
function frenchPackLiteral() {
  const test = readFileSync(LOCALIZATION_TEST, "utf8");
  const m = test.match(/const FR_LABELS = (\{.*?\n\}) satisfies Partial<ReviewLabels>;/s);
  if (!m) throw new Error("bloc FR_LABELS introuvable dans ReviewLocalization.test.ts");
  return m[1];
}

const BOX_STYLE =
  "border:1px dashed #999;padding:8px;border-radius:6px;box-sizing:border-box";

const HARNESS_APP = `
<script>
  import CommentAuthorship from "__AUTHORSHIP__";
  import ReviewModeToggle from "__TOGGLE__";
  import { sentTechTheme, compileTheme } from "@sentropic/design-system-themes";

  const style = document.createElement("style");
  style.textContent = compileTheme(sentTechTheme);
  document.head.appendChild(style);

  const FR_LABELS = __FR_LABELS__;
  const AGENT = { actorId: "agent-claude", kind: "agent", displayLabel: "Claude Reviewer", color: "#7c3aed" };
  const LONG_AGENT = { actorId: "agent-long-1", kind: "agent", displayLabel: "Jeanne-Baptiste Lefèvre-Montmorency", color: "#7c3aed" };
  const LONG_AGENT_2 = { actorId: "agent-long-2", kind: "agent", displayLabel: "Marguerite-Alexandrine Beaumont de Montmorency", color: "#7c3aed" };
  const LONG_SPONSOR_ALICE = { actorId: "user-alice-long", kind: "human", displayLabel: "Alice Martin Beaumont Whitmore", color: "#2563eb" };
  const LONG_SPONSOR_HUGO = { actorId: "user-hugo-long", kind: "human", displayLabel: "Hugo Beaumont Whitmore Sinclair", color: "#0e7490" };
</script>

<div data-st-theme={sentTechTheme.id} style="padding: 16px; box-sizing: border-box; font-family: system-ui, sans-serif;">
  <div data-case="long300" style="width: 300px; ${"__BOX__"}">
    <CommentAuthorship author={LONG_AGENT} sponsor={LONG_SPONSOR_ALICE} labels={FR_LABELS} />
  </div>
  <div data-case="short260" style="width: 260px; ${"__BOX__"}">
    <CommentAuthorship author={AGENT} sponsor={LONG_SPONSOR_ALICE} labels={FR_LABELS} />
  </div>
  <div data-case="longer260" style="width: 260px; ${"__BOX__"}">
    <CommentAuthorship author={LONG_AGENT_2} sponsor={LONG_SPONSOR_HUGO} labels={FR_LABELS} />
  </div>
  <div data-case="wide800" style="width: 800px; ${"__BOX__"}">
    <CommentAuthorship author={AGENT} sponsor={LONG_SPONSOR_ALICE} labels={FR_LABELS} />
  </div>
  <div data-case="toggle260" style="width: 260px; ${"__BOX__"}">
    <ReviewModeToggle mode="view" openCount={3} unreadCount={0} label="Révision des fils de commentaires" labels={FR_LABELS} />
  </div>
</div>
`;

const HARNESS_MAIN = `
import { mount, unmount } from "svelte";
import HarnessApp from "./HarnessApp.svelte";

const app = mount(HarnessApp, { target: document.getElementById("app") });
window.__authorshipUnmount = () => unmount(app);
window.__authorshipReady = true;
`;

const HARNESS_HTML = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <link rel="icon" href="data:," />
    <title>comment authorship browser harness</title>
    <style>
      html, body { margin: 0; padding: 0; font-family: system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.js"></script>
  </body>
</html>
`;

const failures = [];
function assert(condition, label, message) {
  if (condition) {
    console.log(`ok ${label}`);
  } else {
    failures.push(`${label}: ${message}`);
    console.error(`FAIL ${label}: ${message}`);
  }
  return Boolean(condition);
}

function writeHarnessFiles(work) {
  mkdirSync(join(work, "src"), { recursive: true });
  writeFileSync(join(work, "package.json"), JSON.stringify({ name: "authorship-harness", private: true, type: "module" }));
  writeFileSync(
    join(work, "vite.config.js"),
    // base "./" + a file:// page: no HTTP server to flake in sandboxed
    // network namespaces.
    `import { svelte } from "@sveltejs/vite-plugin-svelte";\nexport default { plugins: [svelte()], base: "./", build: { outDir: "dist" } };\n`,
  );
  writeFileSync(join(work, "index.html"), HARNESS_HTML);
  writeFileSync(join(work, "src", "main.js"), HARNESS_MAIN);
  writeFileSync(
    join(work, "src", "HarnessApp.svelte"),
    HARNESS_APP.replaceAll("__AUTHORSHIP__", AUTHORSHIP_SOURCE)
      .replaceAll("__TOGGLE__", TOGGLE_SOURCE)
      .replaceAll("__BOX__", BOX_STYLE)
      .replaceAll("__FR_LABELS__", frenchPackLiteral()),
  );
}

async function measure(page) {
  return page.evaluate(() => {
    const toBox = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const cases = {};
    for (const box of document.querySelectorAll("[data-case]")) {
      const name = box.dataset.case;
      const authorEl = box.querySelector(".st-review-authorship");
      const sponsorEl = box.querySelector(".st-review-authorship__sponsor");
      const separatorEl = box.querySelector(".st-review-authorship__separator");
      const toggleEl = box.querySelector(".st-review-toggle__label");
      const countEl = box.querySelector(".st-review-toggle__count");
      const toggleSepEl = box.querySelector(".st-review-toggle__separator");
      let maxDescendantRight = 0;
      for (const el of box.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0) maxDescendantRight = Math.max(maxDescendantRight, r.right);
      }
      cases[name] = {
        box: toBox(box),
        boxScrollWidth: box.scrollWidth,
        boxClientWidth: box.clientWidth,
        maxDescendantRight,
        author: toBox(authorEl),
        authorScrollWidth: authorEl ? authorEl.scrollWidth : null,
        authorClientWidth: authorEl ? authorEl.clientWidth : null,
        name: toBox(box.querySelector(".st-review-authorship__name")),
        sponsor: toBox(sponsorEl),
        separator:
          separatorEl === null
            ? null
            : { display: getComputedStyle(separatorEl).display, box: toBox(separatorEl) },
        toggleButton: toBox(box.querySelector("button")),
        toggleLabel: toBox(toggleEl),
        toggleSep:
          toggleSepEl === null
            ? null
            : { display: getComputedStyle(toggleSepEl).display, box: toBox(toggleSepEl) },
        toggleCount: toBox(countEl),
      };
    }
    return cases;
  });
}

async function main() {
  // Under the worktree, not os tmpdir(): the CDP Chromium is a host process
  // that cannot see a sandboxed shell's private /tmp.
  mkdirSync(join(WORKTREE_ROOT, ".tmp"), { recursive: true });
  const work = mkdtempSync(join(WORKTREE_ROOT, ".tmp", "authorship-harness-"));
  let browser;
  let page;
  const cleanup = async () => {
    try { if (page !== undefined) await page.close(); } catch { /* closed */ }
    try { if (browser !== undefined) browser.disconnect(); } catch { /* closed */ }
    try { rmSync(work, { recursive: true, force: true }); } catch { /* removed */ }
  };

  try {
    writeHarnessFiles(work);
    // Real node_modules directory with per-entry symlinks: vite writes its
    // config temp file under node_modules/.vite-temp, which must not write
    // through a whole-directory symlink into a read-only tooling root.
    mkdirSync(join(work, "node_modules"), { recursive: true });
    for (const entry of readdirSync(join(TOOLING_ROOT, "node_modules"))) {
      if (entry === ".vite-temp") continue;
      symlinkSync(join(TOOLING_ROOT, "node_modules", entry), join(work, "node_modules", entry), "dir");
    }
    execFileSync(join(TOOLING_ROOT, "node_modules", ".bin", "vite"), ["build"], { cwd: work, stdio: "inherit" });
    const puppeteer = (await import(pathToFileURL(join(TOOLING_ROOT, "node_modules", "puppeteer-core", "lib", "puppeteer", "puppeteer-core.js")).href)).default;
    browser = await puppeteer.connect({ browserURL: CDP_URL, defaultViewport: null });
    page = await browser.newPage();
    page.on("console", (m) => { if (m.type() === "error") console.error(`page console: ${m.text()}`); });
    page.on("pageerror", (e) => console.error(`page error: ${String(e)}`));
    await page.setViewport({ width: 1024, height: 1400 });
    // The host CDP Chromium cannot load file:// module assets (CORS, and it
    // was not launched with --allow-file-access-from-files), and an HTTP
    // server bound in this shell sits in a private network namespace the
    // host browser cannot reach. Inject the built bundle into about:blank
    // instead: same live mount, no server, no extra browser.
    await page.goto("about:blank", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.evaluate(() => {
      document.body.innerHTML = '<div id="app"></div>';
    });
    const assetsDir = join(work, "dist", "assets");
    for (const file of readdirSync(assetsDir).filter((f) => f.endsWith(".css"))) {
      await page.addStyleTag({ content: readFileSync(join(assetsDir, file), "utf8") });
    }
    const jsFile = readdirSync(assetsDir).find((f) => f.endsWith(".js"));
    await page.evaluate(async (src) => {
      const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      await import(url);
    }, readFileSync(join(assetsDir, jsFile), "utf8"));
    await page.waitForFunction("window.__authorshipReady === true", { timeout: 15000 });
    // The separator hiding is ResizeObserver-driven: wait until the three
    // narrow cases report it hidden instead of sampling a single frame.
    try {
      await page.waitForFunction(
        () => ["long300", "short260", "longer260"].every((id) => {
          const sep = document.querySelector(`[data-case="${id}"] .st-review-authorship__separator`);
          return sep !== null && getComputedStyle(sep).display === "none";
        }),
        { timeout: 10000 },
      );
    } catch {
      console.error("page: narrow-case separators never became display:none");
    }
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const cases = await measure(page);
    console.log(`cases=${JSON.stringify(Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, { boxRight: v.box?.right, sponsor: v.sponsor, sep: v.separator }])))})`);

    for (const id of ["long300", "short260", "longer260"]) {
      const c = cases[id];
      assert(c.box !== null && c.author !== null, `${id} rendered`, `case=${JSON.stringify(c)}`);
      assert(
        c.maxDescendantRight <= c.box.right - 1 + 1,
        `${id} no text crosses the dashed border`,
        `maxDescendantRight=${c.maxDescendantRight.toFixed(1)} box.right=${c.box.right.toFixed(1)}`,
      );
      assert(
        c.authorScrollWidth <= c.authorClientWidth + 1,
        `${id} no overflow beyond the box (scrollWidth)`,
        `scrollWidth=${c.authorScrollWidth} clientWidth=${c.authorClientWidth}`,
      );
      assert(
        c.separator !== null && c.separator.display === "none",
        `${id} separator hidden when the sponsor wraps onto its own line`,
        `separator=${JSON.stringify(c.separator)}`,
      );
      assert(
        c.sponsor.top > c.name.top + 1,
        `${id} sponsor segment starts below the author line`,
        `sponsor.top=${c.sponsor.top.toFixed(1)} name.top=${c.name.top.toFixed(1)}`,
      );
    }

    const wide = cases["wide800"];
    assert(
      wide.separator !== null && wide.separator.display !== "none",
      "wide800 separator stays visible when the sponsor fits on the author line",
      `separator=${JSON.stringify(wide.separator)}`,
    );
    assert(
      Math.abs((wide.sponsor.top + wide.sponsor.height / 2) - (wide.name.top + wide.name.height / 2)) <= 4,
      "wide800 sponsor shares the author line",
      `sponsorCenterY=${(wide.sponsor.top + wide.sponsor.height / 2).toFixed(1)} nameCenterY=${(wide.name.top + wide.name.height / 2).toFixed(1)}`,
    );
    assert(
      wide.maxDescendantRight <= wide.box.right - 1 + 1,
      "wide800 no text crosses the dashed border",
      `maxDescendantRight=${wide.maxDescendantRight.toFixed(1)} box.right=${wide.box.right.toFixed(1)}`,
    );

    const toggle = cases["toggle260"];
    assert(
      toggle.toggleButton.right <= toggle.box.right - 1 + 1,
      "toggle260 button fits the 260 px box",
      `button.right=${toggle.toggleButton.right.toFixed(1)} box.right=${toggle.box.right.toFixed(1)}`,
    );
    assert(
      toggle.maxDescendantRight <= toggle.box.right - 1 + 1,
      "toggle260 no text crosses the dashed border",
      `maxDescendantRight=${toggle.maxDescendantRight.toFixed(1)} box.right=${toggle.box.right.toFixed(1)}`,
    );
    assert(
      toggle.toggleSep === null ||
        toggle.toggleSep.display === "none" ||
        toggle.toggleSep.box.left > toggle.toggleLabel.left + 1,
      "toggle260 separator never opens a line",
      `separator=${JSON.stringify(toggle.toggleSep)} label=${JSON.stringify(toggle.toggleLabel)}`,
    );

    await page.close();
    page = undefined;
  } finally {
    await cleanup();
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} browser assertion(s) failed`);
    process.exit(1);
  }
  console.log("CommentAuthorship wrap checks passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
