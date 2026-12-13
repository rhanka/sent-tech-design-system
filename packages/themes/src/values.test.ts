import { describe, expect, it } from "vitest";
import { compileTheme, compileThemeStyleTag, compileThemeWithModes } from "./compile.js";
import { sentTechTheme } from "./themes/sent-tech.js";
import {
  buildChevron,
  assertTenantThemeValues,
  normalizeTenantTheme,
  validateTenantTheme
} from "./values.js";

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

function firstError(input: unknown): string {
  const result = validateTenantTheme(input);
  expect(result.ok).toBe(false);
  return result.ok ? "" : (result.errors[0]?.reason ?? "");
}

const CHEVRON = buildChevron("#1f497a");
/** The shipped legacy spelling: one stray backslash before the closing quote. */
const LEGACY_CHEVRON = CHEVRON.replace('") no-repeat ', '\\") no-repeat ');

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
    ["newline", "red\ncolor: blue"],
    ["carriage return", "red\rcolor: blue"],
    ["form feed", "red\fcolor: blue"],
    ["vertical tab", "red\u000Bcolor: blue"],
    ["NUL", "red\u0000color: blue"],
    ["DEL", "red\u007Fcolor: blue"],
    ["backslash escape", "\\3a root"]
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

describe("control characters in every string position", () => {
  it("rejects a quoted font family carrying a form feed", () => {
    const value = "'Inter\f, sans-serif'";
    expect(firstError(themeAt("family", value))).toMatch(/control characters/);
    expect(() => compileTheme(themeAt("family", value))).toThrow(/control characters/);
  });

  it("rejects a quoted font family carrying a newline or a horizontal tab", () => {
    expect(validateTenantTheme(themeAt("family", "'Inter\n', sans-serif")).ok).toBe(false);
    expect(validateTenantTheme(themeAt("family", "'Inter\t', sans-serif")).ok).toBe(false);
  });

  it("still accepts multi-word quoted families without control characters", () => {
    expect(validateTenantTheme(themeAt("family", "'Inter Variable', 'SF Pro Text', sans-serif")).ok).toBe(true);
  });
});

describe("per-kind numeric leaves", () => {
  it("bounds opacity to 0..1", () => {
    expect(validateTenantTheme(themeAt("opacity", 0.5)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("opacity", 1)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("opacity", 2)).ok).toBe(false);
    expect(validateTenantTheme(themeAt("opacity", -0.1)).ok).toBe(false);
    expect(firstError(themeAt("opacity", 2))).toMatch(/opacity must be within 0 and 1/);
  });

  it("bounds fontWeight to the CSS 1..1000 range", () => {
    expect(validateTenantTheme(themeAt("fontWeight", 650)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("fontWeight", 1000)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("fontWeight", 1500)).ok).toBe(false);
    expect(validateTenantTheme(themeAt("fontWeight", 0)).ok).toBe(false);
    expect(validateTenantTheme(themeAt("fontWeight", 650.5)).ok).toBe(false);
    expect(firstError(themeAt("fontWeight", 1500))).toMatch(/1 and 1000/);
  });

  it("keeps sizes non-negative and finite", () => {
    expect(validateTenantTheme(themeAt("modalWidth", 24)).ok).toBe(true);
    expect(firstError(themeAt("modalWidth", -1))).toMatch(/non-negative/);
    expect(firstError(themeAt("modalWidth", Number.POSITIVE_INFINITY))).toMatch(/finite/);
    expect(firstError(themeAt("modalWidth", Number.NaN))).toMatch(/finite/);
  });

  it("keeps z-index leaves integral", () => {
    expect(validateTenantTheme(themeAt("zIndex", 50)).ok).toBe(true);
    expect(firstError(themeAt("zIndex", 50.5))).toMatch(/integer/);
  });
});

