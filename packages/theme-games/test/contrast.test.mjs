import assert from "node:assert/strict";
import test from "node:test";
import { gamesValues } from "@sentropic/design-system-theme-games";

function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const channels = hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground, background) {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const textPairs = [
  ["semantic-text-inverse", "semantic-surface-inverse"],
  ["semantic-action-primaryText", "semantic-action-primary"],
  ["component-link-text", "semantic-surface-default"],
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
        for (const role of ["primary", "secondary", "muted"]) {
          check(`semantic-text-${role}`, `semantic-surface-${surface}`, 4.5);
        }
      }
    });
  }
}
