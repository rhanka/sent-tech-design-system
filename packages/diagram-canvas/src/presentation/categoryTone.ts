export type DiagramToneSlot =
  | "primary"
  | "info"
  | "success"
  | "warning"
  | "error"
  | "category1"
  | "category2"
  | "category3"
  | "category4"
  | "category5"
  | "category6"
  | "category7"
  | "category8";

export interface DiagramTonePaint {
  /** Strong accent fill used on card accent bars and legend swatches. */
  readonly accent: string;
  /** Tinted card frame border color. */
  readonly border: string;
  /** Light zone background color (contrast-safe for primary & secondary text). */
  readonly zoneSurface: string;
  /** Zone outer frame stroke color. */
  readonly zoneBorder: string;
  /** Semantic token variable for legend swatch rendering (`--st-semantic-*`). */
  readonly swatchFill: string;
  /** Palette slot when resolved to a shipped `diagramTone` theme slot. */
  readonly slot?: DiagramToneSlot;
  /** Default hex fallback color. */
  readonly hex: string;
}

export interface DiagramToneSlotDefaults {
  readonly accent: string;
  readonly border: string;
  readonly zoneSurface: string;
  readonly zoneBorder: string;
  readonly semanticVar: string;
}

export const DIAGRAM_TONE_SLOTS: readonly DiagramToneSlot[] = [
  "primary",
  "info",
  "success",
  "warning",
  "error",
  "category1",
  "category2",
  "category3",
  "category4",
  "category5",
  "category6",
  "category7",
  "category8",
] as const;

export const DIAGRAM_TONE_DEFAULTS: Readonly<Record<DiagramToneSlot, DiagramToneSlotDefaults>> = {
  primary: {
    accent: "#2563eb",
    border: "#73accf",
    zoneSurface: "#e6f0f6",
    zoneBorder: "#73accf",
    semanticVar: "--st-semantic-action-primary",
  },
  info: {
    accent: "#2563eb",
    border: "#87a9f4",
    zoneSurface: "#e9effd",
    zoneBorder: "#87a9f4",
    semanticVar: "--st-semantic-feedback-info",
  },
  success: {
    accent: "#16a34a",
    border: "#7fcc9b",
    zoneSurface: "#e8f6ed",
    zoneBorder: "#7fcc9b",
    semanticVar: "--st-semantic-feedback-success",
  },
  warning: {
    accent: "#d97706",
    border: "#eab476",
    zoneSurface: "#fbf1e6",
    zoneBorder: "#eab476",
    semanticVar: "--st-semantic-feedback-warning",
  },
  error: {
    accent: "#dc2626",
    border: "#ec8888",
    zoneSurface: "#fce9e9",
    zoneBorder: "#ec8888",
    semanticVar: "--st-semantic-feedback-error",
  },
  category1: {
    accent: "#4E79A7",
    border: "#9eb5cf",
    zoneSurface: "#edf2f6",
    zoneBorder: "#9eb5cf",
    semanticVar: "--st-semantic-data-category1",
  },
  category2: {
    accent: "#F28E2B",
    border: "#f8c18a",
    zoneSurface: "#fef4ea",
    zoneBorder: "#f8c18a",
    semanticVar: "--st-semantic-data-category2",
  },
  category3: {
    accent: "#E15759",
    border: "#efa3a4",
    zoneSurface: "#fceeee",
    zoneBorder: "#efa3a4",
    semanticVar: "--st-semantic-data-category3",
  },
  category4: {
    accent: "#76B7B2",
    border: "#b4d7d5",
    zoneSurface: "#f1f8f7",
    zoneBorder: "#b4d7d5",
    semanticVar: "--st-semantic-data-category4",
  },
  category5: {
    accent: "#59A14F",
    border: "#a4cb9e",
    zoneSurface: "#eef6ed",
    zoneBorder: "#a4cb9e",
    semanticVar: "--st-semantic-data-category5",
  },
  category6: {
    accent: "#EDC948",
    border: "#efce5a",
    zoneSurface: "#fdfaed",
    zoneBorder: "#efce5a",
    semanticVar: "--st-semantic-data-category6",
  },
  category7: {
    accent: "#B07AA1",
    border: "#d4b6cb",
    zoneSurface: "#f7f2f6",
    zoneBorder: "#d4b6cb",
    semanticVar: "--st-semantic-data-category7",
  },
  category8: {
    accent: "#FF9DA7",
    border: "#ffbfc6",
    zoneSurface: "#fff5f6",
    zoneBorder: "#ffbfc6",
    semanticVar: "--st-semantic-data-category8",
  },
};

