/**
 * Chrome witness for floating comments, on a page of another origin under the
 * strict policy of Pages (`script-src 'self'; style-src 'self'`).
 *
 * It checks what jsdom cannot see: where the pins, the thread and the composer
 * are painted, that they follow the page when it scrolls, when the panel opens,
 * when the layer goes full screen and when a figure of the page does, and that a
 * phone gets 44 px targets. The layer and the agent are built from the sources.
 *
 *   CHROME_BIN=/path/to/chrome npm run test:browser:floating-comments -w @sentropic/design-system-svelte
 * FLOATING_ARTIFACTS=<dir> also writes screenshots, FLOATING_LANG=fr shows the
 * French labels, AGENT_JS=<file> checks another build of the agent, and the names
 * of the parts (desktop, phone, moves) run those parts only.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import puppeteer from "puppeteer-core";
import { build } from "vite";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const FIXTURES = "packages/components-svelte/tests/browser/fixtures/floating-comments";
const ARTIFACTS = process.env.FLOATING_ARTIFACTS;
if (ARTIFACTS) mkdirSync(ARTIFACTS, { recursive: true });

const READER = "https://reader.test";
const PAGE = "https://page.test";
const POLICY = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-src ${PAGE}; base-uri 'self'; object-src 'none'`;
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };

// Everything is answered from memory: a busy or absent network cannot fail the run.
const common = { configFile: false, envDir: false, publicDir: false, logLevel: "error" };
const { output } = await build({
  ...common, root: ROOT, base: "/",
  plugins: [svelte({ onwarn: () => {} })],
  build: { write: false, minify: false, modulePreload: false, rollupOptions: { input: join(ROOT, FIXTURES, "index.html") } },
});
/** One classic script, as in packages/review-core/scripts/build-agent.mjs. */
async function buildAgent() {
  const root = join(ROOT, "packages/review-core");
  const [bundle] = await build({
    ...common, root,
    build: { write: false, target: "es2022", lib: { entry: join(root, "src/agent.ts"), name: "StReviewAgent", formats: ["iife"] } },
  });
  return bundle.output[0].code;
}
const files = new Map(output.map((file) => [`${READER}/${file.fileName}`, file.type === "chunk" ? file.code : file.source]));
files.set(`${PAGE}/page.html`, readFileSync(join(ROOT, FIXTURES, "page.html")));
files.set(`${PAGE}/agent.js`, process.env.AGENT_JS ? readFileSync(process.env.AGENT_JS) : await buildAgent());

function answer(request) {
  const url = new URL(request.url());
  if (url.protocol === "data:") return request.continue();
  const key = url.origin + url.pathname;
  const body = files.get(key);
  if (body === undefined) return request.respond({ status: 404, body: `missing ${key}` });
  return request.respond({
    contentType: MIME[key.split(".").at(-1)] ?? "application/octet-stream",
    headers: url.origin === READER ? { "content-security-policy": POLICY } : {},
    body: typeof body === "string" ? body : Buffer.from(body),
  });
}

// The blocks of the page that Reader.svelte comments.
const COMMENTED = ["intro", "budget", "planning", "figure", "next"];

let browser;
const settle = (page) => page.evaluate(() => new Promise((done) => setTimeout(done, 250)));

/** `clock` slows the time both sides count messages with: a busy page reaches the budget at once. */
async function open({ width, height, touch = false, lang = "en", clock = 1 }) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, hasTouch: touch, isMobile: touch });
  if (clock !== 1) await page.evaluateOnNewDocument((rate) => {
    const now = Date.now.bind(Date), start = now();
    Date.now = () => start + (now() - start) * rate;
  }, clock);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (["error", "warn"].includes(message.type())) errors.push(message.text()); });
  await page.setRequestInterception(true);
  page.on("request", answer);
  await page.goto(`${READER}/${FIXTURES}/index.html?lang=${lang}&child=${encodeURIComponent(PAGE)}`);
  await page.waitForFunction(() => document.querySelectorAll(".st-review-layer__pin-slot").length >= 2, { timeout: 10_000 }).catch(async () => {
    const seen = await page.evaluate(() => ({ pins: document.querySelectorAll(".st-review-layer__pin-slot").length, frame: document.querySelector("iframe")?.getBoundingClientRect().toJSON() }));
    throw new Error(`${width}: the page has no pins: ${JSON.stringify({ seen, errors, frames: page.frames().map((frame) => frame.url()) })}`);
  });
  await settle(page);
  const child = page.frames().find((frame) => frame.url().startsWith(PAGE));
  return { page, child, errors, commented: [...COMMENTED], close: () => context.close() };
}

