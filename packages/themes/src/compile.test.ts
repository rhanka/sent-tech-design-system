import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import postcss from "postcss";
import { createComponent, foundation, semantic } from "@sentropic/design-system-tokens";
import { compileTheme, compileThemeStyleTag, compileThemeWithModes, validateCompileOptions } from "./compile.js";
import { sentTechTheme } from "./themes/sent-tech.js";
import { assertTenantTheme } from "./schema.js";

/**
 * Record the length of every string handed to `String.prototype.trim` while
 * `run` executes. `trim()` copies the whole string, so this is the observation
 * that proves a metadata guard runs on the length read and not after the copy.
 */
function trimLengthsDuring(run: () => void): number[] {
  const originalTrim = String.prototype.trim;
  const lengths: number[] = [];
  String.prototype.trim = function (this: string): string {
    lengths.push(this.length);
    return originalTrim.call(this);
  };
  try {
    run();
  } finally {
    String.prototype.trim = originalTrim;
  }
  return lengths;
}

describe("compileTheme", () => {
  it("compiles a tenant theme into scoped CSS variables", () => {
    const css = compileTheme(sentTechTheme);
    expect(css).toContain('[data-st-theme="sent-tech"]');
    expect(css).toContain("--st-foundation-font-sans:");
    expect(css).toContain("--st-semantic-action-primary:");
    expect(css).toContain("--st-component-chat-composerSurface:");
  });

  it.each([
    ['[data-st-theme="sent-tech"]', "st"],
    ['[data-st-theme="sent-tech"][data-st-theme-namespace="st"]', "st"],
    ['[data-st-theme="sent-tech"][data-st-theme-namespace="acme"]', "acme"],
  ])("applies base typography on the provider scope %s", (selector, namespace) => {
    const css = postcss.parse(compileTheme(sentTechTheme, { selector, namespace }));
    const rule = css.first;
    expect(rule?.type).toBe("rule");
    if (rule?.type !== "rule") throw new Error("Expected a theme scope rule");
    expect(rule.selector).toBe(selector);
    const declarations = Object.fromEntries(
      rule.nodes.filter((node) => node.type === "decl").map(({ prop, value }) => [prop, value])
    );
    expect(declarations).toMatchObject({
      "font-family": `var(--${namespace}-font-sans)`,
      "line-height": "1.5",
      color: `var(--${namespace}-semantic-text-primary)`,
    });
    expect(declarations[`--${namespace}-font-sans`]).toContain("Inter");
    expect(declarations[`--${namespace}-semantic-text-primary`]).toBeTruthy();
    expect(declarations).not.toHaveProperty("margin");
  });

  it("emits the icon tokens with the default render, and a theme override", () => {
    const base = compileTheme(sentTechTheme);
    expect(base).toContain("--st-component-icon-strokeWidth: 2.25;");
    expect(base).toContain("--st-component-icon-color: currentColor;");

    const css = compileTheme({
      id: "icon-override",
      label: "Icon override",
      mode: "light",
      tokens: {
        foundation,
        semantic,
        component: createComponent(semantic, { ...foundation, icon: { strokeWidth: "1.5", color: "rgb(0 90 200)" } })
      }
    });
    expect(css).toContain('[data-st-theme="icon-override"]');
    expect(css).toContain("--st-component-icon-strokeWidth: 1.5;");
    expect(css).toContain("--st-component-icon-color: rgb(0 90 200);");
  });

  it("wraps the compiled CSS body in a style tag without asserting on the tag itself", () => {
    const tag = compileThemeStyleTag(sentTechTheme);
    expect(tag.startsWith('<style data-st-theme-style="sent-tech">\n')).toBe(true);
    expect(tag.endsWith("</style>")).toBe(true);
    // Exactly one closing tag: the wrapper's own. The body must not add one.
    expect(tag.match(/<\/style>/gi)).toHaveLength(1);
    expect(tag).toContain(compileTheme(sentTechTheme));
  });

  it("rejects malformed themes", () => {
    expect(() => compileTheme({ id: "", label: "Broken", mode: "light", tokens: {} })).toThrow(
      "Theme id is required"
    );
  });

  it("keeps explorer-only properties out of all shared CSS, including the Focus kit theme", () => {
    for (const id of ["sent-tech", "entropic", "forge"]) {
      const css = readFileSync(join(process.cwd(), "css", `${id}.css`), "utf8");
      expect(css, id).not.toMatch(/--st-(?:component-(?:lineage|hoverCard)-|semantic-text-inverseSecondary:)/);
    }
  });

  it("exports build-time CSS for Forge low-coupling integration", () => {
    const css = readFileSync(join(process.cwd(), "css", "forge.css"), "utf8");
    expect(css).toContain('[data-st-theme="forge"]');
    expect(css).toContain("--st-foundation-font-sans");
    expect(css).toContain("--st-semantic-action-primary");
    expect(css).toContain("--st-component-dataTable-headerBackground");
    expect(css).toContain("font-family: var(--st-font-sans);");
  });

  it("emits DE-2/DE-3 link tokens and preserves v1 edgeStroke & DC-2c flow stroke widths on compiled themes", () => {
    const css = compileTheme(sentTechTheme);
    expect(css).toContain("--st-component-diagramScene-edgeStroke: #64748b;");
    expect(css).toContain("--st-component-diagramScene-linkStroke: #0f172a;");
    expect(css).toContain("--st-component-diagramScene-linkStrokeWidth: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-linkRelatedStrokeWidth: 3.5px;");
    expect(css).toContain("--st-component-diagramScene-linkEmphasisStroke: #001f33;");
    expect(css).toContain("--st-component-diagramScene-linkEmphasisStrokeWidth: 5px;");
    expect(css).toContain("--st-component-diagramScene-edgeCornerRadius: 16px;");
    expect(css).toContain("--st-component-diagramScene-edgeLabelSize: 18px;");
    expect(css).toContain("--st-component-diagramScene-zoneGutter: 96px;");
    expect(css).toContain("--st-component-diagramScene-flowStrokeWidth: 1.5px;");
    expect(css).toContain("--st-component-diagramScene-flowRelatedStrokeWidth: 2px;");
    expect(css).toContain("--st-component-diagramScene-flowPrimaryStrokeWidth: 2.5px;");

    for (const id of ["sent-tech", "entropic", "forge"] as const) {
      const diskCss = readFileSync(join(process.cwd(), "css", `${id}.css`), "utf8");
      expect(diskCss, `${id}.css edgeStroke`).toContain("--st-component-diagramScene-edgeStroke: #64748b;");
      expect(diskCss, `${id}.css linkStroke`).toContain("--st-component-diagramScene-linkStroke: #0f172a;");
      expect(diskCss, `${id}.css dark linkStroke`).toContain("--st-component-diagramScene-linkStroke: oklch(96% 0.005 250);");
      expect(diskCss, `${id}.css linkStrokeWidth`).toContain("--st-component-diagramScene-linkStrokeWidth: 3.5px;");
      expect(diskCss, `${id}.css linkRelatedStrokeWidth`).toContain("--st-component-diagramScene-linkRelatedStrokeWidth: 3.5px;");
      expect(diskCss, `${id}.css linkPrimaryStrokeWidth`).toContain("--st-component-diagramScene-linkPrimaryStrokeWidth: 3.5px;");
      expect(diskCss, `${id}.css diagramTone category1 accent`).toContain("--st-component-diagramTone-category1-accent: #4E79A7;");
      expect(diskCss, `${id}.css dark diagramTone category1 accent`).toContain("--st-component-diagramTone-category1-accent: oklch(60% 0.08 242);");
      expect(diskCss, `${id}.css diagramTone category1 zoneSurface`).toContain("--st-component-diagramTone-category1-zoneSurface:");
      expect(diskCss, `${id}.css archimate businessFill`).toContain("--st-component-diagramArchimate-businessFill:");
      expect(diskCss, `${id}.css archimate nodeWidth`).toContain("--st-component-diagramArchimate-nodeWidth: 260px;");
    }
  });
});