const FALLBACK_CATEGORY_SLOTS: readonly DiagramToneSlot[] = [
  "category1",
  "category2",
  "category3",
  "category4",
  "category5",
  "category6",
  "category7",
] as const;

const TOKEN_SLOT_ALIASES: Readonly<Record<string, DiagramToneSlot>> = {
  primary: "primary",
  brand: "primary",
  "accent.primary": "primary",
  "st-accent-primary": "primary",
  "st-semantic-action-primary": "primary",
  "semantic.action.primary": "primary",
  "--st-semantic-action-primary": "primary",

  "accent.secondary": "category2",
  "semantic.data.category1": "category1",
  "semantic.data.category2": "category2",
  "semantic.data.category3": "category3",
  "semantic.data.category4": "category4",
  "semantic.data.category5": "category5",
  "semantic.data.category6": "category6",
  "semantic.data.category7": "category7",
  "semantic.data.category8": "category8",
  "st-semantic-data-category1": "category1",
  "st-semantic-data-category2": "category2",
  "st-semantic-data-category3": "category3",
  "st-semantic-data-category4": "category4",
  "st-semantic-data-category5": "category5",
  "st-semantic-data-category6": "category6",
  "st-semantic-data-category7": "category7",
  "st-semantic-data-category8": "category8",
  "--st-semantic-data-category1": "category1",
  "--st-semantic-data-category2": "category2",
  "--st-semantic-data-category3": "category3",
  "--st-semantic-data-category4": "category4",
  "--st-semantic-data-category5": "category5",
  "--st-semantic-data-category6": "category6",
  "--st-semantic-data-category7": "category7",
  "--st-semantic-data-category8": "category8",
  category1: "category1",
  category2: "category2",
  category3: "category3",
  category4: "category4",
  category5: "category5",
  category6: "category6",
  category7: "category7",
  category8: "category8",

  info: "info",
  "feedback.info": "info",
  "semantic.feedback.info": "info",
  "st-feedback-info": "info",
  "st-semantic-feedback-info": "info",
  "--st-semantic-feedback-info": "info",

  success: "success",
  positive: "success",
  "feedback.positive": "success",
  "feedback.success": "success",
  "semantic.feedback.success": "success",
  "st-feedback-positive": "success",
  "st-feedback-success": "success",
  "st-semantic-feedback-success": "success",
  "--st-semantic-feedback-success": "success",

  warning: "warning",
  "feedback.warning": "warning",
  "semantic.feedback.warning": "warning",
  "st-feedback-warning": "warning",
  "st-semantic-feedback-warning": "warning",
  "--st-semantic-feedback-warning": "warning",

  error: "error",
  negative: "error",
  danger: "error",
  "feedback.negative": "error",
  "feedback.error": "error",
  "semantic.feedback.error": "error",
  "st-feedback-negative": "error",
  "st-feedback-error": "error",
  "st-semantic-feedback-error": "error",
  "--st-semantic-feedback-error": "error",
};

function fallbackSlotForSeed(seed: string): DiagramToneSlot {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_CATEGORY_SLOTS[hash % FALLBACK_CATEGORY_SLOTS.length]!;
}

export function resolveSlotFromToken(token: string | undefined): DiagramToneSlot | undefined {
  if (token === undefined) return undefined;
  const trimmed = token.trim();
  if (trimmed === "") return undefined;
  return TOKEN_SLOT_ALIASES[trimmed] ?? TOKEN_SLOT_ALIASES[trimmed.toLowerCase()];
}

function isDirectCssColor(trimmed: string): boolean {
  return /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lch|lab|color-mix|color|var)\s*\()/i.test(
    trimmed,
  );
}

