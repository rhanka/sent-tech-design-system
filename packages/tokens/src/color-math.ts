export type RgbColor = readonly number[];

const gamma = (value: number) =>
  value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;

/** Parse `#hex`, `oklch(...)`, `hsl(...)`, or `rgb(...)` into unit sRGB channels. */
export function parseRgb(text: string): RgbColor {
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    return [...text.slice(1)].map((c) => parseInt(c + c, 16) / 255);
  }
  if (/^#[0-9a-f]{6}$/i.test(text)) {
    return [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16) / 255);
  }
  const values = text.match(/[-+]?\d*\.?\d+/g)?.map(Number) ?? [];
  if (text.startsWith("oklch")) {
    const [raw = 0, C = 0, h = 0] = values;
    const L = raw / (text.includes("%") ? 100 : 1);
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
    const [h = 0, S = 0, B = 0] = values;
    const s = S / 100;
    const l = B / 100;
    const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => {
      const k = (n + h / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    });
  }
  if (text.startsWith("rgb")) return values.slice(0, 3).map((v) => v / 255);
  return [];
}

export const rgbLuminance = (color: RgbColor): number =>
  color.reduce(
    (sum, v, i) =>
      sum + (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]!,
    0,
  );

export const mixRgb = (a: RgbColor, b: RgbColor, weightA: number): RgbColor =>
  a.map((v, i) => v * weightA + b[i]! * (1 - weightA));

export const contrastRatio = (a: RgbColor, b: RgbColor): number => {
  const x = rgbLuminance(a);
  const y = rgbLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

export const quantizeRgb = (color: RgbColor): RgbColor =>
  color.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255) / 255);

export function ensureContrastAgainst(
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

export const toHex = (color: RgbColor): string =>
  "#" +
  quantizeRgb(color)
    .map((v) => Math.round(v * 255).toString(16).padStart(2, "0"))
    .join("");
