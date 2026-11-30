import { contrastRatio, mixRgb, parseRgb, rgbLuminance, toHex } from "./color-math.js";

/** Opaque shipped semantic colours; derive flow ink that survives the frozen dim opacity. */
export function flowInk(semanticInk: string, semanticBackground: string, semanticPage: string): string {
  const ink = parseRgb(semanticInk);
  const background = parseRgb(semanticBackground);
  const page = parseRgb(semanticPage);
  // Unresolved custom CSS inputs retain their authored token; shipped modes are gated in tests.
  if (ink.length !== 3 || background.length !== 3 || page.length !== 3) return semanticInk;
  const extreme = rgbLuminance(background) > 0.179 ? [0, 0, 0] : [1, 1, 1];
  for (let amount = 100; amount >= 0; amount--) {
    const candidate = mixRgb(ink, extreme, amount / 100).map((v) => Math.round(v * 255) / 255);
    if ([1, 0.6].every((alpha) => contrastRatio(mixRgb(candidate, page, alpha), mixRgb(background, page, alpha)) >= 4.5)) {
      return amount === 100 ? semanticInk : toHex(candidate);
    }
  }
  return toHex(extreme);
}
