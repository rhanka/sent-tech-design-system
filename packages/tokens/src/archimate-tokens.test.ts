/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { component, createComponent } from "./component.js";
import { componentDark } from "./component.dark.js";
import { toCssVariables } from "./css.js";
import { foundation } from "./foundation.js";
import { semantic } from "./semantic.js";
import { semanticDark } from "./semantic.dark.js";

const themes = import.meta.glob<{ [key: string]: unknown }>(
  ["../../theme-*/src/index.ts", "../../themes/src/themes/*.ts"],
  { eager: true },
);

type RGB = readonly number[];

const gamma = (value: number) =>
  value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;

function parseColor(text: string): RGB {
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    return [...text.slice(1)].map((c) => parseInt(c + c, 16) / 255);
  }
  if (/^#[0-9a-f]{6}$/i.test(text)) {
    return [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16) / 255);
  }
  const values = text.match(/[-+]?\d*\.?\d+/g)?.map(Number) ?? [];
  if (text.startsWith("oklch")) {
    const [L0, C = 0, h = 0] = values;
    const L = (L0 ?? 0) / (text.includes("%") ? 100 : 1);
    const a = C * Math.cos((h * Math.PI) / 180);
    const b = C * Math.sin((h * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((v) => Math.max(0, Math.min(1, gamma(v))));
  }
  if (text.startsWith("hsl")) {
    const [h = 0, s0 = 0, l0 = 0] = values;
    const s = s0 / 100;
    const l = l0 / 100;
    const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => {
      const k = (n + h / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    });
  }
  if (text.startsWith("rgb")) return values.slice(0, 3).map((v) => v / 255);
  throw Error(`unsupported color ${text}`);
}

const luminance = (rgb: RGB) =>
  rgb
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);

