// Private pack shape for L1b: stable logical specifiers, the Elements chunk
// closure mapping, delivery headers and the public-output guard. The pack
// stages REAL upstream bytes: the pinned renderer installs, the real
// @sentropic/design-system-preact build (Button, Badge, KpiCard, DataTable),
// the real @sentropic/dataviz-preact build (ScoreCard, createDashboardStore)
// and the real @sentropic/design-system-elements browser closure (its entry
// plus every hashed chunk, each copied under a stable pack-local name).
// Source-hashed chunk names never leak into the manifest, the import map or
// any frame URL: every trusted lazy import resolves through the curated
// chunk table below plus the generated per-build lib mappings carried by
// pack-manifest.json. Rebuilds keep the staged names byte-identical.

/** Stable pack-local files with fixed names. Chunk files vary per upstream
 * build and are listed by the generated manifest instead. */
export const PACK_FILES = [
  "dataviz-preact.js",
  "ds-preact.js",
  "ds-styles.css",
  "elements.js",
  "htm.js",
  "jsx-runtime.js",
  "notices.txt",
  "pack-manifest.json",
  "pack.css",
  "pack.json",
  "preact-hooks.js",
  "preact.js",
  "signals-core.js",
  "signals.js",
  "theme.css",
] as const;

export type PackFile = (typeof PACK_FILES)[number];

/**
 * Trusted lazy source -> stable pack-local mapping for the Elements chunk
 * closure entry. Keys are the upstream logical paths (dist/browser/elements.js
 * and the five curated lazy members); values are the stable pack-local
 * files. Rebuilds keep these names byte-identical.
 */
export const PACK_LOCAL_CHUNKS: Record<string, string> = {
  "dist/browser/elements.js": "elements.js",
};

/**
 * Curated lazy members of the Elements closure: upstream chunk stem under
 * dist/browser/chunks/ -> stable pack-local file. The logical specifier is
 * the file name without its extension.
 */
export const PACK_ELEMENT_CHUNKS: Record<string, string> = {
  "bpmn-canvas": "elements-chunk-bpmn-canvas.js",
  "bpmn-mount": "elements-chunk-bpmn-mount.js",
  "focus-renderer": "elements-chunk-focus-renderer.js",
  entropic: "elements-chunk-theme-entropic.js",
  forge: "elements-chunk-theme-forge.js",
};

/** Stable file-name prefixes for generated (non-curated) chunk members. */
export const PACK_CHUNK_PREFIXES = ["elements-chunk-", "elements-lib-"] as const;

/** Authored-facing logical specifiers and their stable pack-local targets. */
export const PACK_IMPORT_MAP: Record<string, string> = {
  "@preact/signals": "signals.js",
  "@preact/signals-core": "signals-core.js",
  "@sentropic/dataviz-preact": "dataviz-preact.js",
  "@sentropic/design-system-preact": "ds-preact.js",
  "dist/browser/elements.js": "elements.js",
  htm: "htm.js",
  preact: "preact.js",
  "preact/hooks": "preact-hooks.js",
  "preact/jsx-runtime": "jsx-runtime.js",
};

/** A source chunk name is stable when it carries no content hash. */
export function isStableChunkName(name: string): boolean {
  if (name.includes("..") || name.includes("/") || name.includes("\\")) return false;
  if ((PACK_FILES as readonly string[]).includes(name)) return true;
  if (!/^[a-z0-9][a-z0-9.-]*\.js$/i.test(name)) return false;
  const stem = name.slice(0, -3);
  const prefix = PACK_CHUNK_PREFIXES.find((candidate) => stem.startsWith(candidate));
  if (prefix === undefined) return false;
  // A remainder that is nothing but a hash run is a leaked content hash:
  // pure hex, or a long digit-bearing run. Plain words, however long, and
  // hyphenated names stay stable.
  const rest = stem.slice(prefix.length);
  if (rest.length === 0 || /^[0-9a-f]{6,}$/i.test(rest)) return false;
  if (!rest.includes("-") && rest.length >= 8 && /[0-9]/.test(rest)) return false;
  return true;
}

/** Delivery headers for every private pack read. No CORS allowance, ever. */
export function packResponseHeaders(): Record<string, string> {
  return {
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
}

/** Guard: private pack bytes must never be served with a CORS allowance. */
export function assertPrivateHeaders(headers: Record<string, string>): void {
  const lowered: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) lowered[key.toLowerCase()] = value;
  if (lowered["access-control-allow-origin"] !== undefined) {
    throw new Error("private pack must omit Access-Control-Allow-Origin");
  }
  if (lowered["cache-control"] !== "private, no-store") {
    throw new Error("private pack must send Cache-Control: private, no-store");
  }
  if (lowered["cross-origin-resource-policy"] !== "same-origin") {
    throw new Error("private pack must send Cross-Origin-Resource-Policy: same-origin");
  }
}

/**
 * Public-output guard: no private entry, chunk, runtime copy, source map or
 * archive may be copied to a public asset tree, a wildcard-CORS endpoint or
 * a public CI artifact. The build and the tests both enforce this list.
 */
const PUBLIC_FORBIDDEN = [/^dist\/browser\//, /^dist\/\.runtime\//, /\.map$/, /\.tgz$/, /^pack\//, /^public\//];

export function isPublicOutputPath(path: string): boolean {
  if (path.startsWith("dist/.runtime/")) return true;
  if (!path.startsWith("dist/")) return false;
  if (path.startsWith("dist/pack/")) return true;
  if (path.startsWith("dist/public/")) return true;
  return PUBLIC_FORBIDDEN.some((pattern) => pattern.test(path));
}

/** Child document policy: no network, ancestors limited to the A/B chain. */
export function framePolicyMeta(nonce: string, ancestors: string): string {
  const policy = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' blob:`,
    "style-src 'self' blob: 'unsafe-inline'",
    "connect-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    `frame-ancestors ${ancestors}`,
  ].join("; ");
  return `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
}
