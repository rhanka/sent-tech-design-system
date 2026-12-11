import { describe, expect, it } from "vitest";
import { compileTheme, compileThemeStyleTag, compileThemeWithModes } from "./compile.js";
import { sentTechTheme } from "./themes/sent-tech.js";
import { assertTenantThemeValues, validateTenantTheme } from "./values.js";

function themeWith(value: unknown, key = "color") {
  const leaf = { [key]: value };
  // Mirror the real nesting so parent-sensitive kinds (field.style,
  // focus.strategy, cursor roles) classify as they do in shipped themes.
  const tokens =
    key === "style"
      ? { field: leaf }
      : key === "strategy"
        ? { focus: leaf }
        : key === "interactive"
          ? { cursor: leaf }
          : { probe: leaf };
  return { id: "probe", label: "Probe", mode: "light", tokens };
}

function themeAt(path: string, value: unknown) {
  return { id: "probe", label: "Probe", mode: "light", tokens: { probe: { [path]: value } } };
}

describe("validateTenantTheme injection vectors", () => {
  const vectors: Array<[string, unknown]> = [
    ["rule breakout }", "1px solid red } .evil { color: red"],
    ["declaration breakout ;", "red; color: expression(alert(1))"],
    ["tag open <", "red <img src=x onerror=alert(1)>"],
    ["style close </style", "red </style><script>alert(1)</script>"],
    ["url()", "url(http://evil.example/x.css)"],
    ["expression()", "expression(alert(1))"],
    ["@import", '@import url("http://evil.example/x.css")'],
    ["comment /*", "red /* escaped */ color: blue"],
    ["comment */", "red */ .evil { color: blue"],
    ["newline", "red\ncolor: blue"]
  ];

  for (const [name, value] of vectors) {
    it(`rejects ${name} with the token path`, () => {
      const result = validateTenantTheme(themeWith(value));
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors[0].path).toBe("tokens.probe.color");
      }
      expect(() => assertTenantThemeValues(themeWith(value))).toThrow(/tokens\.probe\.color/);
      expect(() => compileTheme(themeWith(value))).toThrow(/tokens\.probe\.color/);
    });
  }

  it("rejects javascript: URLs", () => {
    expect(validateTenantTheme(themeWith("url(javascript:alert(1))")).ok).toBe(false);
  });

  it("rejects !important", () => {
    expect(validateTenantTheme(themeWith("red !important")).ok).toBe(false);
  });
});

describe("validateTenantTheme error paths", () => {
  it("rejects a non-object theme", () => {
    expect(validateTenantTheme(null)).toEqual({
      ok: false,
      errors: [{ path: "", reason: "Theme must be an object" }]
    });
  });

  it("reports id, label, mode and tokens problems with paths", () => {
    const result = validateTenantTheme({ id: "", label: "", mode: "nope", tokens: null });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const byPath = Object.fromEntries(result.errors.map((e) => [e.path, e.reason]));
      expect(byPath.id).toMatch(/id is required/);
      expect(byPath.label).toMatch(/label is required/);
      expect(byPath.mode).toMatch(/mode/);
      expect(byPath.tokens).toMatch(/tokens are required/);
    }
  });

  it("rejects ids outside /^[a-z0-9-]{1,64}$/", () => {
    for (const id of ["WRONG", "has space", "a".repeat(65), 'x"></style>']) {
      const result = validateTenantTheme({ ...sentTechTheme, id });
      expect(result.ok).toBe(false);
    }
    expect(validateTenantTheme({ ...sentTechTheme, id: "ok-id-1" }).ok).toBe(true);
  });

  it("rejects labels with angle brackets or control characters", () => {
    expect(validateTenantTheme({ ...sentTechTheme, label: "Bad <b>label</b>" }).ok).toBe(false);
    expect(validateTenantTheme({ ...sentTechTheme, label: "Bad\nlabel" }).ok).toBe(false);
  });

  it("rejects arrays, null and booleans as token leaves", () => {
    for (const value of [["red"], null, true]) {
      const result = validateTenantTheme(themeWith(value));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0].path).toBe("tokens.probe.color");
    }
  });

  it("rejects invalid token keys", () => {
    const result = validateTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens: { "a;b": "red" } });
    expect(result.ok).toBe(false);
  });

  it("walks tokensDark too", () => {
    const result = validateTenantTheme({ ...sentTechTheme, tokensDark: { bad: { color: "red;evil" } } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0].path).toBe("tokensDark.bad.color");
  });

  it("rejects unknown field-style and focus-strategy enums", () => {
    expect(validateTenantTheme(themeWith("super-style", "style")).ok).toBe(false);
    expect(validateTenantTheme(themeWith("glow", "strategy")).ok).toBe(false);
    expect(validateTenantTheme(themeWith("outline", "style")).ok).toBe(true);
    expect(validateTenantTheme(themeWith("inset", "strategy")).ok).toBe(true);
  });
});

