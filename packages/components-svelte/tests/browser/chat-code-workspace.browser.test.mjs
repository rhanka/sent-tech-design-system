/**
 * Browser witness for the ChatCodeWorkspace responsive shell (Remote chat-code
 * design §4.1, lots S5 and S6). jsdom cannot lay out CSS, so this proves the
 * used geometry in a real Chromium against the component source:
 *
 * - 390 px (compact): no page-level horizontal overflow on either tab, with an
 *   unbroken word and a long code line in the thread and in the terminal; the
 *   sessions scrim stays visible and closes the drawer on click over the
 *   Terminal tab; Escape pressed on the toggle closes the drawer;
 * - safe areas: with emulated insets (left/right 44, bottom 34) the top bar,
 *   the tabs, the composer and the terminal pad by at least the insets;
 * - 1024 px (medium): sessions and thread keep their columns, the terminal is
 *   folded, and its toggle opens it as an inline-end overlay of
 *   min(22rem, 70%) without moving the thread;
 * - 768 px is compact, on the same edge as AppShell's `max-width: 48rem`;
 * - 1440 px (wide): three columns, no overflow;
 * - strict CSP: the page is served with `style-src 'self' 'nonce-…'` (the
 *   nonce only admits the Vite dev style tags, never a `style` attribute) and
 *   records zero violations, while the status dots still paint 8 × 8 from
 *   their class. CSSOM writes (the composer autosize) stay allowed by CSP.
 *
 * Run with:  node packages/components-svelte/tests/browser/chat-code-workspace.browser.test.mjs
 * (optionally CHROME_BIN set). Exit 0 on pass, 1 otherwise.
 */