/** What is painted, in the pixels of the reader. */
const read = (page) => page.evaluate(() => {
  const box = (element) => {
    if (!element) return null;
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    return { left, top, right, bottom, width, height };
  };
  const pins = {};
  const slots = document.querySelectorAll(".st-review-layer__pin-slot");
  for (const slot of slots) {
    const button = slot.querySelector("button");
    // The locator carries the id of the block as base64url JSON.
    const anchor = JSON.parse(atob(slot.dataset.pinSectionKey.slice(3).replaceAll("-", "+").replaceAll("_", "/")));
    const pin = box(button), x = pin.left + pin.width / 2, y = pin.top + pin.height / 2;
    pins[anchor.aid] = {
      slot: box(slot), pin, placement: slot.dataset.pinPlacement,
      text: button.innerText.trim(), name: button.getAttribute("aria-label"),
      shadow: getComputedStyle(button).boxShadow,
      // Its middle and its four sides.
      answers: [[x, y], [pin.left + 2, y], [pin.right - 2, y], [x, pin.top + 2], [x, pin.bottom - 2]]
        .every((point) => button.contains(document.elementFromPoint(...point))),
    };
  }
  const surface = document.querySelector(".st-review-layer__surface");
  return {
    pins,
    slots: slots.length,
    frame: box(document.querySelector("iframe")),
    surface: surface && {
      ...box(surface), kind: surface.dataset.surfaceKind, side: surface.parentElement.dataset.surfaceSide,
      focus: surface.contains(document.activeElement), text: surface.innerText,
      cut: [...surface.querySelectorAll("button, textarea")].filter((element) => {
        const inner = element.getBoundingClientRect(), outer = surface.getBoundingClientRect();
        return inner.left < outer.left - 1 || inner.right > outer.right + 1 || inner.bottom > outer.bottom + 1;
      }).length,
    },
    panel: box(document.querySelector(".st-review-panel, .st-drawer")),
    controls: box(document.querySelector(".st-review-layer__controls")),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    inlineStyles: document.querySelectorAll("[style]").length,
    fullscreen: document.fullscreenElement !== null,
  };
});
/** Where the blocks of the page are in its frame, and whether a part of them shows there. */
const blocks = (child) => child.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-anchor-id]")].map((element) => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return [element.dataset.anchorId, { left, top, right, bottom, inView: bottom > 0 && top < innerHeight }];
})));

/**
 * Every commented block in view has its pin, and no other block has one. The fonts
 * of the machine decide what is in view, so the page itself tells it.
 * Every pin stands where its block is now: beside it, or in the corner under or
 * over it, at the right edge of the frame. The buttons of the layer hold the
 * bottom of that edge, and pins that meet there share it in the order of their blocks.
 */
async function assertPinsFollow({ page, child, errors, commented }, step) {
  const [state, places] = [await read(page), await blocks(child)];
  assert.deepEqual(errors, [], `${step}: console errors`);
  assert.ok(Object.keys(state.pins).length > 0, `${step}: no pin`);
  const pinned = Object.keys(state.pins).sort(), inView = commented.filter((aid) => places[aid].inView).sort();
  assert.deepEqual(pinned, inView, `${step}: pins on ${pinned}, commented blocks in view ${inView}`);
  for (const [aid, { slot, placement }] of Object.entries(state.pins)) {
    const { controls } = state;
    const near = controls !== null && slot.right > controls.left && slot.left < controls.right;
    assert.ok(!near || slot.bottom <= controls.top, `${step}: pin of ${aid} under the buttons of the layer`);
    const block = places[aid];
    const left = slot.left - state.frame.left, top = slot.top - state.frame.top;
    const where = `${step}: pin of ${aid} at ${left}, ${top}, its block at ${JSON.stringify(block)}`;
    // Level with the first line, under the block or over it; the frame then keeps the whole pin.
    const lift = 7 + (slot.height - 28) / 2, lowest = state.frame.height - slot.height - 8;
    const wanted = placement === "outside" ? [block.top - lift] : [block.bottom + 2, block.top - slot.height - 2];
    const limit = near ? controls.top - state.frame.top - slot.height - 12 : lowest;
    const met = Object.entries(state.pins).filter(([other, pin]) => other !== aid && Math.abs(pin.slot.top - slot.top) <= slot.height + 1);
    assert.ok(met.every(([, pin]) => Math.abs(pin.slot.top - slot.top) >= slot.height - 1), `${where}, over another pin`);
    assert.ok(met.every(([other]) => places[other].top < block.top === state.pins[other].slot.top < slot.top), `${where}, out of order`);
    const slack = met.length > 0 ? 2 * slot.height : 1.5;
    assert.ok(wanted.some((level) => Math.abs(top - Math.max(8, Math.min(level, limit))) <= slack), where);
    assert.ok(Math.abs(placement === "outside" ? left - (block.right + 4) : slot.right - (state.frame.right - 8)) <= 1.5, where);
  }
  return state;
}