describe("validateTenantTheme legitimate values", () => {
  const accepted: Array<[string, unknown, string]> = [
    ["hex", "#0f172a", "color"],
    ["hex upper", "#4E79A7", "color"],
    ["rgb space", "rgb(15 23 42 / 0.08)", "color"],
    ["rgba comma", "rgba(185, 28, 28, 0.08)", "color"],
    ["hsl", "hsl(215 70% 25%)", "color"],
    ["hsl alpha", "hsl(215 70% 25% / 0.05)", "color"],
    ["oklch (shipped extension)", "oklch(50% 0.134 242.749)", "color"],
    ["color-mix (shipped extension)", "color-mix(in oklch, hsl(215 70% 25%) 12%, transparent)", "color"],
    ["linear-gradient (shipped extension)", "linear-gradient(135deg, hsl(215 70% 25%) 0%, hsl(185 70% 40%) 100%)", "color"],
    ["var ref (shipped extension)", "var(--st-semantic-surface-default)", "color"],
    ["transparent", "transparent", "color"],
    ["currentColor", "currentColor", "color"],
    ["length px", "0.375rem", "color"],
    ["zero", "0", "color"],
    ["unitless SVG count (shipped diagram)", "24", "flowTargetMinSize"],
    ["font stack", "Inter, system-ui, -apple-system, sans-serif", "family"],
    ["font stack quoted", "'SFMono-Regular', Consolas, monospace", "family"],
    ["weight 600", "600", "weight"],
    ["weight 650 (shipped variable value)", "650", "weight"],
    ["line height unitless", "1.28571", "lineHeight"],
    ["letter spacing negative", "-0.0125rem", "letterSpacing"],
    ["shadow", "0 1px 2px rgb(15 23 42 / 0.08)", "shadow"],
    ["shadow inset (shipped DSFR underline)", "inset 0 -1px 0 0 #3a3a3a", "underline"],
    ["layered shadow (shipped ai21)", "0 1px 2px rgb(20 17 37 / 0.06), 0 1px 3px rgb(20 17 37 / 0.10)", "shadow"],
    ["duration", "150ms", "duration"],
    ["easing keyword (shipped)", "ease-in-out", "easing"],
    ["easing cubic", "cubic-bezier(0.4, 0, 0.2, 1)", "easing"],
    ["z-index", "100", "zIndex"],
    ["border shorthand", "1px solid oklch(28% 0.014 250)", "border"],
    ["outline colour (shipped diagram)", "#001f33", "focusOutline"],
    ["outline (shipped focus)", "3px solid #1354ec", "focusOutline"],
    ["transition list (shipped)", "background-color, border-color, color, outline-color", "property"],
    ["transition list with outline-offset (shipped beneva)", "background-color, color, border-color, outline, outline-offset", "property"],
    ["transform (shipped)", "translateY(-1px)", "transform"],
    ["opacity (shipped)", "0.4", "opacity"],
    ["dash array (shipped diagram)", "8 6", "linkDashDashed"],
    ["path data (shipped diagram)", "M0 0L10 5L0 10Z", "flowArrowPath"],
    ["viewBox (shipped diagram)", "0 0 64 64", "viewBox"],
    ["ch length (shipped diagram)", "4ch", "readoutMinWidth"],
    ["stroke width unitless (shipped icon)", "2.25", "strokeWidth"],
    ["chevron (shipped data-uri)", 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 16 16\'%3E%3Cpath fill=\'%231f497a\' d=\'M8 11L3 6l1-1 4 4 4-4 1 1z\'/%3E%3C/svg%3E\\") no-repeat right 0.75rem center', "selectChevron"]
  ];

  for (const [name, value, key] of accepted) {
    it(`accepts ${name}`, () => {
      expect(validateTenantTheme(themeAt(key, value)).ok).toBe(true);
    });
  }

  it("accepts finite numbers (z-index leaves)", () => {
    expect(validateTenantTheme(themeWith(50, "header")).ok).toBe(true);
  });
});

describe("selectChevron guard lane", () => {
  it("rejects !important smuggled inside the chevron data URI", () => {
    const result = validateTenantTheme(
      themeAt("selectChevron", 'url("data:image/svg+xml,!important") no-repeat right 0.75rem center')
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0].reason).toMatch(/!important/);
  });

  it("rejects comment and expression payloads inside the chevron data URI", () => {
    for (const payload of [
      'url("data:image/svg+xml,/*x") no-repeat right 0.75rem center',
      'url("data:image/svg+xml,expression(x)") no-repeat right 0.75rem center'
    ]) {
      expect(validateTenantTheme(themeAt("selectChevron", payload)).ok).toBe(false);
    }
  });

  it("still accepts the shipped chevron with its single backslash quirk", () => {
    expect(
      validateTenantTheme(
        themeAt(
          "selectChevron",
          'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\'%3E%3C/svg%3E\\") no-repeat right 0.75rem center'
        )
      ).ok
    ).toBe(true);
  });
});

describe("compileTheme defence in depth", () => {
  it("validates values in compileThemeStyleTag and compileThemeWithModes", () => {
    expect(() => compileThemeStyleTag(themeWith("red;evil"))).toThrow(/tokens\.probe\.color/);
    expect(() => compileThemeWithModes(themeWith("red;evil"))).toThrow(/tokens\.probe\.color/);
  });

  it("refuses a selector that could close the style element", () => {
    expect(() => compileTheme(sentTechTheme, { selector: 'x"></style><script>alert(1)</script>' })).toThrow(
      /<\/style/
    );
  });

  it("refuses any selector carrying a raw <", () => {
    expect(() => compileTheme(sentTechTheme, { selector: "<img src=x onerror=alert(1)>" })).toThrow(/selector/);
  });

  it("refuses an unsafe namespace", () => {
    expect(() => compileTheme(sentTechTheme, { namespace: 'st"; color: red;' })).toThrow(/namespace/);
  });
});
