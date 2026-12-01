import { contrastRatio, mixRgb, parseRgb, quantizeRgb, rgbLuminance, toHex } from "./color-math.js";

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