describe("tenant theme metadata is bounded before it is copied", () => {
  // The longest accepted metadata: the label bound is the larger of the two.
  const MAX_METADATA_LENGTH = 120;
  const oversized = (character: string) => character.repeat(1_000_000);

  it("refuses an oversized id and an oversized label on their length read", () => {
    const idLengths = trimLengthsDuring(() => {
      expect(() =>
        assertTenantTheme({ id: oversized("a"), label: "Probe", mode: "light", tokens: {} })
      ).toThrow(/Theme id must match/);
    });
    expect(idLengths.filter((length) => length > MAX_METADATA_LENGTH)).toEqual([]);

    const labelLengths = trimLengthsDuring(() => {
      expect(() =>
        assertTenantTheme({ id: "probe", label: oversized("b"), mode: "light", tokens: {} })
      ).toThrow(/Theme label must be printable/);
    });
    expect(labelLengths.filter((length) => length > MAX_METADATA_LENGTH)).toEqual([]);
  });

  it("keeps the compiler's preliminary assertion on the same bounds", () => {
    const theme = (id: string) => ({ id, label: "Probe", mode: "light" as const, tokens: {} });
    // compileTheme runs assertTenantTheme (shape) before normalizeTenantTheme
    // (values): neither path may copy a caller-controlled metadata string.
    const idLengths = trimLengthsDuring(() => {
      expect(() => compileTheme(theme(oversized("a")))).toThrow(/Theme id/);
    });
    expect(idLengths.filter((length) => length > MAX_METADATA_LENGTH)).toEqual([]);

    const labelLengths = trimLengthsDuring(() => {
      expect(() => compileTheme({ ...theme("probe"), label: oversized("b") })).toThrow(/Theme label/);
    });
    expect(labelLengths.filter((length) => length > MAX_METADATA_LENGTH)).toEqual([]);
  });

  it("still accepts metadata at the accepted bounds", () => {
    expect(() => assertTenantTheme({ id: "a".repeat(64), label: "b".repeat(120), mode: "light", tokens: {} })).not.toThrow();
    expect(() => assertTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens: {} })).not.toThrow();
  });
});

