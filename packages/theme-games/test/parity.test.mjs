import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gamesHouseSpring, gamesValues } from "@sentropic/design-system-theme-games";
import { buildGamesCss } from "../scripts/build-css.mjs";

const fixture = readFileSync(new URL("./fixtures/games-6211e17e.css", import.meta.url));
const css = readFileSync(new URL("../css/games.css", import.meta.url), "utf8");
const pin = "6211e17e200c2024b8d68e867bc6e4de4ad20072";
const pinnedStylesheetHash = "6774cdae1323050801cec6d6f317ac1929b72245c430becf4bf213df56402edb";
const snapshotHash = "82475a92eb8982eead6b6eaa14c9b11420d2c999018d80c4bccf9e0f3995f9e8";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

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

const source = readSource(fixture.toString("utf8"));

for (const [age, modes] of Object.entries(gamesValues)) {
  for (const [mode, actual] of Object.entries(modes)) {
    test(`${age}/${mode} matches every pinned declaration`, () => {
      assert.deepEqual(actual, source[age][mode]);
    });
  }
}

test("the packaged CSS is generated from the four value sets and retains the pinned spring", () => {
  assert.equal(css, buildGamesCss());
  assert.equal(gamesHouseSpring, source.spring);
});

test("the pinned snapshot has its original SHA-256", () => {
  assert.equal(sha256(fixture), snapshotHash);
});

test("the fixture matches the pinned source in the supplied checkout", {
  skip: !process.env.GAMES_SOURCE_REPO,
}, () => {
  const upstream = execFileSync("git", ["-C", process.env.GAMES_SOURCE_REPO, "show", `${pin}:src/shell/theme/games.css`], { encoding: "utf8" });
  assert.equal(sha256(upstream), pinnedStylesheetHash);
  assert.equal(fixture.toString("utf8").trimEnd(), upstream.slice(0, upstream.indexOf(".g-theme {")).trimEnd());
});