describe("numeric leaves are fail-closed", () => {
  it("rejects color: 123, selectChevron: 42 and fontFamily: 123", () => {
    expect(firstError(themeAt("color", 123))).toMatch(/does not accept numbers/);
    expect(firstError(themeAt("selectChevron", 42))).toMatch(/does not accept numbers/);
    expect(firstError(themeAt("fontFamily", 123))).toMatch(/does not accept numbers/);
    for (const value of [0, 1, -1, 0.5, 123]) {
      expect(validateTenantTheme(themeAt("color", value)).ok, `color ${value}`).toBe(false);
      expect(validateTenantTheme(themeAt("fontFamily", value)).ok, `fontFamily ${value}`).toBe(false);
      expect(validateTenantTheme(themeAt("selectChevron", value)).ok, `selectChevron ${value}`).toBe(false);
    }
  });

  it("rejects numbers on the general fallback and on enum kinds", () => {
    expect(firstError(themeWith(50, "header"))).toMatch(/does not accept numbers/);
    expect(firstError(themeWith(42, "style"))).toMatch(/does not accept numbers/);
    expect(firstError(themeAt("borderStyle", 1))).toMatch(/does not accept numbers/);
    expect(firstError(themeAt("duration", 150))).toMatch(/does not accept numbers/);
  });

  it("accepts a number only where the kind's CSS form is a bare number", () => {
    expect(validateTenantTheme(themeAt("zIndex", 50)).ok).toBe(true);
    expect(
      validateTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens: { z: { header: 50 } } }).ok
    ).toBe(true);
    expect(validateTenantTheme(themeAt("opacity", 0.5)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("fontWeight", 650)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("lineHeight", 1.5)).ok).toBe(true);
    expect(validateTenantTheme(themeAt("modalWidth", 24)).ok).toBe(true);
  });

  it("rejects a number whose serialised CSS form is outside the grammar", () => {
    // `String(1e21)` is "1e+21" — a JS number, not a token this grammar emits.
    expect(firstError(themeAt("modalWidth", 1e21))).toMatch(/serialises to/);
    expect(firstError(themeAt("opacity", 1e-7))).toMatch(/serialises to/);
  });
});

describe("explicit colour-token classification", () => {
  it("rejects a font stack on a colour token", () => {
    expect(firstError(themeAt("color", "Inter, serif"))).toMatch(/expected a colour/);
    expect(firstError(themeAt("backgroundColor", "Dialog, serif"))).toMatch(/expected a colour/);
    expect(firstError(themeAt("textColor", "serif"))).toMatch(/expected a colour/);
    expect(firstError(themeAt("trackColour", "Arial"))).toMatch(/expected a colour/);
  });

  it("accepts the shipped colour spellings on colour tokens", () => {
    for (const value of [
      "#0f172a",
      "rgb(15 23 42 / 0.08)",
      "oklch(50% 0.134 242.749)",
      "color-mix(in oklch, #050033 12%, transparent)",
      "linear-gradient(135deg, hsl(215 70% 25%) 0%, hsl(185 70% 40%) 100%)",
      "var(--st-semantic-surface-default)",
      "transparent",
      "currentColor"
    ]) {
      expect(validateTenantTheme(themeAt("color", value)), value).toEqual({ ok: true, theme: themeAt("color", value) });
    }
  });
});

