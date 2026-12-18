// Office v1 uses opaque, encoded sRGB. Round once, after gamut clipping.
const clip = (c) => Math.max(0, Math.min(1, c));
function encode(linear) {
  const c = clip(linear);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

// Björn Ottosson's inverse OKLab matrices, D65.
function oklch(lightness, chroma, degrees) {
  const radians = (degrees % 360) * Math.PI / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ].map(encode);
}

function hsl(degrees, saturation, lightness) {
  const h = ((degrees % 360) + 360) % 360;
  const a = saturation * Math.min(lightness, 1 - lightness);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}

function number(text) {
  if (!/^[+-]?(?:\d*\.)?\d+$/.test(text) || !Number.isFinite(Number(text))) {
    throw new Error(`Expected numeric channel: ${text}`);
  }
  return Number(text);
}

function fraction(text, scale = 1) {
  return text.endsWith("%") ? number(text.slice(0, -1)) / 100 : number(text) / scale;
}

function channels(fn, args) {
  const legacy = args.includes(",");
  const parts = legacy ? args.split(/\s*,\s*/) : args.split(/\s*\/\s*/);
  const values = legacy ? parts.slice(0, 3) : parts[0].split(/\s+/);
  const alpha = parts.slice(legacy ? 3 : 1);
  if (values.length !== 3 || alpha.length > 1 || (alpha.length && fraction(alpha[0]) !== 1)) {
    throw new Error("Expected three opaque channels");
  }
  const [x, y, z] = values;
  if (fn === "rgb") {
    if (legacy && values.some((v) => v.endsWith("%") !== x.endsWith("%"))) {
      throw new Error("Mixed legacy RGB units");
    }
    return values.map((v) => fraction(v, 255));
  }
  if (fn === "hsl" && y.endsWith("%") && z.endsWith("%")) {
    return hsl(number(x.replace(/deg$/, "")), clip(fraction(y)), clip(fraction(z)));
  }
  if (fn === "oklch" && !legacy && number(y) >= 0) {
    return oklch(fraction(x), number(y), number(z.replace(/deg$/, "")));
  }
  throw new Error(`Unsupported ${fn} channels`);
}

export function officeRgb(paint) {
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(paint)) {
    const hex = paint.slice(1).toUpperCase();
    const expanded = hex.length < 5 ? hex.replace(/./g, "$&$&") : hex;
    if (expanded.length === 6 || expanded.endsWith("FF")) return expanded.slice(0, 6);
  }
  const match = /^(rgb|hsl|oklch)\(([^()]+)\)$/.exec(paint.toLowerCase());
  if (!match) throw new Error(`Unsupported Office paint: ${paint}`);
  return channels(match[1], match[2].trim()).map((c) => {
    if (!Number.isFinite(c)) throw new Error("Invalid colour");
    return Math.floor(255 * clip(c) + 0.5).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}

const generic = new Set([
  "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif",
  "ui-sans-serif", "ui-monospace", "ui-rounded", "emoji", "math", "fangsong",
  "-apple-system", "blinkmacsystemfont", "-webkit-system-font", "-moz-system-font"
]);

// A resolved family has lost its CSS quotes. A name such as "Source Sans 3"
// must still validate even though the final word is a number.
export function isOfficeFace(name) {
  return name.length > 0 && name === name.trim() &&
    !/[,()\x00-\x1f\x7f-\x9f\\]|^['"]|['"]$/.test(name) &&
    !/^(inherit|initial|revert|revert-layer|unset)$/i.test(name) &&
    !generic.has(name.toLowerCase());
}

export function officeFace(stack) {
  if (/[\x00-\x1f\x7f-\x9f\\]/.test(stack)) throw new Error("Invalid font stack");
  // Embedded commas are forbidden even inside quotes. Validate the entire list.
  let face;
  for (const part of stack.split(",")) {
    const match = /^(?:"([^"]*)"|'([^']*)'|([a-z-][a-z\d-]*(?: +[a-z-][a-z\d-]*)*))$/i.exec(part.trim());
    const name = match?.slice(1).find((s) => s !== undefined)?.trim();
    if (name && generic.has(name.toLowerCase())) continue;
    if (!name || !isOfficeFace(name)) {
      throw new Error(`Invalid family: ${part}`);
    }
    face ??= name;
  }
  if (!face) throw new Error("No concrete font family");
  return face;
}
