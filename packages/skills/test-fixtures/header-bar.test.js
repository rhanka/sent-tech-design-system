import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { audit, checkHeaderBar } from "../dist/index.js";
import { headerBarRule } from "../dist/rules/index.js";

const HB = "header-bar/HB-";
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
const check = (site, change, declared = {}) => {
  const document = open(site);
  change(document, (name) => document.querySelector(`header [aria-label^="${name}"]`));
  return checkHeaderBar(document, { ...expectation(site, "en", "signed-in"), ...declared }).map(({ ruleId, message }) => `${ruleId} ${message}`);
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
  // The brand link is outside the crop of the picture: the fixture adds it.
  assert.deepStrictEqual(found, [
    'header-bar/HB-5 Account data "person@example.org" is outside the identity panel.',
    'header-bar/HB-5 Account data "Example" is outside the identity panel.',
    'header-bar/HB-1 "Stop all remote control" (safety) stands after "Language: English" (language).',
    'header-bar/HB-3 Safety label "Stop all remote control" is not 1 to 3 words that start its name.',
    'header-bar/HB-5 Sign-out "Sign out" is outside the identity panel.',
    'header-bar/HB-1 Control "Account of Person Example" (identity) is missing.'
  ]);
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

const LEAK = `${HB}5 Sign-out "Sign out" is outside the identity panel.`;
const MISSING = `${HB}1 Control "Stop all remote control" (safety) is missing.`;
const undeclared = (name) => `${HB}9 Control "${name}" is not declared for this site.`;
const insert = (html) => (_, get) => get("Language").parentElement.insertAdjacentHTML("beforebegin", html);
const each = (site, cases) => {
  for (const [change, expected, declared] of cases) assert.deepStrictEqual(check(site, change, declared), expected, String(change));
};

test("identity panel: its owner is proven by aria-controls or by its zone, never by its position", () => {
  const id = (document, name) => document.getElementById(name);
  const button = "<button>Sign out</button>";
  const before = (keep) => (document, get) => {
    const panel = id(document, "account");
    get("Account").before(panel);
    panel.setAttribute("role", "menu");
    if (!keep) get("Account").removeAttribute("aria-controls");
  };
  const person = [`${HB}5 Account data "Example" is outside the identity panel.`,
    `${HB}5 Account data "person@example.org" is outside the identity panel.`,
    `${HB}5 Account data "Example" is outside the identity panel.`, LEAK];
  each("remote", [
    [(_, get) => get("Account").parentElement.insertAdjacentHTML("afterend", `<div role="menu">${button}</div>`), [LEAK]],
    [(_, get) => get("Account").insertAdjacentHTML("afterend", `<div role="menu" hidden>${button}</div>`), [LEAK]],
    [before(true), []],
    [before(false), person],
    [(document, get) => get("Account").parentElement.classList.add("st-appChrome__identity") || before(false)(document, get), []],
    [(_, get) => get("Language").setAttribute("aria-controls", "languages account"), person],
    // Panels drawn elsewhere in the page.
    [(document) => document.body.append(id(document, "account")), []],
    [(document) => document.body.append(id(document, "languages")) || id(document, "languages").insertAdjacentHTML("beforeend", button), [LEAK]],
    [(document, get) => id(document, "languages").remove() || get("Language").setAttribute("aria-expanded", "true"),
      [`${HB}8 The open menu of "Language: English" cannot be read.`]]
  ]);
});

test("identity panel: it may hold account data and one sign-out, every other rule applies to it", () => {
  const add = (html) => (document) => document.getElementById("account").insertAdjacentHTML("beforeend", html);
  const safety = '<button aria-label="Stop all remote control"></button>';
  const repeated = (name) => [`${HB}1 Control "${name}" is repeated in a menu.`];
  each("remote", [
    [add(safety), repeated("Stop all remote control")],
    [add("<button>Sign out</button>"), repeated("Sign out")],
    [add("<iframe></iframe>"), [`${HB}9 Element "iframe" cannot be read.`]],
    [(document) => (document.querySelector("#account button").disabled = true), [`${HB}1 Control "Sign out" (identity) cannot be used.`]],
    // The navigation drawer repeats the bar, never the safety button.
    [(document) => document.querySelector(".brand").insertAdjacentHTML("afterend",
      `<button aria-label="Menu" aria-controls="drawer"></button><div id="drawer">${safety}</div>`), repeated("Stop all remote control"), { navigation: ["Menu"] }]
  ]);
  const drawer = (state) => (document, get) => {
    get("Menu").setAttribute("aria-controls", "drawer");
    get("Menu").insertAdjacentHTML("afterend", '<div id="drawer"><a href="/documents">Documents</a><button aria-label="Share"></button></div>');
    document.getElementById("drawer").append(get("Account").cloneNode(true));
    document.querySelector("#drawer button").disabled = state === "dead";
  };
  each("pages", [[drawer("live"), []], [drawer("dead"), [`${HB}1 Control "Share" (services) cannot be used.`]]]);
});

test("reading: shadow roots are read, and what cannot be read is a finding", () => {
  const shadow = (mode) => (document, get) => {
    insert("<my-share></my-share>")(document, get);
    document.querySelector("my-share").attachShadow({ mode }).innerHTML = '<button aria-label="Share"></button>';
  };
  each("remote", [
    [shadow("open"), [undeclared("Share")]],
    [shadow("closed"), [`${HB}9 Element "my-share" cannot be read.`]],
    [insert("<iframe></iframe>"), [`${HB}9 Element "iframe" cannot be read.`]],
    [insert('<div contenteditable="" aria-label="Docs"></div>'), [undeclared("Docs")]],
    ...["menuitemcheckbox", "menuitemradio", "option", "treeitem"].map((role) => [insert(`<b role="${role}">Docs</b>`), [undeclared("Docs")]])
  ]);
});

test("hidden: a control hidden inline or from assistive technology is absent, what the eye sees is still checked", () => {
  each("remote", [
    [(_, get) => (get("Stop all").style.display = "none"), [MISSING]],
    [(_, get) => (get("Stop all").style.visibility = "hidden"), [MISSING]],
    [(_, get) => get("Stop all").setAttribute("aria-hidden", "true"), [MISSING]],
    ...['aria-hidden="true"', "inert"].flatMap((mute) => [
      [insert(`<p ${mute}>Connected</p>`), [`${HB}2 Text "Connected" is not allowed in the bar.`]],
      [insert(`<span ${mute}><button>Docs</button></span>`), [undeclared("Docs")]]
    ]),
    [insert('<p aria-hidden="true">Example</p>'), [`${HB}5 Account data "Example" is outside the identity panel.`]]
  ]);
});

test("words: brand text is allowed, a declared name is not account data", () => {
  const link = (name) => insert(`<nav><a href="/x">${name}</a></nav>`);
  const first = (change) => (document, get) => change(document, get) ?? document.querySelector(".brand").after(document.querySelector("nav"));
  each("remote", [
    [(document) => document.querySelector(".brand").insertAdjacentHTML("beforebegin", "<span>Sentropic Remote</span>"), []],
    [insert("<p>Sentropic</p>"), [`${HB}2 Text "Sentropic" is not allowed in the bar.`]],
    [first(link("Examples")), [], { navigation: ["Examples"] }],
    [first(link("Example")), [], { navigation: ["Example"] }],
    [first(link("Sign out")), [LEAK], { navigation: ["Sign out"] }],
    [(_, get) => (get("Account").textContent = "Person Example"), [`${HB}5 Identity shows "Person Example" and not initials.`]],
    [(_, get) => (get("Language").textContent = "English"), [`${HB}2 Language shows "English" and not its code.`]],
    [(_, get) => (get("Stop all").textContent = "Stop all remote control"),
      [`${HB}3 Safety label "Stop all remote control" is not 1 to 3 words that start its name.`]],
    [(document) => document.getElementById("languages").append(document.querySelector(".safety").cloneNode(true)),
      [`${HB}1 Control "Stop all remote control" is repeated in a menu.`]]
  ]);
});

test("names: each source of an accessible name is read, and a dead control does not count as usable", () => {
  const share = (html) => (_, get) => (get("Share").outerHTML = html);
  const unusable = (name, zone) => [`${HB}1 Control "${name}" (${zone}) cannot be used.`];
  each("pages", [
    [share('<span id="s" hidden>Share</span><button aria-labelledby="s"></button>'), []],
    [share('<label for="s" hidden>Share</label><input id="s" type="checkbox">'), []],
    [share('<button><img alt="Share"></button>'), []],
    [share('<button title="Share"></button>'), []],
    [(document) => (document.querySelector(".brand").outerHTML = '<a href="/"><img alt="Sentropic"> <span>Pages, home</span></a>'), []],
    [(_, get) => get("Share").append("Share"), [`${HB}2 Service "Share" shows the text "Share".`]],
    [(_, get) => (get("Share").disabled = true), unusable("Share", "services")],
    [(_, get) => (get("Share").disabled = true) && get("Share").setAttribute("aria-busy", "true"), []],
    [(document) => document.querySelector("nav a").removeAttribute("href"), unusable("Documents", "navigation")],
    [(document) => (document.querySelector("nav a").outerHTML = '<a tabindex="0">Documents</a>'), unusable("Documents", "navigation")],
    [(_, get) => (get("Share").title = "person@example.org"), [`${HB}5 Account data "person@example.org" is outside the identity panel.`]],
    [(_, get) => (get("Account").tabIndex = -1), unusable("Account of Person Example", "identity")]
  ]);
});

test("rule header-bar-order: reads the design-system classes without an expectation", async () => {
  const chrome = (...parts) => `<main><div class="st-appChrome"><header class="st-appHeader">${parts.join("")}</header></div></main>`;
  const part = (name, label) => `<div class="st-appChrome__${name}"><button>${label}</button></div>`;
  const [language, identity] = [part("localeWrap", "FR"), part("identity", "PE")];
  const menu = '<button class="st-appChrome__burgerTrigger">Menu</button>';
  const run = async (html) => (await audit({ kind: "html", value: html }, { rules: [headerBarRule] })).findings;
  assert.deepStrictEqual(await run(chrome(menu, part("extraSelectors", "Share"), part("colorMode", "Light"), language, identity)), []);
  assert.deepStrictEqual(await run("<header><button>Any</button></header>"), []);
  for (const wrong of [
    chrome(language, identity, menu),
    chrome(menu, language, part("extraSelectors", "Share"), identity),
    chrome(menu, language, language, identity),
    chrome(part("safety", "Stop"), language, identity),
    chrome(language, part("colorMode", "Dark"), identity),
    chrome(`<div class="st-appHeader__logo"><a href="/">One</a><a href="/">Two</a></div>`, language, identity),
    chrome(language, `<div role="menu">${part("safety", "Stop")}</div>`, identity),
    chrome(identity, language),
    chrome(chrome(language, identity, menu)),
    chrome(language, "<my-menu></my-menu>", identity)
  ]) assert.deepStrictEqual((await run(wrong)).map((finding) => finding.ruleId), ["header-bar-order"]);
});

test("colour mode precedes language and a stop action belongs inside identity", () => {
  const bar = (action) => new JSDOM(`<header><a href="/">Site</a>
    <button aria-label="Appearance"></button><button aria-label="Language">FR</button>
    <div class="st-appChrome__identity"><button aria-label="Account">AB</button>${action}</div>
    </header>`).window.document;
  const expected = { brand: "Site", colorMode: "Appearance", language: "Language", identity: "Account", stop: "Stop" };
  assert.deepStrictEqual(checkHeaderBar(bar('<div role="menu"><button>Stop</button></div>'), expected), []);
  assert.deepStrictEqual(checkHeaderBar(bar("<button>Stop</button>"), expected).map(f => f.ruleId), ["header-bar/HB-3"]);
});