describe("bounded limits", () => {
  it("rejects a value longer than the string limit", () => {
    const long = `#${"a".repeat(512)}`;
    expect(firstError(themeAt("color", long))).toMatch(/512-character limit/);
  });

  it("rejects a theme above the token count limit", () => {
    const tokens: Record<string, string> = {};
    for (let index = 0; index < 4097; index += 1) tokens[`k${index}`] = "#000";
    const result = validateTenantTheme({ id: "big", label: "Big", mode: "light", tokens });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toMatch(/^tokens\.k4096$/);
      expect(result.errors[0].reason).toMatch(/more than 4096 token values/);
    }
  });

  it("accepts a theme at the token count limit", () => {
    const tokens: Record<string, string> = {};
    for (let index = 0; index < 4096; index += 1) tokens[`k${index}`] = "#000";
    expect(validateTenantTheme({ id: "big", label: "Big", mode: "light", tokens }).ok).toBe(true);
  });

  it("rejects unknown top-level properties, matching additionalProperties: false", () => {
    const result = validateTenantTheme({ ...sentTechTheme, extra: "nope" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.path === "extra")).toBe(true);
      expect(result.errors[0].reason).toMatch(/Unknown theme property/);
    }
    expect(validateTenantTheme({ ...sentTechTheme, tokensDark: sentTechTheme.tokensDark }).ok).toBe(true);
  });

  it("shares one leaf budget across the light and dark trees", () => {
    const tree = () => {
      const tokens: Record<string, string> = {};
      for (let index = 0; index < 3000; index += 1) tokens[`k${index}`] = "#000";
      return tokens;
    };
    // 3,000 + 3,000 is under two budgets but over one theme's 4,096 leaves.
    const result = validateTenantTheme({
      id: "big",
      label: "Big",
      mode: "light",
      tokens: tree(),
      tokensDark: tree()
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toMatch(/^tokensDark\.k/);
      expect(result.errors[0].reason).toMatch(/more than 4096 token values/);
    }
  });

  it("bounds the entries visited, so a tree of empty objects is rejected quickly", () => {
    const tokens: Record<string, unknown> = {};
    for (let index = 0; index < 10_000; index += 1) tokens[`k${index}`] = {};
    const started = Date.now();
    const result = validateTenantTheme({ id: "wide", label: "Wide", mode: "light", tokens });
    const elapsed = Date.now() - started;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toMatch(/^tokens\.k/);
      expect(result.errors[0].reason).toMatch(/more than 8192 entries/);
    }
    expect(elapsed).toBeLessThan(2000);
  });

  it("caps rejections at 50 and stops walking at the cap", () => {
    const tokens: Record<string, string> = {};
    for (let index = 0; index < 200; index += 1) tokens[`k${index}`] = "red;evil";
    const result = validateTenantTheme({
      id: "bad",
      label: "Bad",
      mode: "light",
      tokens,
      tokensDark: { ...tokens }
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBe(50);
      expect(result.errors.every((error) => error.path.startsWith("tokens."))).toBe(true);
    }
  });

  it("caps unknown-property diagnostics", () => {
    const theme: Record<string, unknown> = { ...sentTechTheme };
    for (let index = 0; index < 200; index += 1) theme[`extra${index}`] = true;
    const result = validateTenantTheme(theme);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const unknown = result.errors.filter((error) => /Unknown theme propert/.test(error.reason));
      expect(unknown.length).toBe(9); // 8 named properties + 1 summary
      expect(unknown[8].reason).toMatch(/reporting the first 8 of 200/);
    }
  });
});

describe("ingestion payload bound", () => {
  // Long but individually valid font stacks: the payload budget must trip
  // before the leaf budget can, so the test isolates the byte limit.
  const FAT_FAMILY = "'Inter Variable', 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";

  it("rejects a token tree above the JSON byte limit", () => {
    const tokens: Record<string, string> = {};
    for (let index = 0; index < 4000; index += 1) tokens[`family${index}`] = FAT_FAMILY;
    const result = validateTenantTheme({ id: "fat", label: "Fat", mode: "light", tokens });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].reason).toMatch(/more than 262144 bytes of JSON/);
    }
  });

  it("rejects an oversized string payload in O(1), before measuring it", () => {
    const result = validateTenantTheme("x".repeat(262_145));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0].reason).toMatch(/more than 262144 bytes of JSON/);
    // A payload within the limit is still refused as a non-object theme.
    expect(firstError("{}")).toBe("Theme must be an object");
  });

  it("measures the serialized payload in UTF-8 bytes, not code units", () => {
    // 140,000 two-byte characters: 140,000 code units, i.e. under the limit,
    // but 280,000 UTF-8 bytes, i.e. over it. A code-unit-only measurement
    // would let a payload of twice the admitted size through the bound.
    const payload = "é".repeat(140_000);
    expect(payload.length).toBeLessThan(262_144);
    expect(firstError(payload)).toMatch(/more than 262144 bytes of JSON/);
  });

  it("refuses an oversized value on its length read, before the guards scan it", () => {
    const result = validateTenantTheme(themeAt("color", `#${"a".repeat(1_000_000)}`));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // The length precedes the per-value grammar checks: a scanned value would
      // have reported the 512-character limit instead.
      expect(result.errors[0].reason).toMatch(/more than 262144 bytes of JSON/);
      expect(result.errors[0].reason).not.toMatch(/512-character limit/);
    }
  });

  it("bounds the top-level property scan", () => {
    const theme: Record<string, unknown> = { ...sentTechTheme };
    for (let index = 0; index < 400; index += 1) theme[`extra${index}`] = true;
    const result = validateTenantTheme(theme);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => /more than 256 top-level properties/.test(error.reason))).toBe(
        true
      );
    }
  });
});

