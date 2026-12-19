// MIT · Studio port faea9376c
import { finite, clampUnit } from "./density.js";

function stableHash(value) {
  const text = String(value ?? "");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function colorForGroup(group, palette = []) {
  if (!palette.length) return undefined;
  const index = stableHash(group ?? "default") % palette.length;
  return palette[index];
}

function cssAlpha(value) {
  if (!finite(value)) return 1;
  return clampUnit(value > 1 ? value / 100 : value);
}

function cssChannel(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const numeric = Number.parseFloat(text);
  if (!Number.isFinite(numeric)) return null;
  return text.endsWith("%") ? numeric * 2.55 : numeric;
}

function cssAngle(value) {
  const text = String(value ?? "").trim().toLowerCase();
  const numeric = Number.parseFloat(text);
  if (!Number.isFinite(numeric)) return null;
  if (text.endsWith("rad")) return (numeric * 180) / Math.PI;
  if (text.endsWith("grad")) return numeric * 0.9;
  if (text.endsWith("turn")) return numeric * 360;
  return numeric;
}

function oklchToRgba(value) {
  const match = String(value ?? "").match(/^oklch\((.*)\)$/i);
  if (!match) return null;
  const parts = match[1].replace(/\//g, " / ").trim().split(/\s+/);
  const slash = parts.indexOf("/");
  const channels = slash >= 0 ? parts.slice(0, slash) : parts;
  if (channels.length < 3) return null;
  const lightnessText = channels[0];
  const chromaText = channels[1];
  const lightnessNumber = Number.parseFloat(lightnessText);
  const chromaNumber = Number.parseFloat(chromaText);
  const lightness = lightnessText.endsWith("%") ? lightnessNumber / 100 : lightnessNumber;
  const chroma = chromaText.endsWith("%") ? (chromaNumber / 100) * 0.4 : chromaNumber;
  const hue = cssAngle(channels[2]);
  if (![lightness, chroma, hue].every(Number.isFinite)) return null;
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const m = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const s = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l ** 3;
  const m3 = m ** 3;
  const s3 = s ** 3;
  const linear = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
  const toSrgb = (channel) => {
    const clamped = Math.max(0, Math.min(1, channel));
    return clamped <= 0.0031308
      ? clamped * 12.92
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  };
  const alpha = slash >= 0 ? cssAlpha(Number.parseFloat(parts[slash + 1])) : 1;
  return [
    Math.round(toSrgb(linear[0]) * 255),
    Math.round(toSrgb(linear[1]) * 255),
    Math.round(toSrgb(linear[2]) * 255),
    Math.round(alpha * 255),
  ];
}

export function cssColorToRgba(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const oklch = oklchToRgba(text);
  if (oklch) return oklch;
  const hex = text.replace(/^#/, "");
  if (/^[0-9a-f]{3,8}$/i.test(hex)) {
    const expanded = hex.length <= 4 ? [...hex].map((digit) => `${digit}${digit}`).join("") : hex;
    const values = [0, 2, 4].map((offset) => Number.parseInt(expanded.slice(offset, offset + 2), 16));
    const alpha = expanded.length === 8 ? Number.parseInt(expanded.slice(6, 8), 16) : 255;
    return [...values, alpha];
  }
  const rgbMatch = text.match(/^rgba?\((.*)\)$/i);
  if (!rgbMatch) return null;
  const parts = rgbMatch[1].replace(/,/g, " ").replace(/\//g, " / ").trim().split(/\s+/);
  const slash = parts.indexOf("/");
  const channels = slash >= 0 ? parts.slice(0, slash) : parts;
  if (channels.length < 3) return null;
  const rgb = channels.slice(0, 3).map(cssChannel);
  if (!rgb.every(Number.isFinite)) return null;
  const alpha = slash >= 0 ? cssAlpha(Number.parseFloat(parts[slash + 1])) : cssAlpha(Number.parseFloat(channels[3]));
  return [...rgb.map((channel) => Math.round(Math.max(0, Math.min(255, channel)))), Math.round(alpha * 255)];
}
