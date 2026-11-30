import { contrastRatio, mixRgb, parseRgb, quantizeRgb, rgbLuminance, toHex, type RgbColor } from "./color-math.js";

interface ArchimateLayerSpec {
  fill: string;
  border: string;
  text: string;
  icon: string;
}

interface ArchimatePaletteSpec {
  business: ArchimateLayerSpec;
  application: ArchimateLayerSpec;
  technology: ArchimateLayerSpec;
  physical: ArchimateLayerSpec;
  motivation: ArchimateLayerSpec;
  strategy: ArchimateLayerSpec;
  implementation: ArchimateLayerSpec;
  grouping: ArchimateLayerSpec & { tabFill: string };
  location: ArchimateLayerSpec;
  junction: { fill: string; border: string };
}

export interface ArchimateColorTokens {
  businessFill: string;
  businessBorder: string;
  businessText: string;
  businessIcon: string;
  applicationFill: string;
  applicationBorder: string;
  applicationText: string;
  applicationIcon: string;
  technologyFill: string;
  technologyBorder: string;
  technologyText: string;
  technologyIcon: string;
  physicalFill: string;
  physicalBorder: string;
  physicalText: string;
  physicalIcon: string;
  motivationFill: string;
  motivationBorder: string;
  motivationText: string;
  motivationIcon: string;
  strategyFill: string;
  strategyBorder: string;
  strategyText: string;
  strategyIcon: string;
  implementationFill: string;
  implementationBorder: string;
  implementationText: string;
  implementationIcon: string;
  groupingFill: string;
  groupingTabFill: string;
  groupingBorder: string;
  groupingText: string;
  groupingIcon: string;
  locationFill: string;
  locationBorder: string;
  locationText: string;
  locationIcon: string;
  junctionFill: string;
  junctionBorder: string;
}

const CHROMATIC_LAYERS = [
  "business",
  "application",
  "technology",
  "physical",
  "motivation",
  "strategy",
  "implementation",
  "location",
] as const;

// Standard ArchiMate 3.2 layer hue families with light/dark readability tuning.
// Light business (#a1840e) and strategy (#ac6e2a) borders tighten luminance slightly
// relative to raw pastel strokes so every border/fill pair clears WCAG 3:1.
const ARCHIMATE_LIGHT_BASE: ArchimatePaletteSpec = {
  business: { fill: "#fef3b5", border: "#a1840e", text: "#1e1a05", icon: "#6b5500" },
  application: { fill: "#cfe9fc", border: "#2b7cb3", text: "#0b2239", icon: "#165a8a" },
  technology: { fill: "#c9f2c9", border: "#3d8b40", text: "#0d2912", icon: "#236126" },
  physical: { fill: "#d6ebd4", border: "#4a7c59", text: "#102818", icon: "#2f5d3e" },
  motivation: { fill: "#e5d8fc", border: "#7050b8", text: "#201242", icon: "#523694" },
  strategy: { fill: "#f5dec4", border: "#ac6e2a", text: "#2b1905", icon: "#825017" },
  implementation: { fill: "#fde0e0", border: "#b85258", text: "#331013", icon: "#8a3339" },
  grouping: { fill: "#f8fafc", tabFill: "#e2e8f0", border: "#64748b", text: "#1e293b", icon: "#475569" },
  location: { fill: "#f5e6d8", border: "#a6632a", text: "#291708", icon: "#7c471b" },
  junction: { fill: "#ffffff", border: "#0f172a" },
};

const ARCHIMATE_DARK_BASE: ArchimatePaletteSpec = {
  business: { fill: "#423815", border: "#d4b64c", text: "#fef6d0", icon: "#f3d977" },
  application: { fill: "#16364d", border: "#5cb0e6", text: "#e0f2fe", icon: "#7cc4f5" },
  technology: { fill: "#183b22", border: "#62c271", text: "#dcfce7", icon: "#82d990" },
  physical: { fill: "#1d3629", border: "#76b38b", text: "#e2f5e9", icon: "#94cca7" },
  motivation: { fill: "#2c2147", border: "#a68be8", text: "#f1ebff", icon: "#bca6f5" },
  strategy: { fill: "#402c18", border: "#dba05c", text: "#fdf1e2", icon: "#edb97e" },
  implementation: { fill: "#452024", border: "#e08288", text: "#fdecec", icon: "#f0a1a6" },
  grouping: { fill: "#1e293b", tabFill: "#334155", border: "#94a3b8", text: "#f1f5f9", icon: "#cbd5e1" },
  location: { fill: "#3d2817", border: "#d9965b", text: "#faede0", icon: "#ebb380" },
  junction: { fill: "#0f172a", border: "#f1f5f9" },
};

function flattenPalette(spec: ArchimatePaletteSpec): ArchimateColorTokens {
  return {
    businessFill: spec.business.fill,
    businessBorder: spec.business.border,
    businessText: spec.business.text,
    businessIcon: spec.business.icon,
    applicationFill: spec.application.fill,
    applicationBorder: spec.application.border,
    applicationText: spec.application.text,
    applicationIcon: spec.application.icon,
    technologyFill: spec.technology.fill,
    technologyBorder: spec.technology.border,
    technologyText: spec.technology.text,
    technologyIcon: spec.technology.icon,
    physicalFill: spec.physical.fill,
    physicalBorder: spec.physical.border,
    physicalText: spec.physical.text,
    physicalIcon: spec.physical.icon,
    motivationFill: spec.motivation.fill,
    motivationBorder: spec.motivation.border,
    motivationText: spec.motivation.text,
    motivationIcon: spec.motivation.icon,
    strategyFill: spec.strategy.fill,
    strategyBorder: spec.strategy.border,
    strategyText: spec.strategy.text,
    strategyIcon: spec.strategy.icon,
    implementationFill: spec.implementation.fill,
    implementationBorder: spec.implementation.border,
    implementationText: spec.implementation.text,
    implementationIcon: spec.implementation.icon,
    groupingFill: spec.grouping.fill,
    groupingTabFill: spec.grouping.tabFill,
    groupingBorder: spec.grouping.border,
    groupingText: spec.grouping.text,
    groupingIcon: spec.grouping.icon,
    locationFill: spec.location.fill,
    locationBorder: spec.location.border,
    locationText: spec.location.text,
    locationIcon: spec.location.icon,
    junctionFill: spec.junction.fill,
    junctionBorder: spec.junction.border,
  };
}

