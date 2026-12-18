import { expect, it } from "vitest";
import postcss from "postcss";
import { focusTheme } from "../scripts/focus-theme.mjs";

it("deduplicates only unchanged theme properties in both dark rules", () => {
  const theme = '[data-st-theme="sent-tech"]';
  const dark = "--st-same: red; --st-ink: white; --st-priority: red !important; --st-chain: blue; --st-chain: red;";
  const result = postcss.parse(focusTheme(`
    /* A closing brace } before the theme must not end the base rule. */
    .other { --st-ink: white }
    ${theme} { --st-same: red; --st-ink: black; --st-priority: red; --st-chain: red; }
    @media (prefers-color-scheme: dark) {
      color-scheme: dark;
      :root:not([data-color-mode="light"]) { ${dark} }
    }
    :root[data-color-mode="dark"] { color-scheme: dark; ${dark} }
    .override { --st-same: red; }
  `));
  const rules = new Map<string, string[]>();
  result.walkRules(rule => {
    rules.set(rule.selector, rule.nodes.map(node => node.toString()));
  });
  const expected = ["color-scheme: dark", "--st-ink: white", "--st-priority: red !important", "--st-chain: blue", "--st-chain: red"];
  expect(rules.get(theme + ':not([data-color-mode="light"])')).toEqual(expected);
  expect(rules.get(theme + '[data-color-mode="dark"]')).toEqual(expected);
  expect(rules.get(".override")).toEqual(["--st-same: red"]);
  expect(rules.get(theme)).toContain("--st-same: red");
});
