// Private pack shape for L1b: stable logical specifiers, the Elements chunk
// closure mapping, delivery headers and the public-output guard. The main L1b
// review risk (P2) is the pack-local mapping of the Elements chunk closure:
// source-hashed chunk names must never leak into the manifest, the import
// map or any frame URL. Every trusted lazy import resolves through
// PACK_LOCAL_CHUNKS below, keyed by the upstream logical source path.

/** Stable pack-local files. No hashes, no credentials, no absolute URLs. */
export const PACK_FILES = [
  "dataviz-preact.js",
  "ds-preact.js",
  "ds-styles.css",
  "elements-chunk-bpmn.js",
  "elements-chunk-core.js",
  "elements-chunk-dossier.js",
  "elements.js",
  "htm.js",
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
 * closure. Keys are the upstream logical paths (e.g.
 * dist/browser/elements.js and its chunk closure); values are the stable
 * pack-local files. Rebuilds keep these names byte-identical.
 */
export const PACK_LOCAL_CHUNKS: Record<string, PackFile> = {
  "dist/browser/chunks/bpmn.js": "elements-chunk-bpmn.js",
  "dist/browser/chunks/core.js": "elements-chunk-core.js",
  "dist/browser/chunks/dossier.js": "elements-chunk-dossier.js",
  "dist/browser/elements.js": "elements.js",
};

/** Authored-facing logical specifiers and their stable pack-local targets. */
export const PACK_IMPORT_MAP: Record<string, PackFile> = {
  "@preact/signals": "signals.js",
  "@preact/signals-core": "signals-core.js",
  "@sentropic/dataviz-preact": "dataviz-preact.js",
  "@sentropic/design-system-preact": "ds-preact.js",
  htm: "htm.js",
  preact: "preact.js",
  "preact/hooks": "preact-hooks.js",
};

/** A source chunk name is stable when it carries no content hash. */
export function isStableChunkName(name: string): boolean {
  if (name.includes("..") || name.includes("/") || name.includes("\\")) return false;
  if (!/^[a-z0-9][a-z0-9.-]*\.js$/.test(name)) return false;
  // Hashed builds emit 6+ hex/base36 runs before the extension.
  const stem = name.slice(0, -3);
  if (/[-.]([0-9a-f]{6,}|[0-9a-z]{8,})$/.test(stem)) return false;
  return (PACK_FILES as readonly string[]).includes(name);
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
 * Public-output guard: no private entry, chunk, source map or archive may be
 * copied to a public asset tree, a wildcard-CORS endpoint or a public CI
 * artifact. The build and the tests both enforce this list.
 */
const PUBLIC_FORBIDDEN = [/^dist\/browser\//, /\.map$/, /\.tgz$/, /^pack\//, /^public\//];

export function isPublicOutputPath(path: string): boolean {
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
