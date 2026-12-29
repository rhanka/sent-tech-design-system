import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gamesHouseSpring, gamesValues } from "@sentropic/design-system-theme-games";
import { buildGamesCss } from "../scripts/build-css.mjs";

const fixture = readFileSync(new URL("./fixtures/games-6211e17e.css", import.meta.url), "utf8");
const css = readFileSync(new URL("../css/games.css", import.meta.url), "utf8");
const pin = "6211e17e200c2024b8d68e867bc6e4de4ad20072";

function declarations(body) {
  return Object.fromEntries([...body.matchAll(/^\s*(--st-[\w-]+): (.*);$/gm)].map(([, name, value]) => [name, value]));
}

function readSource(source) {
  const rules = [...source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(:root[^{}]*)\{([^{}]+)\}/g)];
  const values = (selector) => Object.assign({}, ...rules.filter(([, head]) => head.trim() === selector).map(([, , body]) => declarations(body)));
  const houseDay = { ...declarations(rules[0][2]), ...declarations(rules[3][2]), ...values(":root,\n:root[data-color-mode]") };
  const houseEvening = { ...houseDay, ...values(':root[data-color-mode="dark"]') };
  const teen = values(':root[data-age="11-14"]');

  return {
    house: { day: houseDay, evening: houseEvening },
    teen: {
      day: { ...houseDay, ...teen },
      evening: { ...houseEvening, ...teen, ...values(':root[data-age="11-14"][data-color-mode="dark"]') },
    },
    spring: declarations(rules[1][2])["--st-semantic-game-motion-easing"],
  };
}

const source = readSource(fixture);
const differences = {
  "house/day": {
    // The requested inverse ink needs a light surface for an accessible pair.
    "--st-semantic-text-inverse": ["#fffaf0", "#2c1a0f"],
    "--st-semantic-surface-inverse": ["#2c1a0f", "#fffaf0"],
  },
  "teen/day": {
    // The pinned source inherits the house spring. The teen brief asks for its own curve.
    "--st-semantic-game-motion-easing": ["cubic-bezier(.34, 1.5, .64, 1)", "cubic-bezier(.2, .8, .2, 1)"],
  },
};
differences["teen/evening"] = differences["teen/day"];

for (const [age, modes] of Object.entries(gamesValues)) {
  for (const [mode, actual] of Object.entries(modes)) {
    const label = `${age}/${mode}`;
    test(`${label} matches every pinned declaration with the documented exceptions`, () => {
      const expected = source[age][mode];
      assert.equal(Object.keys(expected).length, age === "house" ? 83 : 95);
      const changed = Object.fromEntries([...new Set([...Object.keys(expected), ...Object.keys(actual)])]
        .filter((key) => expected[key] !== actual[key])
        .map((key) => [key, [expected[key], actual[key]]]));
      assert.deepEqual(changed, differences[label] ?? {});
    });
  }
}

test("the packaged CSS is generated from the four value sets and retains the house spring", () => {
  assert.equal(css, buildGamesCss());
  assert.equal(gamesHouseSpring, source.spring);
});

test("the fixture matches the pinned source in the supplied checkout", {
  skip: !process.env.GAMES_SOURCE_REPO,
}, () => {
  const upstream = execFileSync("git", ["-C", process.env.GAMES_SOURCE_REPO, "show", `${pin}:src/shell/theme/games.css`], { encoding: "utf8" });
  assert.equal(fixture.trimEnd(), upstream.slice(0, upstream.indexOf(".g-theme {")).trimEnd());
});