describe("undefined entries are accounted like any other entry", () => {
  it("rejects a TokenTree of undefined-valued keys on the entry budget", () => {
    const tokens: Record<string, unknown> = {};
    for (let index = 0; index < 9000; index += 1) tokens[`k${index}`] = undefined;
    const result = validateTenantTheme({ id: "holes", label: "Holes", mode: "light", tokens });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toMatch(/^tokens\.k/);
      expect(result.errors[0].reason).toMatch(/more than 8192 entries/);
    }
  });

  it("still accepts undefined placeholders inside a tree within the budget", () => {
    const tokens: Record<string, unknown> = { probe: { color: "#000", skipped: undefined } };
    expect(validateTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens }).ok).toBe(true);
  });
});

describe("diagnostic size is bounded", () => {
  it("truncates a diagnostic path built from a caller-controlled name", () => {
    const theme: Record<string, unknown> = { ...sentTechTheme, ["z".repeat(5000)]: true };
    const result = validateTenantTheme(theme);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const unknown = result.errors.find((error) => /Unknown theme property/.test(error.reason));
      expect(unknown).toBeDefined();
      expect(unknown!.path.length).toBeLessThanOrEqual(201);
      expect(unknown!.reason.length).toBeLessThan(200);
    }
  });

  it("does not echo an oversized token key", () => {
    const tokens: Record<string, unknown> = { probe: { ["k".repeat(1_000_000)]: "red" } };
    const result = validateTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].reason).toMatch(/Invalid token key/);
      expect(result.errors[0].reason.length).toBeLessThan(200);
    }
  });

  it("charges the truncation marker inside the aggregate budget", () => {
    // Each rejection costs `path + reason`, so growing the repeated key by one
    // character slides the residual gap against MAX_DIAGNOSTIC_CHARS by one:
    // the sweep crosses the marker's own length, and the invariant — the
    // aggregate, truncation marker included, never exceeds the declared
    // budget — is pinned at every point of the curve.
    let markers = 0;
    for (let keyLength = 30; keyLength <= 60; keyLength += 1) {
      const longKey = "k".repeat(keyLength);
      const tokens: Record<string, unknown> = {};
      for (let index = 0; index < 60; index += 1) {
        tokens[`b${index}`] = { [longKey]: { [longKey]: "red;evil" } };
      }
      const result = validateTenantTheme({ id: "loud", label: "Loud", mode: "light", tokens });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        const total = result.errors.reduce((sum, error) => sum + error.path.length + error.reason.length, 0);
        expect(total, `key length ${keyLength}`).toBeLessThanOrEqual(8192);
        if (/Diagnostics truncated/.test(result.errors[result.errors.length - 1].reason)) markers += 1;
      }
    }
    // The sweep must actually exercise the truncation marker, not just stay
    // under the budget by producing few rejections.
    expect(markers).toBeGreaterThan(0);
  });

  it("bounds the aggregate size of the diagnostics", () => {
    const longKey = "k".repeat(60);
    const tokens: Record<string, unknown> = {};
    for (let index = 0; index < 200; index += 1) {
      tokens[`b${index}`] = { [longKey]: { [longKey]: { [longKey]: "red;evil" } } };
    }
    const result = validateTenantTheme({ id: "loud", label: "Loud", mode: "light", tokens });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const total = result.errors.reduce((sum, error) => sum + error.path.length + error.reason.length, 0);
      expect(total).toBeLessThanOrEqual(8192);
      expect(result.errors.length).toBeLessThan(50);
      expect(result.errors[result.errors.length - 1].reason).toMatch(/Diagnostics truncated/);
    }
  });
});