function resolveCustomTokenCssVar(trimmed: string): string {
  if (trimmed.startsWith("--")) return trimmed;
  if (trimmed.startsWith("st-")) return `--${trimmed}`;
  if (trimmed.startsWith("semantic.")) return `--st-${trimmed.replaceAll(".", "-")}`;
  return `--st-semantic-${trimmed.replaceAll(".", "-")}`;
}

function paintFromSlot(slot: DiagramToneSlot): DiagramTonePaint {
  const def = DIAGRAM_TONE_DEFAULTS[slot];
  return {
    accent: `var(--st-component-diagramTone-${slot}-accent, ${def.accent})`,
    border: `var(--st-component-diagramTone-${slot}-border, ${def.border})`,
    zoneSurface: `var(--st-component-diagramTone-${slot}-zoneSurface, ${def.zoneSurface})`,
    zoneBorder: `var(--st-component-diagramTone-${slot}-zoneBorder, ${def.zoneBorder})`,
    swatchFill: `var(${def.semanticVar}, ${def.accent})`,
    slot,
    hex: def.accent,
  };
}

function paintFromColorExpr(accentExpr: string, hexFallback: string): DiagramTonePaint {
  const cardSurface = "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised, #ffffff))";
  const zoneBaseSurface = "var(--st-component-diagramZone-surface, var(--st-semantic-surface-raised, #ffffff))";
  return {
    accent: accentExpr,
    border: `color-mix(in srgb, ${accentExpr} 38%, ${cardSurface})`,
    zoneSurface: `color-mix(in srgb, ${accentExpr} 10%, ${zoneBaseSurface})`,
    zoneBorder: `color-mix(in srgb, ${accentExpr} 48%, ${zoneBaseSurface})`,
    swatchFill: accentExpr,
    hex: hexFallback,
  };
}

interface NeutralTokenSpec {
  readonly cssVar: string;
  readonly hex: string;
  /** Optional contrast-safe surface expression when the raw token is mid-tone (e.g. border.strong). */
  readonly surfaceExpr?: string;
}

const NEUTRAL_CARD_SURFACE =
  "var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised, #ffffff))";

const NEUTRAL_SURFACE_TOKENS: Readonly<Record<string, NeutralTokenSpec>> = {
  "semantic.surface.raised": { cssVar: "--st-semantic-surface-raised", hex: "#ffffff" },
  "st-semantic-surface-raised": { cssVar: "--st-semantic-surface-raised", hex: "#ffffff" },
  "--st-semantic-surface-raised": { cssVar: "--st-semantic-surface-raised", hex: "#ffffff" },
  "semantic.surface.default": { cssVar: "--st-semantic-surface-default", hex: "#ffffff" },
  "st-semantic-surface-default": { cssVar: "--st-semantic-surface-default", hex: "#ffffff" },
  "--st-semantic-surface-default": { cssVar: "--st-semantic-surface-default", hex: "#ffffff" },
  "semantic.surface.subtle": { cssVar: "--st-semantic-surface-subtle", hex: "#f8fafc" },
  "st-semantic-surface-subtle": { cssVar: "--st-semantic-surface-subtle", hex: "#f8fafc" },
  "--st-semantic-surface-subtle": { cssVar: "--st-semantic-surface-subtle", hex: "#f8fafc" },
  "semantic.border.subtle": { cssVar: "--st-semantic-border-subtle", hex: "#e2e8f0" },
  "st-semantic-border-subtle": { cssVar: "--st-semantic-border-subtle", hex: "#e2e8f0" },
  "--st-semantic-border-subtle": { cssVar: "--st-semantic-border-subtle", hex: "#e2e8f0" },
  "semantic.border.strong": {
    cssVar: "--st-semantic-border-strong",
    hex: "#94a3b8",
    surfaceExpr: `color-mix(in srgb, var(--st-semantic-border-strong, #94a3b8) 18%, ${NEUTRAL_CARD_SURFACE})`,
  },
  "st-semantic-border-strong": {
    cssVar: "--st-semantic-border-strong",
    hex: "#94a3b8",
    surfaceExpr: `color-mix(in srgb, var(--st-semantic-border-strong, #94a3b8) 18%, ${NEUTRAL_CARD_SURFACE})`,
  },
  "--st-semantic-border-strong": {
    cssVar: "--st-semantic-border-strong",
    hex: "#94a3b8",
    surfaceExpr: `color-mix(in srgb, var(--st-semantic-border-strong, #94a3b8) 18%, ${NEUTRAL_CARD_SURFACE})`,
  },
};

