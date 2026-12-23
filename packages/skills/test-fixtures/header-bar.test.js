import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { audit, checkHeaderBar } from "../dist/index.js";
import { headerBarRule } from "../dist/rules/index.js";

const read = (name) => readFileSync(new URL(`./header-bar/${name}`, import.meta.url), "utf8");
const written = JSON.parse(read("expectations.json"));
const expectation = (site, lang, state) => ({ ...written[site][lang], ...written.identity[state][lang] });

/** One bar of a fixture: the template of the language, in one state. */
function open(site, lang = "en", state = "signed-in") {
  const { document } = new JSDOM(read(`${site}.html`)).window;
  document.body.append(document.querySelector(`template[lang=${lang}]`).content.cloneNode(true));
  document.querySelectorAll("body > header [data-state]").forEach((el) => el.dataset.state === state || el.remove());
  return document;
}
const check = (site, change = () => {}) => {
  const document = open(site);
  change(document, (name) => document.querySelector(`header [aria-label^="${name}"]`));
  return checkHeaderBar(document, expectation(site, "en", "signed-in")).map(({ ruleId, message }) => `${ruleId} ${message}`);
};

for (const site of ["remote", "pages", "game", "sign-in"]) {
  test(`${site}: the correct bar passes in both languages, signed in and out, menus closed and open`, () => {
    for (const lang of ["fr", "en"]) {
      for (const state of ["signed-in", "signed-out"]) {
        const document = open(site, lang, state);
        assert.deepStrictEqual(checkHeaderBar(document, expectation(site, lang, state)), []);
        document.querySelectorAll("header [hidden]").forEach((panel) => (panel.hidden = false));
        assert.deepStrictEqual(checkHeaderBar(document, expectation(site, lang, state)), []);
      }
    }
  });
}

test("owner picture: stop after the language, account data and sign-out outside identity", () => {
  const { document } = new JSDOM(read("owner-picture.html")).window;
  const found = checkHeaderBar(document, expectation("remote", "en", "signed-in")).map((f) => `${f.ruleId} ${f.message}`);
  for (const expected of [
    'header-bar/HB-1 "Stop all remote control" (safety) stands after "Language: English" (language).',
    'header-bar/HB-5 Account data "person@example.org" is outside the identity panel.',
    'header-bar/HB-5 Sign-out "Sign out" is outside the identity panel.'
  ]) assert.ok(found.includes(expected), `${expected}\nnot in\n${found.join("\n")}`);
});

test("order: a stop or a service moved between language and identity gives HB-1 and nothing else", () => {
  const after = (name) => (_, get) => get("Language").parentElement.after(get(name));
  assert.deepStrictEqual(check("remote", after("Stop all")), [
    'header-bar/HB-1 "Stop all remote control" (safety) stands after "Language: English" (language).'
  ]);
  assert.deepStrictEqual(check("pages", after("Share")), [
    'header-bar/HB-1 "Share" (services) stands after "Language: English" (language).'
  ]);
});

test("each defect fails with its own message", () => {
  const insert = (html) => (_, get) => get("Language").parentElement.insertAdjacentHTML("beforebegin", html);
  const cases = [
    [(document) => document.querySelector("header").remove(), "HB-1 No header bar found."],
    [(document) => document.body.append(document.createElement("header")), "HB-1 2 header bars found, one is allowed."],
    [(_, get) => get("Stop all").remove(), 'HB-1 Control "Stop all remote control" (safety) is missing.'],
    [(_, get) => (get("Stop all").hidden = true), 'HB-1 Control "Stop all remote control" (safety) is missing.'],
    [(_, get) => get("Stop all").after(get("Stop all").cloneNode(true)), 'HB-1 Control "Stop all remote control" (safety) is repeated.'],
    [insert('<a href="/docs">Docs</a>'), 'HB-9 Control "Docs" is not declared for this site.'],
    [insert('<span tabindex="0">Docs</span>'), 'HB-9 Control "Docs" is not declared for this site.'],
    [insert("<p>person@example.org</p>"), 'HB-5 Account data "person@example.org" is outside the identity panel.'],
    [insert("<p>Connected</p>"), 'HB-2 Text "Connected" is not allowed in the bar.'],
    [(_, get) => (get("Stop all").disabled = true), 'HB-3 Safety "Stop all remote control" is disabled.']
  ];
  for (const [change, message] of cases) assert.deepStrictEqual(check("remote", change), [`header-bar/${message}`]);
});

test("rule header-bar-order: reads the design-system classes without an expectation", async () => {
  const chrome = (...parts) => `<main><div class="st-appChrome"><header class="st-appHeader">${parts.join("")}</header></div></main>`;
  const part = (name, label) => `<div class="st-appChrome__${name}"><button>${label}</button></div>`;
  const [language, identity] = [part("localeWrap", "FR"), part("identity", "PE")];
  const menu = '<button class="st-appChrome__burgerTrigger">Menu</button>';
  const run = async (html) => (await audit({ kind: "html", value: html }, { rules: [headerBarRule] })).findings;
  assert.deepStrictEqual(await run(chrome(menu, part("extraSelectors", "Share"), part("safety", "Stop"), language, identity)), []);
  assert.deepStrictEqual(await run("<header><button>Any</button></header>"), []);
  for (const wrong of [
    chrome(language, identity, menu),
    chrome(menu, language, part("extraSelectors", "Share"), identity),
    chrome(menu, language, language, identity)
  ]) assert.deepStrictEqual((await run(wrong)).map((finding) => finding.ruleId), ["header-bar-order"]);
});