describe("prototype safety: reserved names and prototype-free normalisation", () => {
  const RESERVED = ["__proto__", "constructor", "prototype"];

  it("rejects the reserved names as token keys", () => {
    for (const key of RESERVED) {
      const tokens = JSON.parse(`{"probe":{"${key}":"red"}}`);
      const result = validateTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens });
      expect(result.ok, key).toBe(false);
      if (!result.ok) expect(result.errors[0].reason).toMatch(/Reserved token key/);
    }
  });

  it("rejects the reserved names as top-level theme properties", () => {
    for (const key of RESERVED) {
      const theme = JSON.parse(
        `{"id":"probe","label":"Probe","mode":"light","tokens":{"probe":{"color":"#000"}},"${key}":true}`
      );
      const result = validateTenantTheme(theme);
      expect(result.ok, key).toBe(false);
      if (!result.ok) {
        expect(result.errors.some((error) => /Reserved theme property/.test(error.reason)), key).toBe(
          true
        );
      }
    }
  });

  it("normalises into ordinary own properties, never onto a prototype", () => {
    const theme = { id: "probe", label: "Probe", mode: "light", tokens: JSON.parse('{"probe":{"color":"#0f172a"}}') };
    const normalized = normalizeTenantTheme(theme);
    const probe = (normalized.tokens as Record<string, unknown>).probe as Record<string, unknown>;
    expect(Object.getPrototypeOf(normalized.tokens)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(probe)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(probe, "color")).toBe(true);
    expect(probe.color).toBe("#0f172a");
    expect(({} as Record<string, unknown>).color).toBeUndefined();
  });

  it("keeps the same prototype-free walk for tokensDark", () => {
    const theme = {
      id: "probe",
      label: "Probe",
      mode: "light",
      tokens: { probe: { color: "#0f172a" } },
      tokensDark: { probe: { color: "#f8fafc" } }
    };
    const normalized = normalizeTenantTheme(theme);
    const dark = (normalized.tokensDark as Record<string, unknown>).probe as Record<string, unknown>;
    expect(Object.getPrototypeOf(normalized.tokensDark)).toBe(Object.prototype);
    expect(dark.color).toBe("#f8fafc");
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
    ["length px", "0.375rem", "paddingBlock"],
    ["zero", "0", "gap"],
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
    ["path data (shipped diagram)", "M0 0L5 5L0 10Z", "flowArrowPath"],
    ["viewBox (shipped diagram)", "0 0 64 64", "viewBox"],
    ["ch length (shipped diagram)", "4ch", "readoutMinWidth"],
    ["stroke width unitless (shipped icon)", "2.25", "strokeWidth"],
    ["chevron (trusted template)", CHEVRON, "selectChevron"],
    ["chevron none", "none", "selectChevron"]
  ];

  for (const [name, value, key] of accepted) {
    it(`accepts ${name}`, () => {
      expect(validateTenantTheme(themeAt(key, value)).ok).toBe(true);
    });
  }

  it("accepts a finite number on a z-index leaf", () => {
    expect(validateTenantTheme({ id: "probe", label: "Probe", mode: "light", tokens: { z: { header: 50 } } }).ok).toBe(
      true
    );
  });
});

