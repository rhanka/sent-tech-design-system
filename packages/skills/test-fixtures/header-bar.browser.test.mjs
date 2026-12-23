/**
 * Browser proofs of the header bar check, in a real Chromium.
 * Run with: CHROME_BIN=... node packages/skills/test-fixtures/header-bar.browser.test.mjs
 * Without a browser every test fails; none is skipped.
 */
import { after, before, test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { probeHeaderBar } from "../dist/header-bar.js";

const read = (name) => readFileSync(new URL(`./header-bar/${name}`, import.meta.url), "utf8");
const written = JSON.parse(read("expectations.json"));
const css = read("bar.css");
const WIDTHS = [390, 412, 767, 768, 769, 1199, 1200, 1440];
const SHARE = { fr: "Partager", en: "Share" };
let browser;
let page;

before(async () => {
  assert.ok(process.env.CHROME_BIN, "CHROME_BIN is not set: the header bar was not checked.");
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  page = await browser.newPage();
});
after(() => browser?.close());

/** Behaviour of a correct bar: menus, one fold, a review that counts what is submitted. */
function live({ lang, state, share }) {
  document.body.append(document.querySelector(`template[lang=${lang}]`).content.cloneNode(true));
  document.body.insertAdjacentHTML("beforeend", '<main><section id="review" hidden><button>Confirm</button></section></main>');
  document.querySelectorAll("body > header [data-state]").forEach((el) => el.dataset.state === state || el.remove());
  const named = (name) => document.querySelector(`header [aria-label^="${name}"]`);
  // Below 1200 px, two services at most: « share » is in « more ».
  if (innerWidth < 1200 && named(share)) document.getElementById("more").prepend(named(share));
  const menus = [...document.querySelectorAll("header [aria-expanded]")];
  const set = (menu, open) => {
    menu.setAttribute("aria-expanded", String(open));
    document.getElementById(menu.getAttribute("aria-controls")).hidden = !open;
  };
  const close = () => menus.filter((menu) => menu.ariaExpanded === "true").forEach((menu) => (set(menu, false), menu.focus()));
  const review = document.getElementById("review");
  window.submissions = 0;
  review.querySelector("button").addEventListener("click", () => (window.submissions += 1));
  document.addEventListener("keydown", (event) => event.key === "Escape" && close());
  document.addEventListener("click", ({ target }) => {
    const menu = menus.find((candidate) => candidate.contains(target));
    if (menu) return set(menu, menu.ariaExpanded !== "true");
    if (!target.closest("header [id]")) close();
    if (target.closest(".safety")) review.hidden = false;
  });
}

async function open(site, { lang = "en", state = "signed-in", width = 1440, text = 100 } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await page.setContent(`${read(`${site}.html`)}<style>${css} html { font-size: ${text}% }</style>`);
  await page.evaluate(live, { lang, state, share: SHARE[lang] });
  return { ...written[site][lang], ...written.identity[state][lang] };
}
const options = { review: "#review", submissions: () => page.evaluate(() => window.submissions) };
const probe = async (expected, rules) => (await probeHeaderBar(page, expected, { ...options, rules })).map((f) => `${f.ruleId} ${f.message}`);

for (const site of ["remote", "pages", "game", "sign-in"]) {
  test(`${site}: the correct bar passes at eight widths, in both languages, at 100 and 200 % of text`, async () => {
    for (const width of WIDTHS) for (const lang of ["fr", "en"]) for (const text of [100, 200]) {
      for (const state of ["signed-in", "signed-out"]) {
        const expected = await open(site, { lang, state, width, text });
        assert.deepStrictEqual(await probe(expected), [], `${width} px, ${lang}, ${text} %, ${state}`);
      }
    }
  });
}

const layer = "position:fixed;inset:0 0 auto;height:80px;z-index:9";
const DEFECTS = {
  "order changed by style only": [() => (document.querySelector("header .safety").style.order = 9), /HB-1 Visible order is/],
  "order changed by tabindex only": [() => (document.querySelector("header .round").tabIndex = 1), /HB-1 Tab order is/],
  "safety hidden": [() => (document.querySelector("header .safety").style.visibility = "hidden"), /HB-3 "Stop all remote control" is not visible/],
  "safety cut": [() => (document.querySelector("header .safety").style.cssText = "width:50px;overflow:hidden"), /HB-3 "Stop all remote control" is cut/],
  "safety only in a drawer": [() => document.getElementById("languages").append(document.querySelector("header .safety")), /HB-3 "Stop all remote control" is not visible/],
  "safety under another layer": [(style) => document.body.insertAdjacentHTML("beforeend", `<div style="${style}"></div>`), /HB-3 "Stop all remote control" is covered/],
  "a first tap taken by something else": [
    () => addEventListener("click", (event) => event.stopPropagation(), { capture: true, once: true }),
    /HB-3 The first tap on "Stop all remote control" does not show the review/, ["HB-3"]],
  "a tap that submits": [() => document.querySelector("header .safety").addEventListener("click", () => (window.submissions += 1)), /HB-3 The first tap on "Stop all remote control" submits/],
  "a touch area under 44 px": [() => (document.querySelector("header .round").style.cssText = "min-height:0;height:36px"), /HB-2 "Account of Person Example" is \d+ × 36 px/],
  "a brand link under 44 px": [() => (document.querySelector("header .brand").style.cssText = "min-height:0;height:20px"), /HB-2 "Sentropic Remote, home" is \d+ × 20 px/],
  "the bar made transparent": [() => (document.querySelector("header .rest").style.opacity = 0), /HB-3 "Stop all remote control" is not visible/],
  "a layer over one corner of safety": [
    () => {
      const { left, top } = document.querySelector("header .safety").getBoundingClientRect();
      document.body.insertAdjacentHTML("beforeend", `<b style="position:fixed;left:${left}px;top:${top}px;width:9px;height:9px;z-index:9"></b>`);
    },
    /HB-3 "Stop all remote control" is covered/],
  "a menu that covers safety": [() => (document.getElementById("languages").style.cssText = "top:0;width:400px"), /HB-3 The menu of "Language: English" covers "Stop all remote control"/],
  "a menu that ignores a tap outside": [
    () => addEventListener("click", (event) => event.target.closest("header") || event.stopPropagation(), { capture: true }),
    /HB-8 A tap outside does not close the menu of "Language: English"/],
  "a menu that loses the focus": [
    () => addEventListener("keydown", (event) => event.key === "Escape" && document.activeElement.blur()),
    /HB-8 Escape does not give the focus back to "Language: English"/],
  "Shift+Tab that goes nowhere": [
    () => addEventListener("keydown", (event) => event.key === "Tab" && event.shiftKey && event.preventDefault()),
    /HB-1 Shift\+Tab order is "Account of Person Example", expected/],
  "safety disabled": [() => (document.querySelector("header .safety").disabled = true), /HB-3 "Stop all remote control" is disabled/],
  "two boxes that overlap": [() => (document.querySelector("header .safety").style.marginRight = "-30px"), /HB-7 "Stop all remote control" and "Language: English" overlap/],
  "a menu that ignores Escape": [() => addEventListener("keydown", (event) => event.stopPropagation(), { capture: true }), /HB-8 Escape does not close the menu of "Language: English"/]
};
for (const [defect, [change, message, rules]] of Object.entries(DEFECTS)) {
  test(`fails: ${defect}`, async () => {
    const expected = await open("remote");
    await page.evaluate(change, layer);
    const found = await probe(expected, rules);
    assert.ok(found.some((finding) => message.test(finding)), `${message} not in\n${found.join("\n")}`);
  });
}

test("a menu that is open at the start is checked too", async () => {
  const expected = await open("remote");
  await page.click('header [aria-label^="Language"]');
  assert.deepStrictEqual(await probe(expected), []);
  await open("remote");
  await page.click('header [aria-label^="Language"]');
  await page.evaluate(() => addEventListener("keydown", (event) => event.stopPropagation(), { capture: true }));
  assert.match((await probe(expected, ["HB-8"])).join(), /Escape does not close the menu of "Language: English"/);
});

test("a folded service is accepted in the menu of the services only", async () => {
  const lost = [`header-bar/HB-7 "Share" is not visible in the bar, nor in a menu of its services or navigation.`];
  for (const [change, found] of [
    [() => {}, []],
    [() => document.querySelector('#more [aria-label="Share"]').remove(), lost],
    [() => (document.querySelector('#more [aria-label="Share"]').disabled = true), lost],
    [() => document.getElementById("languages").append(document.querySelector('#more [aria-label="Share"]')), lost]
  ]) {
    const expected = await open("pages", { width: 412 });
    await page.evaluate(change);
    assert.deepStrictEqual(await probe(expected), found);
  }
});

test("a page that moves: the check waits for the bar and taps where the control now is", async () => {
  const expected = await open("remote");
  await page.evaluate(() => {
    document.querySelector("header .rest").animate([{ transform: "translateX(-300px) scale(0.3)" }, { transform: "none" }], 400);
    addEventListener("keydown", () => document.body.insertAdjacentHTML("afterbegin", '<p style="height:120px">Late banner</p>'), { once: true });
  });
  assert.deepStrictEqual(await probe(expected), []);
});

test("a control in an open shadow root is read, focused and tapped like the others", async () => {
  const expected = await open("remote");
  await page.evaluate(() => {
    const safety = document.querySelector("header .safety");
    const host = document.createElement("stop-all");
    safety.before(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>button { min-height: 44px; min-width: 44px; white-space: nowrap; }</style>";
    root.append(safety);
    host.addEventListener("click", () => (document.getElementById("review").hidden = false));
  });
  assert.deepStrictEqual(await probe(expected), []);
});

test("one tap on safety shows the review and submits nothing, whichever menu is open", async () => {
  for (const width of [412, 1440]) for (const menu of [null, "Language", "Account"]) {
    const expected = await open("remote", { width });
    if (menu) await page.click(`header [aria-label^="${menu}"]`);
    assert.strictEqual(await page.locator("header [aria-expanded=true]").count(), menu ? 1 : 0);
    assert.deepStrictEqual(await probe(expected, ["HB-3", "HB-8"]), [], `${width} px, menu ${menu}`);
    assert.strictEqual(await page.locator("#review").isVisible(), true);
    assert.strictEqual(await options.submissions(), 0);
  }
});

test("a check that cannot run fails", async () => {
  const expected = await open("remote");
  await assert.rejects(probeHeaderBar(page, expected), /needs the options review and submissions/);
  for (const rules of [[], ["hb-1"], ["HB-1", "HB-5"]]) await assert.rejects(probe(expected, rules), /rules must be some of/);
  await page.evaluate(() => document.querySelector("header .round").animate([{ width: "44px" }, { width: "90px" }], { duration: 900, iterations: Infinity }));
  await assert.rejects(probe(expected), /never stands still/);
  for (const [count, change] of [[2, () => document.body.append(document.createElement("header"))], [0, () => document.querySelectorAll("header").forEach((el) => el.remove())]]) {
    await page.evaluate(change);
    await assert.rejects(probe(expected, ["HB-2"]), new RegExp(`${count} header bars found`));
  }
  const closed = await browser.newPage();
  await closed.close();
  await assert.rejects(probeHeaderBar(closed, expected, options));
});