import { existsSync, readdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { createServer } from "vite";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const FIXTURE = join(HERE, "fixtures", "chat-code-workspace");
/** Layout rounding tolerance, in CSS px. */
const TOLERANCE = 1;
const INSETS = { top: 0, left: 44, right: 44, bottom: 34 };
const NONCE = "st-chat-code-workspace-witness";
const CSP = `style-src 'self' 'nonce-${NONCE}'`;

const failures = [];
function check(condition, label, detail = "") {
  if (condition) console.log(`ok ${label}`);
  else {
    failures.push(label);
    console.error(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function findChrome() {
  const candidates = [process.env.CHROME_BIN].filter(Boolean);
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    const entries = readdirSync(cache).sort().reverse();
    for (const entry of entries) {
      if (entry.startsWith("chromium_headless_shell-")) {
        candidates.push(join(cache, entry, "chrome-headless-shell-linux64", "chrome-headless-shell"));
      }
      if (entry.startsWith("chromium-")) {
        candidates.push(join(cache, entry, "chrome-linux64", "chrome"), join(cache, entry, "chrome-linux", "chrome"));
      }
    }
  }
  candidates.push("/usr/bin/chromium", "/usr/bin/google-chrome", "/snap/bin/chromium");
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    console.error("FAIL chrome: no Chromium binary found — set CHROME_BIN");
    process.exit(1);
  }
  return found;
}

async function open(browser, origin, width, height) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(`${event.violatedDirective} ${event.sample || event.blockedURI}`);
    });
  });
  await page.setViewport({ width, height });
  await page.goto(`${origin}/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__fixtureReady && document.querySelector(".st-chatCodeWorkspace"));
  // ResizeObserver settles the tier on the next frame.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page;
}

const settle = (page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/** Page-level overflow: the document scrolls wider or taller than the viewport. */
const overflow = (page) =>
  page.evaluate(() => {
    const doc = document.scrollingElement ?? document.documentElement;
    return { x: doc.scrollWidth - window.innerWidth, y: doc.scrollHeight - window.innerHeight };
  });

const rect = (page, selector) =>
  page.evaluate((s) => {
    const node = document.querySelector(s);
    if (!node) return null;
    const box = node.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right };
  }, selector);

const dataset = (page) => page.evaluate(() => ({ ...document.querySelector(".st-chatCodeWorkspace").dataset }));

async function strictCsp(page, label) {
  const result = await page.evaluate(() => ({
    violations: window.__cspViolations,
    dots: [...document.querySelectorAll(".st-chatCodeWorkspace .st-statusDot__dot")].map((node) => {
      const box = node.getBoundingClientRect();
      return node.closest("[hidden]") ? null : `${box.width}x${box.height}`;
    }).filter(Boolean)
  }));
  check(result.violations.length === 0, `${label}: zero CSP violations under ${CSP}`, result.violations.join("; "));
  check(result.dots.length > 0 && result.dots.every((size) => size === "8x8"), `${label}: status dots paint 8 × 8 from their class`, result.dots.join(", "));
}

async function compact(browser, origin) {
  const page = await open(browser, origin, 390, 844);
  let data = await dataset(page);
  check(data.tier === "compact" && data.activePane === "conversation", "390: compact tier on the Conversation tab", JSON.stringify(data));
  let over = await overflow(page);
  check(over.x <= 0 && over.y <= 0, "390: no page overflow on the Conversation tab", JSON.stringify(over));
  const code = await page.evaluate(() => {
    const pre = document.querySelector(".fixture-code");
    return { scroll: pre.scrollWidth > pre.clientWidth, overflowX: getComputedStyle(pre).overflowX };
  });
  check(code.scroll && code.overflowX === "auto", "390: the long code line scrolls inside its block", JSON.stringify(code));
  await strictCsp(page, "390");

  await page.click("[role='tab'][aria-controls$='-terminal']");
  await settle(page);
  data = await dataset(page);
  check(data.activePane === "terminal" && data.terminalOpen === "true", "390: Terminal tab shows the terminal", JSON.stringify(data));
  over = await overflow(page);
  check(over.x <= 0 && over.y <= 0, "390: no page overflow on the Terminal tab", JSON.stringify(over));
  const terminal = await rect(page, ".st-chatCodeWorkspace__terminal");
  check(Math.abs(terminal.width - 390) <= TOLERANCE, "390: terminal spans the viewport", JSON.stringify(terminal));

  // Drawer over the Terminal tab: the scrim stays visible and clickable.
  await page.click(".st-chatCodeWorkspace__toggle button");
  await settle(page);
  const scrim = await page.evaluate(() => {
    const node = document.querySelector(".st-chatCodeWorkspace__scrim");
    if (!node) return null;
    const hit = document.elementFromPoint(370, 500);
    return { visibility: getComputedStyle(node).visibility, pointer: getComputedStyle(node).pointerEvents, hit: hit === node };
  });
  check(scrim?.visibility === "visible" && scrim.pointer !== "none" && scrim.hit, "390: scrim visible and on top over the Terminal tab", JSON.stringify(scrim));
  await page.mouse.click(370, 500);
  await settle(page);
  data = await dataset(page);
  check(data.paneOpen === "false" && data.activePane === "terminal", "390: scrim click over the terminal closes the drawer", JSON.stringify(data));

  // Escape right after the toggle opened the drawer (focus stays on the toggle).
  await page.click(".st-chatCodeWorkspace__toggle button");
  await settle(page);
  check((await dataset(page)).paneOpen === "true", "390: toggle opens the drawer");
  await page.keyboard.press("Escape");
  await settle(page);
  const afterEscape = await page.evaluate(() => ({
    open: document.querySelector(".st-chatCodeWorkspace").dataset.paneOpen,
    focus: document.activeElement === document.querySelector(".st-chatCodeWorkspace__toggle button")
  }));
  check(afterEscape.open === "false" && afterEscape.focus, "390: Escape on the toggle closes the drawer, focus kept", JSON.stringify(afterEscape));
  await page.close();
}

async function safeAreas(browser, origin) {
  const page = await open(browser, origin, 390, 844);
  const session = await page.createCDPSession();
  try {
    await session.send("Emulation.setSafeAreaInsetsOverride", { insets: INSETS });
  } catch (error) {
    check(false, "safe areas: Emulation.setSafeAreaInsetsOverride available", String(error));
    await page.close();
    return;
  }
  await settle(page);
  const padding = (selector) =>
    page.evaluate((s) => {
      const style = getComputedStyle(document.querySelector(s));
      return { left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight), bottom: parseFloat(style.paddingBottom) };
    }, selector);
  const bar = await padding(".st-chatCodeWorkspace__bar");
  check(bar.left >= INSETS.left && bar.right >= INSETS.right, "safe areas: top bar pads by the side insets", JSON.stringify(bar));
  const tabs = await padding(".st-chatCodeWorkspace__tabs");
  check(tabs.left >= INSETS.left && tabs.right >= INSETS.right, "safe areas: tabs pad by the side insets", JSON.stringify(tabs));
  const composer = await padding(".st-chatCodeWorkspace__composer");
  check(
    composer.left >= INSETS.left && composer.right >= INSETS.right && composer.bottom >= INSETS.bottom,
    "safe areas: composer pads by the side and bottom insets",
    JSON.stringify(composer)
  );
  await page.click("[role='tab'][aria-controls$='-terminal']");
  await settle(page);
  const terminal = await padding(".st-chatCodeWorkspace__terminal");
  check(terminal.bottom >= INSETS.bottom, "safe areas: terminal pads by the bottom inset", JSON.stringify(terminal));
  const over = await overflow(page);
  check(over.x <= 0 && over.y <= 0, "safe areas: no page overflow with insets", JSON.stringify(over));
  await page.close();
}

async function medium(browser, origin) {
  const page = await open(browser, origin, 1024, 768);
  let data = await dataset(page);
  check(data.tier === "medium" && data.terminalOpen === "false", "1024: medium tier, terminal folded", JSON.stringify(data));
  const nav = await rect(page, ".st-appShell__navigationPanel");
  const mainBefore = await rect(page, "#main-panel");
  check(Math.abs(nav.x) <= TOLERANCE && Math.abs(nav.width - 320) <= TOLERANCE, "1024: sessions column at 20rem", JSON.stringify(nav));
  check(Math.abs(mainBefore.x - nav.right) <= TOLERANCE && Math.abs(mainBefore.right - 1024) <= TOLERANCE, "1024: thread fills the rest", JSON.stringify(mainBefore));
  await page.click(".st-chatCodeWorkspace__terminalToggle");
  await settle(page);
  data = await dataset(page);
  const context = await rect(page, ".st-appShell__contextPanel");
  const body = await rect(page, ".st-appShell__body");
  const mainAfter = await rect(page, "#main-panel");
  const expected = Math.min(352, body.width * 0.7);
  check(data.terminalOpen === "true", "1024: toggle opens the terminal", JSON.stringify(data));
  check(
    Math.abs(context.width - expected) <= TOLERANCE && Math.abs(context.right - body.right) <= TOLERANCE &&
      Math.abs(context.y - body.y) <= TOLERANCE && Math.abs(context.height - body.height) <= TOLERANCE,
    "1024: terminal overlays the thread from the inline end at min(22rem, 70%)",
    JSON.stringify({ context, body })
  );
  check(
    Math.abs(mainAfter.x - mainBefore.x) <= TOLERANCE && Math.abs(mainAfter.width - mainBefore.width) <= TOLERANCE,
    "1024: the thread keeps its column under the overlay",
    JSON.stringify(mainAfter)
  );
  const over = await overflow(page);
  check(over.x <= 0 && over.y <= 0, "1024: no page overflow", JSON.stringify(over));
  await strictCsp(page, "1024");
  await page.close();
}

async function edges(browser, origin) {
  const at768 = await open(browser, origin, 768, 800);
  const data768 = await dataset(at768);
  check(data768.tier === "compact" && data768.compact === "true", "768: compact on the AppShell 48rem edge", JSON.stringify(data768));
  const over768 = await overflow(at768);
  check(over768.x <= 0 && over768.y <= 0, "768: no page overflow", JSON.stringify(over768));
  await at768.close();

  const wide = await open(browser, origin, 1440, 900);
  const data = await dataset(wide);
  const nav = await rect(wide, ".st-appShell__navigationPanel");
  const main = await rect(wide, "#main-panel");
  const context = await rect(wide, ".st-appShell__contextPanel");
  check(data.tier === "wide" && data.terminalOpen === "true", "1440: wide tier with the terminal open", JSON.stringify(data));
  check(
    nav.right <= main.x + TOLERANCE && main.right <= context.x + TOLERANCE && Math.abs(context.right - 1440) <= TOLERANCE,
    "1440: sessions, thread and terminal side by side",
    JSON.stringify({ nav, main, context })
  );
  const over = await overflow(wide);
  check(over.x <= 0 && over.y <= 0, "1440: no page overflow", JSON.stringify(over));
  await wide.close();
}

const server = await createServer({
  configFile: false,
  root: FIXTURE,
  cacheDir: join(tmpdir(), "st-chat-code-workspace-browser-vite"),
  logLevel: "error",
  plugins: [svelte({ configFile: false })],
  html: { cspNonce: NONCE },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: "127.0.0.1", port: 0, strictPort: false, fs: { strict: false }, hmr: false, watch: null,
    headers: { "Content-Security-Policy": CSP } }
});
await server.listen();
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"]
});
try {
  await compact(browser, origin);
  await safeAreas(browser, origin);
  await medium(browser, origin);
  await edges(browser, origin);
} catch (error) {
  check(false, "run", error?.stack ?? String(error));
} finally {
  await browser.close();
  await server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nall checks passed");