const contrastRatio = (a: RGB, b: RGB) => {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const maxChannelDelta = (a: RGB, b: RGB) =>
  Math.max(...a.map((v, i) => Math.abs(v - b[i]!) * 255));

const ARCHIMATE_GEOMETRY = {
  nodeWidth: "260px",
  nodeMinWidth: "220px",
  nodeMinHeight: "96px",
  collapsedMinHeight: "84px",
  borderWidth: "2px",
  activeBorderWidth: "2.5px",
  iconSize: "24px",
  iconInset: "10px",
  titleFontSize: "22px",
  titleFontWeight: "600",
  titleLineHeight: "1.25",
  subtitleFontSize: "16px",
  subtitleFontWeight: "400",
  subtitleLineHeight: "1.25",
  cornerRadiusBehaviour: "14px",
  cornerRadiusService: "18px",
  chamferMotivation: "10px",
  cubeDepth: "10px",
  headerHeight: "44px",
  groupingTabHeight: "34px",
  containerPadding: "24px",
  junctionDiameter: "20px",
  groupingDashArray: "8 5",
  gapDashArray: "6 4",
  fontFamily: "var(--st-font-sans)",
} as const;

const ARCHIMATE_LAYERS = [
  "business",
  "application",
  "technology",
  "physical",
  "motivation",
  "strategy",
  "implementation",
  "grouping",
  "location",
] as const;

const BASE_LIGHT_FILLS: Record<(typeof ARCHIMATE_LAYERS)[number], string> = {
  business: "#fef3b5",
  application: "#cfe9fc",
  technology: "#c9f2c9",
  physical: "#d6ebd4",
  motivation: "#e5d8fc",
  strategy: "#f5dec4",
  implementation: "#fde0e0",
  grouping: "#f8fafc",
  location: "#f5e6d8",
};

const BASE_DARK_FILLS: Record<(typeof ARCHIMATE_LAYERS)[number], string> = {
  business: "#423815",
  application: "#16364d",
  technology: "#183b22",
  physical: "#1d3629",
  motivation: "#2c2147",
  strategy: "#402c18",
  implementation: "#452024",
  grouping: "#1e293b",
  location: "#3d2817",
};

describe("diagramArchimate tokens (AN-L3)", () => {
  it("exposes frozen ArchiMate world-unit geometry tokens in both light and dark layers", () => {
    for (const [label, target] of [
      ["light", component.diagramArchimate],
      ["dark", componentDark.diagramArchimate],
    ] as const) {
      for (const [key, expected] of Object.entries(ARCHIMATE_GEOMETRY)) {
        expect((target as Record<string, unknown>)[key], `${label}.${key}`).toBe(expected);
      }
    }
    expect(component.diagramScene.linkEmphasisStrokeWidth).toBe("5px");
    expect(componentDark.diagramScene.linkEmphasisStrokeWidth).toBe("5px");
  });

  it("emits --st-component-diagramArchimate-* CSS variables in light and dark mode", () => {
    const lightCss = toCssVariables({ component });
    const darkCss = toCssVariables({ component: componentDark });
    for (const [key, expected] of Object.entries(ARCHIMATE_GEOMETRY)) {
      expect(lightCss).toContain(`--st-component-diagramArchimate-${key}: ${expected};`);
      expect(darkCss).toContain(`--st-component-diagramArchimate-${key}: ${expected};`);
    }
    for (const layer of ARCHIMATE_LAYERS) {
      for (const suffix of ["Fill", "Border", "Text", "Icon"] as const) {
        const tokenName = `${layer}${suffix}`;
        expect(lightCss).toContain(`--st-component-diagramArchimate-${tokenName}:`);
        expect(darkCss).toContain(`--st-component-diagramArchimate-${tokenName}:`);
      }
    }
    expect(lightCss).toContain("--st-component-diagramArchimate-groupingTabFill:");
    expect(lightCss).toContain("--st-component-diagramArchimate-junctionFill:");
    expect(lightCss).toContain("--st-component-diagramArchimate-junctionBorder:");
    expect(darkCss).toContain("--st-component-diagramArchimate-groupingTabFill:");
    expect(darkCss).toContain("--st-component-diagramArchimate-junctionFill:");
    expect(darkCss).toContain("--st-component-diagramArchimate-junctionBorder:");
  });

  it("keeps ArchiMate base layer hues while adapting marginally to light and dark themes (owner decision 30/11)", () => {
    const warmCream = {
      ...semantic,
      surface: { ...semantic.surface, default: "#faf6ee", raised: "#f7f1e3", subtle: "#efe8d8" },
      text: { ...semantic.text, primary: "#221c14" },
    };
    const deepNavy = {
      ...semanticDark,
      surface: { ...semanticDark.surface, default: "#0a1220", raised: "#101b2e", subtle: "#152238" },
      text: { ...semanticDark.text, primary: "#eef4ff" },
    };
    const warmTokens = createComponent(warmCream, foundation).diagramArchimate;
    const navyTokens = createComponent(deepNavy, foundation).diagramArchimate;

    for (const layer of ARCHIMATE_LAYERS) {
      const lightVal = (component.diagramArchimate as Record<string, string>)[`${layer}Fill`]!;
      const warmVal = (warmTokens as Record<string, string>)[`${layer}Fill`]!;
      const darkVal = (componentDark.diagramArchimate as Record<string, string>)[`${layer}Fill`]!;
      const navyVal = (navyTokens as Record<string, string>)[`${layer}Fill`]!;

      expect(maxChannelDelta(parseColor(lightVal), parseColor(BASE_LIGHT_FILLS[layer])), `light ${layer}`).toBeLessThanOrEqual(20);
      expect(maxChannelDelta(parseColor(darkVal), parseColor(BASE_DARK_FILLS[layer])), `dark ${layer}`).toBeLessThanOrEqual(20);
      expect(maxChannelDelta(parseColor(warmVal), parseColor(BASE_LIGHT_FILLS[layer])), `warm ${layer}`).toBeLessThanOrEqual(24);
      expect(maxChannelDelta(parseColor(navyVal), parseColor(BASE_DARK_FILLS[layer])), `navy ${layer}`).toBeLessThanOrEqual(24);
      expect(warmVal, `warm ${layer} adapts marginally`).not.toBe(lightVal);
      expect(navyVal, `navy ${layer} adapts marginally`).not.toBe(darkVal);
    }

    for (const [label, target, base] of [
      ["groupingTabFill light", component.diagramArchimate.groupingTabFill, "#e2e8f0"],
      ["groupingTabFill dark", componentDark.diagramArchimate.groupingTabFill, "#334155"],
    ] as const) {
      expect(maxChannelDelta(parseColor(target), parseColor(base)), label).toBeLessThanOrEqual(20);
    }
    expect(maxChannelDelta(parseColor(warmTokens.groupingTabFill), parseColor("#e2e8f0")), "warm groupingTabFill").toBeLessThanOrEqual(24);
    expect(maxChannelDelta(parseColor(navyTokens.groupingTabFill), parseColor("#334155")), "navy groupingTabFill").toBeLessThanOrEqual(24);
    expect(warmTokens.groupingTabFill, "warm groupingTabFill adapts marginally").not.toBe(component.diagramArchimate.groupingTabFill);
    expect(navyTokens.groupingTabFill, "navy groupingTabFill adapts marginally").not.toBe(componentDark.diagramArchimate.groupingTabFill);

    // Semantic brand accent and chromatic border.subtle must not hijack ArchiMate layer hues or groupingTabFill.
    const redAccent = {
      ...semantic,
      action: { ...semantic.action, primary: "#dc2626", primaryHover: "#991b1b" },
      border: { ...semantic.border, subtle: "#007bbc" },
    };
    const redTokens = createComponent(redAccent, foundation).diagramArchimate;
    expect(redTokens.businessFill).toBe(component.diagramArchimate.businessFill);
    expect(redTokens.applicationFill).toBe(component.diagramArchimate.applicationFill);
    expect(redTokens.technologyFill).toBe(component.diagramArchimate.technologyFill);
    expect(redTokens.groupingTabFill).toBe(component.diagramArchimate.groupingTabFill);
  });

  it("clears WCAG AA contrast (>= 4.5:1 text/fill, >= 3:1 border/icon) for every layer across all shipped light and dark themes", () => {
    let modes = 0;
    for (const [path, module] of Object.entries(themes)) {
      for (const theme of new Set(Object.values(module))) {
        if (theme === null || typeof theme !== "object" || !("tokens" in theme)) continue;
        const typed = theme as {
          tokens: { semantic: Parameters<typeof createComponent>[0]; foundation: Parameters<typeof createComponent>[1] };
          tokensDark?: { semantic: Parameters<typeof createComponent>[0]; foundation: Parameters<typeof createComponent>[1] };
        };
        for (const [mode, tokens] of Object.entries({
          light: typed.tokens,
          ...(typed.tokensDark ? { dark: typed.tokensDark } : {}),
        })) {
          const arch = createComponent(tokens.semantic, tokens.foundation).diagramArchimate as Record<string, string>;
          for (const layer of ARCHIMATE_LAYERS) {
            const fill = parseColor(arch[`${layer}Fill`]!);
            const border = parseColor(arch[`${layer}Border`]!);
            const text = parseColor(arch[`${layer}Text`]!);
            const icon = parseColor(arch[`${layer}Icon`]!);
            expect(contrastRatio(text, fill), `${path} ${mode} ${layer} text/fill`).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(border, fill), `${path} ${mode} ${layer} border/fill`).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(icon, fill), `${path} ${mode} ${layer} icon/fill`).toBeGreaterThanOrEqual(3);
          }
          const tabFill = parseColor(arch.groupingTabFill!);
          const groupingText = parseColor(arch.groupingText!);
          const groupingBorder = parseColor(arch.groupingBorder!);
          const groupingIcon = parseColor(arch.groupingIcon!);
          expect(contrastRatio(groupingText, tabFill), `${path} ${mode} grouping text/tabFill`).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(groupingBorder, tabFill), `${path} ${mode} grouping border/tabFill`).toBeGreaterThanOrEqual(3);
          expect(contrastRatio(groupingIcon, tabFill), `${path} ${mode} grouping icon/tabFill`).toBeGreaterThanOrEqual(3);

          const jFill = parseColor(arch.junctionFill!);
          const jBorder = parseColor(arch.junctionBorder!);
          expect(contrastRatio(jBorder, jFill), `${path} ${mode} junction border/fill`).toBeGreaterThanOrEqual(4.5);
          modes += 1;
        }
      }
    }
    expect(modes).toBeGreaterThan(150);
  });

  it("quantizes 8-bit hex channels before contrast checking so 4.5:1 floors never round below AA", () => {
    const boundaryLight = {
      ...semantic,
      surface: { ...semantic.surface, default: "#ffffff", subtle: "#767676", raised: "#ffffff" },
      text: { ...semantic.text, primary: "hsl(0 0% 46.5%)", secondary: "hsl(0 0% 46.5%)" },
    };
    const boundaryTokens = createComponent(boundaryLight, foundation).diagramArchimate;
    expect(
      contrastRatio(parseColor(boundaryTokens.junctionBorder), parseColor(boundaryTokens.junctionFill)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(parseColor(boundaryTokens.groupingText), parseColor(boundaryTokens.groupingFill)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(parseColor(boundaryTokens.groupingText), parseColor(boundaryTokens.groupingTabFill)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("falls back cleanly to light ArchiMate colours when semantic surface inputs are unresolved CSS var() expressions", () => {
    const unresolved = {
      ...semantic,
      surface: { ...semantic.surface, default: "var(--bg)", raised: "var(--raised)", subtle: "var(--subtle)" },
      text: { ...semantic.text, primary: "var(--fg)", secondary: "var(--fg2)" },
    };
    const tokens = createComponent(unresolved, foundation).diagramArchimate;
    expect(tokens.businessFill).toBe(BASE_LIGHT_FILLS.business);
    expect(tokens.applicationFill).toBe(BASE_LIGHT_FILLS.application);
  });
});
