// compile({source, profileId}): accepts exactly those two fields and returns a
// Promise<Outcome>. The registry derives format, target and the virtual
// filename from profileId; caller-supplied format, target, filenames, resolver
// options and digest overrides are rejected at admission.

import { admitPreactHtm } from "./admission.js";
import { inputKeyOf, outputDigestOf, sourceDigestOf } from "./codec.js";
import { KIT_DIGEST } from "./digests.js";
import { KIT_JSON } from "./kit-identity.js";
import { RUNTIME_PACK_DIGEST } from "./pack-digest.js";
import { allowListDigestOf } from "./policy.js";
import { lookupProfile } from "./registry.js";
import type { CompileOutcome, Diagnostic } from "./types.js";

const textEncoder = new TextEncoder();

export const EMPTY_TREE_DIGEST = "df3f619804a92fdb4057192dc43dd748ea778adc52bc498ce80524c014b81119";

function refused(code: string, message: string, stage: Diagnostic["stage"] = "request"): CompileOutcome {
  return {
    status: "refused",
    code,
    diagnostics: [{ code, severity: "error", stage, message, path: "Island.mjs" }],
  };
}

export interface BuildDigests {
  allowListDigest: string;
  kitDigest: string;
  runtimePackDigest: string;
  typeBundleDigest: string;
}

export async function getBuildDigests(): Promise<BuildDigests> {
  const allowListDigest = await allowListDigestOf();
  // The private pack closure digest is injected at build time over every
  // pack file (stable logical paths, JCS pack.json). It is not recomputed
  // here: the worker derives the same registered build as the pack builder.
  if (!/^[0-9a-f]{64}$/.test(RUNTIME_PACK_DIGEST)) {
    throw new Error("runtime pack digest is not a pinned hex64 build constant");
  }
  const typeBundleDigest = "df3f619804a92fdb4057192dc43dd748ea778adc52bc498ce80524c014b81119";
  return { allowListDigest, kitDigest: KIT_DIGEST, runtimePackDigest: RUNTIME_PACK_DIGEST, typeBundleDigest };
}

export async function compile(request: unknown): Promise<CompileOutcome> {
  if (typeof request !== "object" || request === null) {
    return refused("invalid-request", "request must be an object with source and profileId");
  }
  const keys = Object.keys(request as Record<string, unknown>).sort();
  if (keys.length !== 2 || keys[0] !== "profileId" || keys[1] !== "source") {
    return refused("invalid-request", "request accepts exactly source and profileId");
  }
  const { source, profileId } = request as { source: unknown; profileId: unknown };
  if (typeof source !== "string" || typeof profileId !== "string") {
    return refused("invalid-request", "source and profileId must be strings");
  }

  const profile = lookupProfile(profileId);
  if (profile === undefined) {
    return {
      status: "refused",
      code: "profile-unknown",
      diagnostics: [
        { code: "profile-unknown", severity: "error", stage: "request", message: `unknown profile ${profileId}`, path: "Island.mjs" },
      ],
    };
  }
  if (!profile.shipped) {
    return {
      status: "refused",
      code: "profile-unavailable",
      diagnostics: [
        {
          code: "profile-unavailable",
          severity: "error",
          stage: "request",
          message: `profile ${profileId} is registered but unshipped`,
          path: profile.filename,
        },
      ],
    };
  }

  const admission = admitPreactHtm(source);
  if (!admission.ok) {
    return { status: "refused", code: admission.code, diagnostics: admission.diagnostics };
  }

  let sourceDigest: string;
  try {
    sourceDigest = await sourceDigestOf(source);
  } catch {
    return refused("invalid-request", "source is ill-formed");
  }

  const digests = await getBuildDigests();
  const record = {
    allowListDigest: digests.allowListDigest,
    format: profile.format,
    kitDigest: digests.kitDigest,
    profileId: profile.profileId,
    runtimePackDigest: digests.runtimePackDigest,
    sourceDigest,
    target: profile.target,
    typeBundleDigest: digests.typeBundleDigest,
  };
  const inputKey = await inputKeyOf(record);
  const code = textEncoder.encode(source);
  const outputDigest = await outputDigestOf({ "main.mjs": code });

  return { status: "ok", code, imports: admission.imports, inputKey, outputDigest };
}

export { KIT_JSON };