describe("compileThemeWithModes", () => {
  it("emits 3 blocks when tokensDark is present", () => {
    const css = compileThemeWithModes(sentTechTheme);
    // Block 1: light root
    expect(css).toContain('[data-st-theme="sent-tech"]');
    expect(css).toContain("color-scheme: light");
    // Block 2: auto dark (@media)
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css).toContain(':root:not([data-color-mode="light"])');
    // Block 3: explicit dark toggle
    expect(css).toContain(':root[data-color-mode="dark"]');
    expect(css).toContain("color-scheme: dark");
  });

  it("falls back to single block when tokensDark is absent", () => {
    const themeNoModes = { ...sentTechTheme, tokensDark: undefined };
    const css = compileThemeWithModes(themeNoModes);
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).not.toContain('data-color-mode="dark"');
  });

  it("dark block contains dark surface tokens", () => {
    const css = compileThemeWithModes(sentTechTheme);
    // The dark surface.default value from semanticDark
    expect(css).toContain("oklch(15%");
  });

  it("dynamically compiled brand themes emit compact diagram tokens, depth surfaces, and distinct toggle hover (W1-14)", () => {
    const brandSemantic = {
      ...semantic,
      surface: { ...semantic.surface, raised: "#ffffff", subtle: "#f6f6f6" },
      action: { ...semantic.action, secondaryHover: "#e5e7eb" },
    };
    const css = compileTheme({
      id: "brand-sample",
      label: "Brand sample",
      mode: "light",
      tokens: {
        foundation,
        semantic: brandSemantic,
        component: createComponent(brandSemantic, foundation),
      },
    });
    expect(css).toContain("--st-component-diagramCardCompact-width: 352px;");
    expect(css).toContain("--st-component-diagramCardCompact-bodyInsetFromBar: 10px;");
    expect(css).toContain("--st-component-diagramZone-surface1: #ffffff;");
    expect(css).toContain("--st-component-diagramZone-surface2: #ececec;");
    expect(css).toContain("--st-component-button-secondaryHoverBackground: #e5e7eb;");
    expect(css).toContain("--st-component-diagramScene-controlIconSize: var(--st-component-button-anatomy-density-sm-fontSize);");
    expect(css).toContain("--st-component-diagramScene-controlGap: var(--st-spacing-1);");
    expect(css).toContain("--st-component-diagramScene-fullscreenPadding: var(--st-spacing-4);");
  });
});

