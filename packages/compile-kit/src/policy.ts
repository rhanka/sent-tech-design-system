// Shared admission policy for L1a. The hashed policy covers profile rules,
// the refusal-policy revision, limits, exact author imports/exports, emitted
// imports and permitted primitives. Set-valued arrays are sorted lexically by
// unsigned UTF-8 bytes with no duplicates before hashing.

import { canonicalJsonBytes, sha256Hex } from "./codec.js";
import { PREACT_HTM_MANIFEST } from "./manifest.js";
import { DS_CUSTOM_ELEMENT_TAGS } from "./registry.js";

export const REFUSAL_POLICY_REVISION = "l1a.1";

export const POLICY_LIMITS = {
  maxSourceBytes: 65536,
  maxImports: 20,
  maxHtmlTemplates: 20,
  maxDiagnostics: 20,
} as const;

export const PERMITTED_INTRINSICS = ["button", "div", "span"] as const;

export const REFUSAL_CODES = [
  "compiler_failed",
  "eval-not-allowed",
  "import-not-allowed",
  "invalid-request",
  "limit-exceeded",
  "profile-unavailable",
  "profile-unknown",
  "style-not-allowed",
  "svg-hand-drawn-not-allowed",
  "syntax-not-erasable",
] as const;

function sortedUnique(values: readonly string[], what: string): string[] {
  const out = [...values].sort();
  for (let index = 1; index < out.length; index += 1) {
    if (out[index] === out[index - 1]) throw new Error(`duplicate ${what}: ${out[index]}`);
  }
  const encoded = out.map((v) => new TextEncoder().encode(v));
  for (let index = 1; index < encoded.length; index += 1) {
    const a = encoded[index - 1] as Uint8Array;
    const b = encoded[index] as Uint8Array;
    const n = Math.min(a.length, b.length);
    let order = a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
    for (let k = 0; k < n; k += 1) {
      if (a[k] !== b[k]) {
        order = (a[k] as number) < (b[k] as number) ? -1 : 1;
        break;
      }
    }
    if (order > 0) throw new Error(`unsorted ${what}`);
  }
  return out;
}

export interface PolicyDocument {
  revision: string;
  profiles: string[];
  shipped: string[];
  limits: Record<string, number>;
  authorImports: string[];
  authorExports: Record<string, string[]>;
  emittedImports: string[];
  permittedIntrinsics: string[];
  permittedCustomElements: string[];
  refusalCodes: string[];
}

export function buildPolicy(): PolicyDocument {
  const authorImports = sortedUnique(
    PREACT_HTM_MANIFEST.map((entry) => entry.specifier),
    "author imports",
  );
  const authorExports: Record<string, string[]> = {};
  for (const entry of PREACT_HTM_MANIFEST) {
    authorExports[entry.specifier] = sortedUnique(entry.exports, `exports of ${entry.specifier}`);
  }
  return {
    revision: REFUSAL_POLICY_REVISION,
    profiles: ["preact-htm.v1", "preact-jsx.v1", "svelte-runes.v1", "vue-vapor.v1"],
    shipped: ["preact-htm.v1"],
    limits: { ...POLICY_LIMITS },
    authorImports,
    authorExports,
    emittedImports: [...authorImports],
    permittedIntrinsics: [...PERMITTED_INTRINSICS].sort(),
    permittedCustomElements: sortedUnique([...DS_CUSTOM_ELEMENT_TAGS], "permitted custom elements"),
    refusalCodes: [...REFUSAL_CODES].sort(),
  };
}

export async function allowListDigestOf(policy: PolicyDocument = buildPolicy()): Promise<string> {
  return sha256Hex(canonicalJsonBytes(policy));
}