describe("selectChevron: trusted templates only", () => {
  it("accepts every template rendering", () => {
    for (const template of [
      "chevron-16",
      "chevron-12",
      "chevron-13",
      "chevron-16-outline",
      "chevron-12-outline",
      "chevron-32"
    ] as const) {
      const value = buildChevron("#001c4b", { template });
      expect(validateTenantTheme(themeAt("selectChevron", value)).ok, template).toBe(true);
    }
  });

  it("accepts the shipped positions and rejects anything else", () => {
    for (const position of ["0.75rem center", "13px center", "1rem center", "1.375rem center"]) {
      expect(validateTenantTheme(themeAt("selectChevron", buildChevron("#123456", { position }))).ok).toBe(true);
    }
    expect(() => buildChevron("#123456", { position: "right center" })).toThrow(/chevron position/);
    expect(validateTenantTheme(themeAt("selectChevron", 'url("data:image/svg+xml,%3C/svg%3E") no-repeat center 1rem')).ok).toBe(
      false
    );
  });

  it("rejects an arbitrary data URI payload, even a well-formed one", () => {
    const payloads = [
      'url("data:image/svg+xml,not-svg") no-repeat right 0.75rem center',
      'url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E") no-repeat right 0.75rem center',
      'url("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=") no-repeat right 0.75rem center',
      'url("data:image/svg+xml,%3Csvg%20width=\'16\'%20height=\'16\'%3E%3C/svg%3E") no-repeat right 0.75rem center'
    ];
    for (const payload of payloads) {
      const result = validateTenantTheme(themeAt("selectChevron", payload));
      expect(result.ok, payload).toBe(false);
      if (!result.ok) expect(result.errors[0].reason).toMatch(/trusted template/);
    }
  });

  it("rejects script markup smuggled into a template-shaped payload", () => {
    const value = buildChevron("#1f497a").replace("M8 11L3 6l1-1 4 4 4-4 1 1z", "M8 11L3 6%3C/script%3E%3Cscript%3Ealert(1)%3C/script%3E");
    expect(validateTenantTheme(themeAt("selectChevron", value)).ok).toBe(false);
  });

  it("rejects a non-hex colour parameter", () => {
    const value = buildChevron("#1f497a").replace("%231f497a", "red");
    expect(validateTenantTheme(themeAt("selectChevron", value)).ok).toBe(false);
  });

  it("rejects !important, comments and expression() inside the payload", () => {
    for (const payload of [
      'url("data:image/svg+xml,!important") no-repeat right 0.75rem center',
      'url("data:image/svg+xml,/*x") no-repeat right 0.75rem center',
      'url("data:image/svg+xml,expression(x)") no-repeat right 0.75rem center'
    ]) {
      expect(validateTenantTheme(themeAt("selectChevron", payload)).ok).toBe(false);
    }
  });

  it("normalises the legacy backslash quirk instead of tolerating it", () => {
    expect(LEGACY_CHEVRON).not.toBe(CHEVRON);
    expect(LEGACY_CHEVRON).toContain('\\")');
    const result = validateTenantTheme(themeAt("selectChevron", LEGACY_CHEVRON));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.theme.tokens).toEqual({ probe: { selectChevron: CHEVRON } });
    }
  });

  it("emits the normalised chevron, so compiled CSS carries no stray backslash", () => {
    const css = compileTheme(themeAt("selectChevron", LEGACY_CHEVRON));
    expect(css).toContain(CHEVRON);
    expect(css).not.toContain('\\")');
    expect(css).not.toContain("%3E\\");
  });

  it("buildChevron rejects a non-hex colour and an unknown template", () => {
    expect(() => buildChevron("red")).toThrow(/hex colour/);
    expect(() => buildChevron("#12")).toThrow(/hex colour/);
    expect(() => buildChevron("#123456", { template: "chevron-99" as never })).toThrow(/chevron template/);
  });
});

describe("assertTenantThemeValues: canonical input only", () => {
  it("accepts a theme that is already canonical", () => {
    expect(() => assertTenantThemeValues(themeAt("selectChevron", CHEVRON))).not.toThrow();
    expect(() => assertTenantThemeValues({ ...sentTechTheme })).not.toThrow();
  });

  it("rejects the legacy chevron spelling instead of repairing it behind the caller's back", () => {
    const theme = themeAt("selectChevron", LEGACY_CHEVRON);
    expect(() => assertTenantThemeValues(theme)).toThrow(/legacy chevron spelling is not canonical/);
    expect(() => assertTenantThemeValues(theme)).toThrow(/normalizeTenantTheme/);
    // The assertion narrows the caller's own object, so it must never accept a
    // value that only validation's repair makes valid: the object still holds
    // the malformed spelling after the throw.
    expect((theme.tokens as { probe: { selectChevron: string } }).probe.selectChevron).toBe(LEGACY_CHEVRON);
  });

  it("keeps the legacy repair in the normalisation API", () => {
    const theme = themeAt("selectChevron", LEGACY_CHEVRON);
    const normalized = normalizeTenantTheme(theme);
    expect(normalized.tokens).toEqual({ probe: { selectChevron: CHEVRON } });
    const result = validateTenantTheme(theme);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.theme.tokens).toEqual({ probe: { selectChevron: CHEVRON } });
    // Nothing repairs the caller's object in place.
    expect((theme.tokens as { probe: { selectChevron: string } }).probe.selectChevron).toBe(LEGACY_CHEVRON);
  });

  it("still rejects a chevron that is not template-canonical in both paths", () => {
    const arbitrary = 'url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E") no-repeat right 0.75rem center';
    expect(() => assertTenantThemeValues(themeAt("selectChevron", arbitrary))).toThrow(/trusted template/);
    expect(() => normalizeTenantTheme(themeAt("selectChevron", arbitrary))).toThrow(/trusted template/);
  });
});

describe("compileTheme defence in depth", () => {
  it("validates values in compileThemeStyleTag and compileThemeWithModes", () => {
    expect(() => compileThemeStyleTag(themeWith("red;evil"))).toThrow(/tokens\.probe\.color/);
    expect(() => compileThemeWithModes(themeWith("red;evil"))).toThrow(/tokens\.probe\.color/);
  });
});