/**
 * At rest a block has one pin, which counts the messages of all its threads. All pins
 * are drawn alike: another outline behind one of them reads as a second pin.
 */
function assertOnePinPerBlock({ pins, slots }, step) {
  assert.equal(slots, Object.keys(pins).length, `${step}: a block has several pins`);
  assert.equal(pins.budget.text, "3", `${step}: one thread of three messages`);
  assert.equal(pins.planning.text, "2", `${step}: two threads of one message`);
  for (const [aid, pin] of Object.entries(pins)) {
    assert.equal(pin.shadow, pins.intro.shadow, `${step}: the pin of ${aid} is not drawn like the others`);
    assert.ok(pin.answers, `${step}: a part of the pin of ${aid} cannot be pressed`);
  }
}

const shot = async (page, name) => { if (ARTIFACTS) await page.screenshot({ path: join(ARTIFACTS, `${name}.png`) }); };
const pressPin = async (page, aid, touch) => {
  const { pin } = (await read(page)).pins[aid];
  const x = pin.left + pin.width / 2, y = pin.top + pin.height / 2;
  await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  await settle(page);
};
const press = async (page, name, touch) => {
  const button = await page.waitForSelector(`aria/${name}[role="button"]`, { visible: true, timeout: 5_000 });
  await (touch ? button.tap() : button.click());
  await settle(page);
};

const WORDS = {
  en: { all: "All comments, 6 unread", add: "Add comment", comment: "Comment", close: "Close", full: "Full screen", closePanel: "Close comments panel" },
  fr: { all: "Tous les commentaires, 6 non lus", add: "Ajouter un commentaire", comment: "Commenter", close: "Fermer", full: "Plein écran", closePanel: "Fermer le panneau de commentaires" },
};
const words = WORDS[process.env.FLOATING_LANG ?? "en"];
const lang = process.env.FLOATING_LANG ?? "en";

