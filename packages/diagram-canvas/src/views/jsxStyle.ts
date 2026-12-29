/** React and Preact expect a style object even during server rendering.
 * Split only at declaration boundaries, preserving quoted values, URLs,
 * function arguments and the spelling of custom properties. */
export function jsxStyle(css: string): Record<string, string> {
  const result: Record<string, string> = {};
  let start = 0, depth = 0, quote = "";
  for (let i = 0; i <= css.length; i++) {
    const c = css[i] ?? ";";
    if (c === "\\") { i++; continue; }
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === ";" && !depth) {
      const declaration = css.slice(start, i);
      start = i + 1;
      const colon = declaration.indexOf(":");
      if (colon < 1) continue;
      const name = declaration.slice(0, colon).trim();
      const key = name.startsWith("--") ? name :
        name.toLowerCase().replace(/^-ms-/, "ms-").replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      result[key] = declaration.slice(colon + 1).trim();
    }
  }
  return result;
}
