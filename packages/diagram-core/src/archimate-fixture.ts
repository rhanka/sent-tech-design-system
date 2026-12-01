/**
 * ArchiMate M1 fixture port (M1.1).
 *
 * Engram EG0 corpus (`engram:archimate-m1-corpus/1`, digest
 * `df455dd3b51e44990b2d899a400a4d974474a7f2e09e364130af801d3287b251`),
 * mirrored byte for byte from `rhanka/engram` commit
 * `708ed51e88769f6423492cc3e36f5949e4e98ca1`
 * (`tests/fixtures/pinned-sources/archimate-m1/{manifest,valid,refused}.json`).
 *
 * The Docs host imports the packed UTF-8 fixture bytes through the
 * `./fixtures/archimate-m1/*` subpaths and hands them here. Raw hashes are
 * checked before parsing, then the G0/native pins are compared with the
 * existing `familyPinForProfile` and `bindingRowFor` helpers, and the two
 * documents run through `validateDocument` (grouping + association pass on
 * the accepted document, the refused endpoint fails on the refused one).
 * No DOM, no Node builtin, no dependency.
 */

import { bindingRowFor, SCOPED_CONSTRAINTS_ADAPTER } from "./bindings.js";
import type { SemanticDocument } from "./document.js";
import { archimate2Profile } from "./profiles/archimate2.js";
import { allProfilesRegistry, shippedExecutorBindings } from "./profiles/index.js";
import { familyPinForProfile, type PresentationPin } from "./presentation.js";
import { sha256Hex } from "./sha256.js";
import { validateDocument } from "./validate.js";

export const ARCHIMATE_M1_PROFILE_ID = "archimate@2" as const;

export const ARCHIMATE_M1_GROUPING_RELATION = "groupingContainment" as const;

export const ARCHIMATE_M1_ASSOCIATION_RELATION = "association" as const;

export interface ArchimateM1Manifest {
  readonly fixture: "archimate-m1";
  readonly profile: { readonly id: "archimate@2"; readonly version: 2 };
  readonly files: { readonly "valid.json": string; readonly "refused.json": string };
}

export interface ArchimateM1FixtureBytes {
  readonly manifestBytes: string;
  readonly validBytes: string;
  readonly refusedBytes: string;
}

export interface ArchimateM1Loaded {
  readonly manifest: ArchimateM1Manifest;
  readonly validDocument: SemanticDocument;
  readonly refusedDocument: SemanticDocument;
  readonly familyPin: PresentationPin;
  readonly profileDigest: string;
}

/** Parse the manifest without trusting it: shape-checked, hashes compared by the caller. */
export function parseArchimateM1Manifest(manifestBytes: string): ArchimateM1Manifest {
  const parsed: unknown = JSON.parse(manifestBytes);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("archimate-m1: manifest is not an object");
  }
  const record = parsed as Record<string, unknown>;
  if (record["fixture"] !== "archimate-m1") {
    throw new Error("archimate-m1: manifest fixture mismatch");
  }
  const profile = record["profile"] as Record<string, unknown> | undefined;
  if (profile?.["id"] !== ARCHIMATE_M1_PROFILE_ID || profile?.["version"] !== 2) {
    throw new Error("archimate-m1: manifest profile pin mismatch");
  }
  const files = record["files"] as Record<string, unknown> | undefined;
  if (typeof files?.["valid.json"] !== "string" || typeof files?.["refused.json"] !== "string") {
    throw new Error("archimate-m1: manifest file hashes missing");
  }
  return parsed as ArchimateM1Manifest;
}

/**
 * Load the fixture pair: raw hashes first, then G0/native pin comparison,
 * then grouping + association validation. A bad digest fails before any
 * parse; a refused endpoint fails at its own gate.
 */
export function loadArchimateM1Fixture(bytes: ArchimateM1FixtureBytes): ArchimateM1Loaded {
  const manifest = parseArchimateM1Manifest(bytes.manifestBytes);
  if (sha256Hex(bytes.validBytes) !== manifest.files["valid.json"]) {
    throw new Error("archimate-m1: valid.json digest mismatch");
  }
  if (sha256Hex(bytes.refusedBytes) !== manifest.files["refused.json"]) {
    throw new Error("archimate-m1: refused.json digest mismatch");
  }
  const validDocument = JSON.parse(bytes.validBytes) as { document: SemanticDocument };
  const refusedDocument = JSON.parse(bytes.refusedBytes) as { document: SemanticDocument };
  if (validDocument.document.profileRefs.includes(ARCHIMATE_M1_PROFILE_ID) === false) {
    throw new Error("archimate-m1: valid document profile mismatch");
  }

  const familyPin = familyPinForProfile(archimate2Profile);
  const row = bindingRowFor(archimate2Profile, SCOPED_CONSTRAINTS_ADAPTER);
  if (row.profilePin.contentDigest !== familyPin.contentDigest) {
    throw new Error("archimate-m1: G0/native pin digest mismatch");
  }
  if (familyPin.id !== "archimate" || familyPin.version !== "2.0.0") {
    throw new Error("archimate-m1: G0 family pin identity mismatch");
  }

  // The EG0 corpus ships schema 2.0 while this build writes 1.1; an unknown
  // major is preserved for inspection (write-refused by the validator), so
  // the loader reads past it and judges shape and relations only.
  const accepted = validateDocument(validDocument.document, {
    registry: allProfilesRegistry,
    bindings: shippedExecutorBindings,
  }).filter((diagnostic) => diagnostic.code !== "unknown-schema-major");
  if (accepted.length > 0) {
    throw new Error(`archimate-m1: valid document refused: ${accepted[0]?.code} ${accepted[0]?.path}`);
  }
  const relations = Object.values(validDocument.document.relations);
  if (relations.some((relation) => relation.type === ARCHIMATE_M1_GROUPING_RELATION) === false) {
    throw new Error("archimate-m1: valid document misses its grouping");
  }
  if (relations.some((relation) => relation.type === ARCHIMATE_M1_ASSOCIATION_RELATION) === false) {
    throw new Error("archimate-m1: valid document misses its association");
  }

  const refused = validateDocument(refusedDocument.document, {
    registry: allProfilesRegistry,
    bindings: shippedExecutorBindings,
  }).filter((diagnostic) => diagnostic.code !== "unknown-schema-major");
  if (refused.length === 0) {
    throw new Error("archimate-m1: refused document passed validation");
  }
  return {
    manifest,
    validDocument: validDocument.document,
    refusedDocument: refusedDocument.document,
    familyPin,
    profileDigest: row.profilePin.contentDigest,
  };
}