async function desktop() {
  const view = await open({ width: 1440, height: 900, lang });
  const { page, child } = view;

  let state = await assertPinsFollow(view, "1440 at rest");
  assert.equal(state.panel, null, "1440: the panel is open without a request");
  assert.equal(state.surface, null);
  assertOnePinPerBlock(state, "1440 at rest");
  await shot(page, `1440-1-pins`);

  await pressPin(page, "budget");
  state = await assertPinsFollow(view, "1440 thread open");
  assert.equal(state.surface?.kind, "thread");
  assert.equal(state.surface.side, "right");
  assert.ok(state.surface.left >= state.pins.budget.pin.right, "1440: the thread covers its pin");
  assert.ok(state.surface.left - state.pins.budget.pin.right < 24, "1440: the thread is far from its pin");
  assert.ok(Math.abs(state.surface.top - state.pins.budget.slot.top) <= 1.5, "1440: the thread is not level with its pin");
  assert.ok(state.surface.focus && state.surface.cut === 0, `1440: focus ${state.surface.focus}, ${state.surface.cut} controls cut`);
  assert.equal(state.panel, null, "1440: opening a thread opened the panel");
  await shot(page, `1440-2-thread`);

  // The page scrolls under the reader: the pin and its thread go with it.
  const before = state;
  await child.evaluate(() => scrollBy(0, 120));
  await settle(page);
  state = await assertPinsFollow(view, "1440 scrolled");
  assert.ok(Math.abs(before.surface.top - state.surface.top - 120) <= 2, `1440: the thread moved by ${before.surface.top - state.surface.top}px for 120px`);

  // The panel is a column beside the page, not a sheet over it.
  await press(page, words.all);
  state = await assertPinsFollow(view, "1440 panel open");
  assert.ok(state.panel && state.panel.left >= state.frame.right - 1, "1440: the panel covers the page");
  assert.equal(state.surface?.kind, "thread", "1440: the panel closed the thread");
  await shot(page, `1440-3-panel`);
  await press(page, words.closePanel);
  assert.equal((await read(page)).panel, null);

  // Full screen on the layer: the page grows, the pins and the thread stay on their block.
  await press(page, words.full);
  state = await assertPinsFollow(view, "1440 full screen");
  assert.ok(state.fullscreen && state.frame.top === 0 && state.frame.height === 900, `1440: full screen frame ${JSON.stringify(state.frame)}`);
  assert.equal(state.surface?.kind, "thread");
  assert.equal(state.surface.side, "right", "1440: the thread left the side of its pin");
  await shot(page, `1440-4-full-screen`);
  await page.evaluate(() => document.exitFullscreen());
  await settle(page);
  await assertPinsFollow(view, "1440 back from full screen");
  await press(page, words.close);
  assert.equal((await read(page)).surface, null);

  // A new comment is written under the picked block and its thread opens there.
  await child.evaluate(() => scrollTo(0, 0));
  await settle(page);
  await press(page, words.add);
  await shot(page, `1440-5-pick`);
  const target = (await blocks(child)).table;
  const offset = (await read(page)).frame;
  await page.mouse.click(offset.left + target.left + 40, offset.top + target.top + 20);
  await page.waitForSelector('.st-review-layer__surface[data-surface-kind="composer"]', { timeout: 5_000 });
  await settle(page);
  state = await read(page);
  assert.ok(Math.abs(state.surface.top - offset.top - (target.bottom + 8)) <= 2, "1440: the composer is not under the picked block");
  await page.keyboard.type("Ajouter une ligne pour la formation.");
  await shot(page, `1440-6-composer`);
  await press(page, words.comment);
  await page.waitForSelector('.st-review-layer__surface[data-surface-kind="thread"]', { timeout: 5_000 });
  await settle(page);
  view.commented.push("table");
  state = await assertPinsFollow(view, "1440 comment created");
  assert.match(state.surface.text, /Ajouter une ligne pour la formation\./);
  assert.ok(state.pins.table, "1440: the new comment has no pin");
  assert.equal(state.panel, null);
  await shot(page, `1440-7-created`);

  // Two threads on one block: a list, then the thread.
  await pressPin(page, "planning");
  assert.equal((await read(page)).surface?.kind, "cluster");
  await shot(page, `1440-8-list`);
  await page.keyboard.press("Escape");
  await settle(page);

  assert.equal((await read(page)).inlineStyles, 0);
  assert.deepEqual(view.errors, [], "1440: console or policy errors");
  await view.close();
  console.log("ok 1440: thread beside its pin, scroll, panel on request, full screen, new comment, list");
}