function paintFromNeutralSurface(spec: NeutralTokenSpec): DiagramTonePaint {
  const cardBorder = "var(--st-component-diagramCard-border, var(--st-semantic-border-strong, #64748b))";
  const zoneBorder = "var(--st-component-diagramZone-border, var(--st-semantic-border-strong, #64748b))";
  const tokenExpr = `var(${spec.cssVar}, ${spec.hex})`;
  return {
    accent: cardBorder,
    border: cardBorder,
    zoneSurface: spec.surfaceExpr ?? tokenExpr,
    zoneBorder,
    swatchFill: tokenExpr,
    hex: spec.hex,
  };
}

/**
 * Resolve an authored category token (from `categoryTokens` or `palette`) to a
 * unified `DiagramTonePaint` shared across cards, zones, and legend swatches.
 */
export function resolveCategoryTokenToPaint(
  token: string | undefined,
  category?: string,
): DiagramTonePaint {
  if (token === undefined || token.trim() === "") {
    return paintFromSlot(fallbackSlotForSeed(category ?? "neutral"));
  }
  const trimmed = token.trim();
  const slot = resolveSlotFromToken(trimmed);
  if (slot !== undefined) {
    return paintFromSlot(slot);
  }
  const neutral = NEUTRAL_SURFACE_TOKENS[trimmed] ?? NEUTRAL_SURFACE_TOKENS[trimmed.toLowerCase()];
  if (neutral !== undefined) {
    return paintFromNeutralSurface(neutral);
  }
  if (isDirectCssColor(trimmed)) {
    return paintFromColorExpr(trimmed, trimmed);
  }
  const cssVar = resolveCustomTokenCssVar(trimmed);
  const fallbackHex = DIAGRAM_TONE_DEFAULTS[fallbackSlotForSeed(trimmed + (category ?? ""))].accent;
  const accentExpr = `var(${cssVar}, ${fallbackHex})`;
  return paintFromColorExpr(accentExpr, fallbackHex);
}

/**
 * Resolve a standalone `tone` string passed directly to `DiagramCard` or
 * `DiagramZone` without a scene-resolved `tonePaint`. Returns `undefined` for
 * legacy non-category tones (`identity`, `proposal`, `neutral`) so `REQ-R7-28`
 * and standalone card/zone parity stay untouched.
 */
export function resolveDirectDiagramTone(tone: string | undefined): DiagramTonePaint | undefined {
  if (tone === undefined) return undefined;
  const trimmed = tone.trim();
  if (trimmed === "" || trimmed === "identity" || trimmed === "proposal" || trimmed === "neutral") {
    return undefined;
  }
  const slot = resolveSlotFromToken(trimmed);
  if (slot !== undefined) {
    return paintFromSlot(slot);
  }
  if (isDirectCssColor(trimmed)) {
    return paintFromColorExpr(trimmed, trimmed);
  }
  if (trimmed.startsWith("--st-") || trimmed.startsWith("st-")) {
    const cssVar = trimmed.startsWith("--") ? trimmed : `--${trimmed}`;
    const fallbackHex = DIAGRAM_TONE_DEFAULTS.primary.accent;
    return paintFromColorExpr(`var(${cssVar}, ${fallbackHex})`, fallbackHex);
  }
  return undefined;
}

/** Emit standalone CSS default custom properties for all shipped `diagramTone` slots. */
export function diagramToneCssDefaults(): string {
  return DIAGRAM_TONE_SLOTS.map((slot) => {
    const def = DIAGRAM_TONE_DEFAULTS[slot];
    return [
      `--st-component-diagramTone-${slot}-accent:${def.accent}`,
      `--st-component-diagramTone-${slot}-border:${def.border}`,
      `--st-component-diagramTone-${slot}-zoneSurface:${def.zoneSurface}`,
      `--st-component-diagramTone-${slot}-zoneBorder:${def.zoneBorder}`,
    ].join(";");
  }).join(";");
}