function resolveRgb(input: string | undefined, fallback: RgbColor): RgbColor {
  if (!input) return fallback;
  const parsed = parseRgb(input);
  return parsed.length === 3 ? parsed : fallback;
}

function ensureContrastAgainst(
  candidate: RgbColor,
  backgrounds: readonly RgbColor[],
  minRatio: number,
  extreme: RgbColor,
): RgbColor {
  const quantizedBackgrounds = backgrounds.map(quantizeRgb);
  const initial = quantizeRgb(candidate);
  if (quantizedBackgrounds.every((bg) => contrastRatio(initial, bg) >= minRatio)) {
    return initial;
  }
  for (let amount = 99; amount >= 0; amount--) {
    const stepped = quantizeRgb(mixRgb(candidate, extreme, amount / 100));
    if (quantizedBackgrounds.every((bg) => contrastRatio(stepped, bg) >= minRatio)) {
      return stepped;
    }
  }
  return extreme;
}

export interface ArchimateSemanticInputs {
  surface: { default: string; subtle: string; raised: string };
  text: { primary: string; secondary: string };
  border: { subtle: string; strong: string };
}

/**
 * Derive ArchiMate 3.2 layer colours adapted marginally to the active theme
 * polarity and surface/ink neutrals while guaranteeing WCAG AA contrast.
 */
export function archimateColorsOf(semantic: ArchimateSemanticInputs): ArchimateColorTokens {
  const surfaceDefault = parseRgb(semantic.surface.default);
  if (surfaceDefault.length !== 3) {
    return flattenPalette(ARCHIMATE_LIGHT_BASE);
  }
  const isDark = rgbLuminance(surfaceDefault) <= 0.179;
  const base = isDark ? ARCHIMATE_DARK_BASE : ARCHIMATE_LIGHT_BASE;
  const extreme: RgbColor = isDark ? [1, 1, 1] : [0, 0, 0];

  const surfaceRaised = resolveRgb(semantic.surface.raised, surfaceDefault);
  const surfaceSubtle = resolveRgb(semantic.surface.subtle, surfaceRaised);
  const textPrimary = resolveRgb(semantic.text.primary, extreme);
  const textSecondary = resolveRgb(semantic.text.secondary, textPrimary);
  const borderStrong = resolveRgb(semantic.border.strong, textSecondary);

  const adapted = {} as Record<string, ArchimateLayerSpec>;
  for (const layer of CHROMATIC_LAYERS) {
    const spec = base[layer];
    // Keep >= 94% of the canonical ArchiMate hue; blend only 6% toward the theme surface.
    const fill = mixRgb(parseRgb(spec.fill), surfaceRaised, 0.94);
    const text = ensureContrastAgainst(
      mixRgb(parseRgb(spec.text), textPrimary, 0.9),
      [fill],
      7.0,
      extreme,
    );
    const border = ensureContrastAgainst(
      mixRgb(parseRgb(spec.border), textPrimary, 0.95),
      [fill],
      3.1,
      extreme,
    );
    const icon = ensureContrastAgainst(
      mixRgb(parseRgb(spec.icon), textPrimary, 0.95),
      [fill],
      3.1,
      extreme,
    );
    adapted[layer] = {
      fill: toHex(fill),
      border: toHex(border),
      text: toHex(text),
      icon: toHex(icon),
    };
  }

  const grpFill = mixRgb(parseRgb(base.grouping.fill), surfaceSubtle, 0.8);
  const grpTabFill = mixRgb(parseRgb(base.grouping.tabFill), surfaceSubtle, 0.8);
  const grpText = ensureContrastAgainst(
    mixRgb(parseRgb(base.grouping.text), textPrimary, 0.75),
    [grpFill, grpTabFill],
    4.5,
    extreme,
  );
  const grpBorder = ensureContrastAgainst(
    mixRgb(parseRgb(base.grouping.border), borderStrong, 0.85),
    [grpFill, grpTabFill],
    3.1,
    extreme,
  );
  const grpIcon = ensureContrastAgainst(
    mixRgb(parseRgb(base.grouping.icon), textSecondary, 0.8),
    [grpFill, grpTabFill],
    3.1,
    extreme,
  );

  const junctionFill = surfaceDefault;
  const junctionBorder = ensureContrastAgainst(textPrimary, [junctionFill], 4.5, extreme);

  return flattenPalette({
    ...(adapted as Omit<ArchimatePaletteSpec, "grouping" | "junction">),
    grouping: {
      fill: toHex(grpFill),
      tabFill: toHex(grpTabFill),
      border: toHex(grpBorder),
      text: toHex(grpText),
      icon: toHex(grpIcon),
    },
    junction: {
      fill: toHex(junctionFill),
      border: toHex(junctionBorder),
    },
  });
}
