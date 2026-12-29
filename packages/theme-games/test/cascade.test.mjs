import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gamesHouseSpring, gamesValues } from "@sentropic/design-system-theme-games";

const games = readFileSync(new URL("../css/games.css", import.meta.url), "utf8");
const base = readFileSync(new URL("../../themes/css/sent-tech.css", import.meta.url), "utf8");
const scope = ':is([data-st-theme="games"], [data-theme="games"])';
const ageSelectors = { house: ':not([data-age="11-14"])', teen: '[data-age="11-14"]' };
const dark = '[data-color-mode="dark"]';
const automatic = ':not([data-color-mode])';
const baseDay = '[data-st-theme="sent-tech"]';
const baseDark = ":root" + dark;
const baseAutomatic = ':root:not([data-color-mode="light"])';
const easing = "--st-semantic-game-motion-easing";

function readRules(css) {
  return [...css.matchAll(/^ *(?![/*@\s])([^{}]+)\{([^{}]+)\}/gm)].flatMap(([, selectors, body]) =>
    // A comma in :is() is part of its selector. Only the spring rule lists selectors on separate lines.
    selectors.trim().split(/,\n\s*/).map((selector) => ({
      selector,
      specificity: (selector.replace(scope, '[data-theme="games"]').match(/\[|:root/g) ?? []).length,
      values: Object.fromEntries([...body.matchAll(/^\s*((?:--st-[\w-]+|color-scheme)): (.*);$/gm)]
        .map(([, name, value]) => [name, value])),
    })));
}

function cascade(rules, matching, inherited = {}) {
  const ordered = rules.filter(({ selector }) => matching.includes(selector))
    .sort((first, second) => first.specificity - second.specificity);
  return Object.assign({}, inherited, ...ordered.map(({ values }) => values));
}

const gamesRules = readRules(games);
const baseRules = readRules(base);
const gamesProperties = new Set(Object.values(gamesValues).flatMap((modes) =>
  Object.values(modes).flatMap(Object.keys)));

function assertGamesValues(values, age, mode) {
  const expected = gamesValues[age][mode];
  for (const name of gamesProperties) {
    assert.equal(values[name], expected[name] ?? "initial", `${age}/${mode} ${name}`);
  }
  assert.equal(values["color-scheme"], mode === "evening" ? "dark" : "light");
}

test("day and both evening rules define the full overlay in either stylesheet order", () => {
  for (const [age, selector] of Object.entries(ageSelectors)) {
    const game = scope + selector;
    for (const [mode, baseSelector, qualifier] of [
      ["day", baseDay, ""],
      ["evening", baseDark, dark],
      ["evening", baseAutomatic, automatic],
    ]) {
      const rule = gamesRules.find(({ selector }) => selector === game + qualifier);
      assertGamesValues(rule?.values ?? {}, age, mode);
      for (const rules of [[...baseRules, rule], [rule, ...baseRules]]) {
        const values = cascade(rules, [baseDay, baseSelector, game + qualifier]);
        assertGamesValues(values, age, mode);
        assert.ok(values["--st-spacing-4"]);
      }
    }
  }
});

test("nested house and teen scopes reset each other's values in both directions", () => {
  const palettes = gamesRules.filter(({ values }) => values["color-scheme"]);
  for (const [outer, inner] of [["house", "teen"], ["teen", "house"]]) {
    const outerSelector = scope + ageSelectors[outer] + dark;
    const innerSelector = scope + ageSelectors[inner];
    const parent = cascade(palettes, [outerSelector]);
    assertGamesValues(parent, outer, "evening");
    const child = cascade(palettes, [innerSelector], parent);
    assertGamesValues(child, inner, "day");
  }
});

test("linear() wins over the fallback for both ages in each mode", () => {
  for (const selector of Object.values(ageSelectors)) {
    const day = scope + selector;
    for (const mode of ["", dark, automatic]) {
      assert.equal(cascade(gamesRules, [day, day + mode])[easing], gamesHouseSpring);
    }
  }
});