describe("compile options: fail-closed selector grammar", () => {
  const rejected = [
    [":root;", "declaration delimiter"],
    ["@media screen", "at-rule"],
    ["/*x*/", "comment"],
    ["\\3a root", "backslash escape"],
    ["a{}", "rule braces"],
    [":root {}", "rule braces after :root"],
    [':root[x=1]', "unquoted attribute"],
    [":root:hover", "unsupported pseudo-class"],
    [":root:not()", "empty :not argument"],
    [":root:not(*)", "universal selector inside :not"],
    [":root:not(:root)", "pseudo-class inside :not"],
    [":root:not(:not(.a))", "nested :not"],
    [":root:not(.a, .b)", "comma inside :not"],
    [":root:not(.a .b)", "descendant combinator inside :not"],
    [":root:not(.a > .b)", "child combinator inside :not"],
    [":root:not(.a", "unclosed :not argument"],
    [":root:not(.a);", "declaration delimiter after :not"],
    [":root:not(.a){}", "rule braces after :not"],
    [":root:not(.a) .child", "descendant combinator after :not"],
    [":root:not(.a):hover", "unsupported pseudo-class after :not"],
    [":root:not([data-x=1])", "unquoted attribute inside :not"],
    [':root:not([data-x="a;b"])', "delimiter inside a :not attribute value"],
    [':root:not([data-x="a"])</style>', "style breakout after :not"],
    ["div", "type selector"],
    ["*", "universal selector"],
    [":root .child", "descendant combinator"],
    [":root,", "trailing comma"],
    ['[data-x="a" b]', "unexpected token in attribute"],
    ['[data-x=""] ;', "trailing delimiter"],
    ['[data-x="sa\\fe"]', "escape inside attribute value"],
    [':root\n.rule', "newline"],
    [':root\u0000', "NUL"],
    ["!important", "priority"],
    ["x".repeat(257), "over-long selector"]
  ] as const;

  for (const [selector, name] of rejected) {
    it(`rejects the ${name} ${JSON.stringify(selector)}`, () => {
      const validation = validateCompileOptions({ selector });
      expect(validation.ok, selector).toBe(false);
      if (!validation.ok) expect(validation.errors.join("; ")).toMatch(/selector/);
      expect(() => compileTheme(sentTechTheme, { selector })).toThrow(/selector/);
      expect(() => compileThemeStyleTag(sentTechTheme, { selector })).toThrow(/selector/);
      expect(() => compileThemeWithModes(sentTechTheme, { selector })).toThrow(/selector/);
    });
  }

  const accepted = [
    ":root",
    ".st-scope",
    '[data-st-theme="sent-tech"]',
    ':root[data-st-theme="sent-tech"]',
    ':root.st-scope',
    '.st-scope[data-st-theme="sent-tech"]',
    '[data-theme="devmtl"].st-scope',
    // The docs mode CSS (apps/docs/src/lib/compile-modes.ts) derives its auto
    // dark selector by appending `:not([data-color-mode="light"])` to the base
    // selector, for both `:root` and scoped classes: that shape is admitted.
    ':root:not([data-color-mode="light"])',
    ":root:not(.dark)",
    '.app-shell-preview:not([data-color-mode="light"])',
    '[data-st-theme="sent-tech"]:not([data-color-mode="light"])',
    ":root:not([data-a=\"b\"][data-c=\"d\"])",
    ':root, :root:not([data-color-mode="light"])',
    ':root, [data-theme="devmtl"], [data-st-theme="devmtl"]'
  ];

  for (const selector of accepted) {
    it(`accepts the allowlisted selector ${JSON.stringify(selector)}`, () => {
      expect(validateCompileOptions({ selector }).ok).toBe(true);
      expect(compileTheme(sentTechTheme, { selector })).toContain(`${selector} {`);
    });
  }

  it("accepts and rejects namespaces before compiling", () => {
    for (const namespace of ["st", "brand", "st-2", "A_b"]) {
      expect(validateCompileOptions({ namespace }).ok).toBe(true);
      expect(compileTheme(sentTechTheme, { namespace })).toContain(`--${namespace}-semantic-text-primary`);
    }
    for (const namespace of ["1st", "bad namespace", 'st"; color: red;', "-st", "", "a".repeat(33)]) {
      expect(validateCompileOptions({ namespace }).ok, namespace).toBe(false);
      expect(() => compileTheme(sentTechTheme, { namespace })).toThrow(/namespace/);
    }
  });

  it("never throws from validateCompileOptions, whatever it is handed", () => {
    for (const input of [null, 42, "selector", [], { selector: 42 }, { namespace: [] }]) {
      const validation = validateCompileOptions(input as never);
      expect(validation.ok).toBe(false);
      if (!validation.ok) expect(validation.errors.length).toBeGreaterThan(0);
    }
    expect(validateCompileOptions().ok).toBe(true);
  });

  it("defaults the selector from the validated theme id", () => {
    expect(compileTheme(sentTechTheme)).toContain('[data-st-theme="sent-tech"] {');
  });
});
