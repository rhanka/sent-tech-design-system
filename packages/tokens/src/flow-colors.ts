import { contrastRatio, mixRgb, parseRgb, quantizeRgb, rgbLuminance, toHex, type RgbColor } from "./color-math.js";

/** Opaque shipped semantic colours; derive flow ink that survives the frozen dim opacity. */
export function diagramToneBorder(accent: string, surface: string): string {
  const fg = parseRgb(accent);
  const bg = parseRgb(surface);
  if (fg.length !== 3 || bg.length !== 3) return `color-mix(in srgb, ${accent} 55%, ${surface})`;
  for (let pct = 55; pct <= 100; pct += 5) {
    const candidate = quantizeRgb(mixRgb(fg, bg, pct / 100));
    if (contrastRatio(candidate, bg) >= 1.5) return toHex(candidate);
  }
  return toHex(fg);
}

export function diagramToneZoneSurface(accent: string, surface: string, textPrimary: string, textSecondary: string): string {
  const fg = parseRgb(accent);
  const bg = parseRgb(surface);
  const t1 = parseRgb(textPrimary);
  const t2 = parseRgb(textSecondary);
  if (fg.length !== 3 || bg.length !== 3 || t1.length !== 3 || t2.length !== 3) {
    return `color-mix(in srgb, ${accent} 10%, ${surface})`;
  }
  const minT1 = Math.min(4.5, contrastRatio(t1, bg));
  const minT2 = contrastRatio(t2, bg) >= 4.5 ? 4.5 : Math.max(3, contrastRatio(t2, bg) - 0.15);
  const startPct = rgbLuminance(bg) > 0.179 ? 10 : 14;
  for (let pct = startPct; pct >= 0; pct--) {
    const candidate = quantizeRgb(mixRgb(fg, bg, pct / 100));
    if (contrastRatio(t1, candidate) >= minT1 && contrastRatio(t2, candidate) >= minT2) return toHex(candidate);
  }
  return surface;
}

/**
 * Owner 02/12 — the two alternating wrapper surfaces must read as two levels at
 * a glance, without a legend. `surface.raised`/`surface.subtle` sit 1.04:1
 * apart in light (`#ffffff` / `#f8fafc`) and dark (`21%` / `19%`), which reads
 * as one flat field, so the deeper level is darkened until the pair clears
 * `minRatio`. The deep end darkens in light and lightens in dark, following the
 * surface's own sense of depth. Unparseable inputs (custom CSS) pass through.
 */
export function diagramDepthSurfaces(
  surface: string,
  deeper: string,
  minRatio: number,
): { readonly surface1: string; readonly surface2: string } {
  const base = parseRgb(surface);
  const candidate = parseRgb(deeper);
  if (base.length !== 3 || candidate.length !== 3) return { surface1: surface, surface2: deeper };
  if (contrastRatio(base, candidate) >= minRatio) return { surface1: surface, surface2: deeper };
  const extreme: RgbColor = rgbLuminance(base) > 0.179 ? [0, 0, 0] : [1, 1, 1];
  // `mixRgb` weights its FIRST argument, so the semantic value starts at full
  // weight and gives way to the extreme in 1 % steps. The first step that
  // clears `minRatio` wins: the shallowest tint that still reads as a second
  // level, never a jump to black or white.
  let best = candidate;
  for (let share = 100; share >= 0; share--) {
    const step = quantizeRgb(mixRgb(candidate, extreme, share / 100));
    best = step;
    if (contrastRatio(base, step) >= minRatio) break;
  }
  return { surface1: surface, surface2: toHex(best) };
}

export function flowInk(semanticInk: string, semanticBackground: string, semanticPage: string): string {
  const ink = parseRgb(semanticInk);
  const background = parseRgb(semanticBackground);
  const page = parseRgb(semanticPage);
  // Unresolved custom CSS inputs retain their authored token; shipped modes are gated in tests.
  if (ink.length !== 3 || background.length !== 3 || page.length !== 3) return semanticInk;
  const extreme = rgbLuminance(background) > 0.179 ? [0, 0, 0] : [1, 1, 1];
  for (let amount = 100; amount >= 0; amount--) {
    const candidate = quantizeRgb(mixRgb(ink, extreme, amount / 100));
    if ([1, 0.6].every((alpha) => contrastRatio(mixRgb(candidate, page, alpha), mixRgb(background, page, alpha)) >= 4.5)) {
      return amount === 100 ? semanticInk : toHex(candidate);
    }
  }
  return toHex(extreme);
}