async function phone() {
  const view = await open({ width: 412, height: 740, touch: true, lang });
  const { page, child } = view;
  let state = await assertPinsFollow(view, "412 at rest");
  assert.equal(state.overflow, 0, `412: horizontal scroll of ${state.overflow}px`);
  assert.equal(state.panel, null, "412: the panel is open without a request");
  for (const [aid, { slot, pin }] of Object.entries(state.pins)) {
    assert.ok(slot.width >= 44 && slot.height >= 44, `412: target of ${aid} is ${slot.width} x ${slot.height}`);
    assert.ok(pin.height <= 30 && pin.width >= pin.height, `412: pin of ${aid} drawn ${pin.width} x ${pin.height}`);
  }
  assertOnePinPerBlock(state, "412 at rest");
  await shot(page, `412-1-pins`);

  // Two blocks in a row, the second cut by the bottom of the frame: their pins meet.
  // The scrolls count from where the figure enters the frame, which depends on the fonts.
  const enters = (await blocks(child)).figure.top - state.frame.height;
  for (const shown of [75, 115, 155, 195, 235]) {
    const scroll = Math.round(enters + shown), step = `412 scrolled by ${scroll}, ${shown}px into the figure`;
    await child.evaluate((top) => scrollTo(0, top), scroll);
    await settle(page);
    state = await assertPinsFollow(view, step);
    assert.ok(state.pins.figure && state.pins.planning, `${step}: ${Object.keys(state.pins)}`);
    if (shown === 155) await shot(page, `412-5-scrolled`);
  }
  await child.evaluate(() => scrollTo(0, 0));
  await settle(page);

  await pressPin(page, "budget", true);
  state = await assertPinsFollow(view, "412 thread open");
  assert.equal(state.surface?.kind, "thread");
  assert.ok(state.surface.left >= 0 && state.surface.right <= 412 && state.surface.bottom <= 740, "412: the thread leaves the screen");
  const { slot } = state.pins.budget;
  assert.ok(state.surface.top >= slot.bottom || state.surface.bottom <= slot.top, "412: the thread covers its pin");
  assert.ok(state.surface.cut === 0, `412: ${state.surface.cut} controls cut`);
  assert.equal(state.panel, null, "412: opening a thread opened the panel");
  await shot(page, `412-2-thread`);
  await press(page, words.close, true);

  await press(page, words.all, true);
  state = await read(page);
  assert.ok(state.panel, "412: no panel after the request");
  await shot(page, `412-3-panel`);
  await page.keyboard.press("Escape");
  await settle(page);

  await press(page, words.full, true);
  await pressPin(page, "budget", true);
  state = await assertPinsFollow(view, "412 full screen");
  assert.ok(state.fullscreen && state.frame.height === 740, `412: full screen frame ${JSON.stringify(state.frame)}`);
  await shot(page, `412-4-full-screen`);
  assert.equal(state.inlineStyles, 0);
  assert.deepEqual(view.errors, [], "412: console or policy errors");
  await view.close();
  console.log("ok 412: 44 px targets, thread as a band, panel on request, full screen");
}

/** Whatever moves the page, its pins end where their blocks end. */
async function moves() {
  const view = await open({ width: 1440, height: 900, lang, clock: 0.25 });
  const { page, child } = view;

  // The last position of a burst arrives, even when the message budget refused it at first.
  const scroll = (frames) => child.evaluate(async (count) => {
    scrollTo(0, 0);
    for (let step = 1; step <= count; step += 1) {
      await new Promise((done) => requestAnimationFrame(done));
      scrollTo(0, step * 3);
    }
  }, frames);
  for (const frames of [12, 13, 14, 15]) {
    await scroll(frames);
    await settle(page);
    await assertPinsFollow(view, `a scroll of ${frames} frames`);
  }
  await child.evaluate(() => scrollTo(0, 0));
  await settle(page);

  // A figure fills the frame, as in a dossier: the pins of the text behind it leave, its own follows.
  const atRest = await read(page);
  const toggleFigure = async () => {
    await child.evaluate(() => document.querySelector("#full").click());
    await settle(page);
  };
  await toggleFigure();
  let state = await read(page);
  assert.deepEqual(Object.keys(state.pins), ["figure"], "figure in full screen: pins over it");
  const { slot } = state.pins.figure;
  assert.ok(slot.right > state.frame.right - 16 && slot.bottom > state.frame.bottom - 120, `figure in full screen: its pin at ${JSON.stringify(slot)}`);
  await pressPin(page, "figure");
  state = await read(page);
  assert.equal(state.surface?.kind, "thread", "figure in full screen: its pin does not open");
  await shot(page, "1440-9-figure-full-screen");
  await press(page, words.close);
  await toggleFigure();
  state = await assertPinsFollow(view, "figure back in the page");
  assert.deepEqual(state.pins, atRest.pins);

  assert.deepEqual(view.errors, [], "moves: console or policy errors");
  await view.close();
  console.log("ok moves: end of a scroll, figure in full screen and back");
}

try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, headless: true, args: ["--no-sandbox"] });
  // Names given on the command line run those parts only.
  for (const part of [desktop, phone, moves]) {
    if (process.argv.length === 2 || process.argv.includes(part.name)) await part();
  }
} finally {
  await browser?.close();
}
