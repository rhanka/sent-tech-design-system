import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gamesValues } from "@sentropic/design-system-theme-games";

function hexChannels(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  return hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16) / 255);
}

function luminance(srgb) {
  const channels = srgb
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground, background) {
  const first = luminance(hexChannels(foreground));
  const second = luminance(typeof background === "string" ? hexChannels(background) : background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const textPairs = [
  ["semantic-text-inverse", "semantic-surface-inverse"],
  ["semantic-action-primaryText", "semantic-action-primary"],
  ["component-tag-neutralText", "component-tag-neutralBackground"],
  ["semantic-text-primary", "component-card-background"],
  ["semantic-text-primary", "component-input-background"],
  ["semantic-game-room-text", "semantic-game-room-shade"],
  ["semantic-game-ivory-text", "semantic-game-ivory-light"],
  ["semantic-game-ivory-text", "semantic-game-ivory-dark"],
  ["semantic-game-ivory-textSoft", "semantic-game-ivory-light"],
  ["semantic-game-ivory-textSoft", "semantic-game-ivory-dark"],
  ["semantic-game-brass-text", "semantic-game-brass-light"],
  ["semantic-game-brass-text", "semantic-game-brass-dark"],
];
const nonTextPairs = [
  ["semantic-border-strong", "semantic-surface-default"],
  ["semantic-border-interactive", "semantic-surface-default"],
  ["semantic-game-mark-rim", "semantic-game-mark-fill"],
  ["semantic-game-focus-halo", "semantic-game-focus-line"],
];

const baseCss = readFileSync(new URL("../../themes/css/sent-tech.css", import.meta.url), "utf8");
const baseDanger = [...baseCss.matchAll(/^  --st-semantic-action-danger: (.*);$/gm)]
  .map(([, color]) => color);
const dangerBackgrounds = {
  light: { source: "#dc2626", srgb: "#dc2626" },
  // The base dark OKLCH color converted to sRGB without eight-bit quantization.
  dark: { source: "oklch(64% 0.19 25)", srgb: [0.913372, 0.311991, 0.303045] },
};
// Preserve the pinned Games colors and record the inherited pairs below 4.5:1.
const dangerBelowAA = {
  "house/day/dark": 3.54,
  "house/evening/light": 3.45,
  "teen/day/light": 4.46,
  "teen/day/dark": 3.40,
  "teen/evening/light": 3.63,
};

test("Sent Tech danger colors match the contrast test inputs", () => {
  assert.deepEqual(baseDanger, [
    dangerBackgrounds.light.source,
    dangerBackgrounds.dark.source,
    dangerBackgrounds.dark.source,
  ]);
});

for (const [age, modes] of Object.entries(gamesValues)) {
  for (const [mode, values] of Object.entries(modes)) {
    test(`${age}/${mode} meets WCAG contrast for text, markers and focus`, () => {
      const value = (role) => values[`--st-${role}`];
      const check = (ink, ground, min) => {
        const ratio = contrast(value(ink), value(ground));
        assert.ok(ratio >= min, `${ink} on ${ground}: ${ratio.toFixed(2)}:1 (minimum ${min}:1)`);
      };
      for (const [ink, ground] of textPairs) check(ink, ground, 4.5);
      for (const [ink, ground] of nonTextPairs) check(ink, ground, 3);
      for (const surface of ["default", "subtle", "raised"]) {
        check("component-link-text", `semantic-surface-${surface}`, 4.5);
        for (const role of ["primary", "secondary", "muted"]) {
          check(`semantic-text-${role}`, `semantic-surface-${surface}`, 4.5);
        }
      }
      for (const role of ["success", "warning", "error", "info"]) {
        check(`semantic-feedback-${role}`, "semantic-surface-default", 4.5);
      }
      for (let category = 1; category <= 8; category++) {
        check(`semantic-data-category${category}`, "semantic-surface-default", 3);
      }
    });

    test(`${age}/${mode} checks danger button text on both Sent Tech base modes`, () => {
      for (const [baseMode, { srgb }] of Object.entries(dangerBackgrounds)) {
        const ratio = contrast(values["--st-semantic-text-inverse"], srgb);
        const label = `${age}/${mode}/${baseMode}`;
        if (Object.hasOwn(dangerBelowAA, label)) {
          assert.equal(Number(ratio.toFixed(2)), dangerBelowAA[label], label);
        } else {
          assert.ok(ratio >= 4.5, `${label}: ${ratio.toFixed(2)}:1 (minimum 4.5:1)`);
        }
      }
    });
  }
}
