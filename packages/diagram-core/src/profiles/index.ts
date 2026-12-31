/**
 * The profiles this lot declares, and the registry that holds them.
 *
 * `defaultProfileRegistry` is a convenience for tests, fixtures and consumers
 * that want the four declared profiles. It is NOT ambient truth: every
 * validation entry point takes a registry, so a host can register its own
 * profiles and leave the skeletons out entirely.
 */

import { embeddedExecutorBindings, type ExecutorProfileBindings } from "../bindings.js";
import { createProfileRegistry, type Profile, type ProfileRegistry } from "../profile.js";
import { erdProfile } from "./erd.js";
import { lineageProfile } from "./lineage.js";
import { genericProfile } from "./generic.js";
import { generic2Profile } from "./generic2.js";
import { bpmn2Profile, bpmn3Profile } from "./generated/bpmn.js";
import { processProfile } from "./process.js";
import { stateProfile } from "./state.js";
import { dataflowProfile } from "./dataflow.js";
import { sequenceProfile } from "./sequence.js";
import { archimateSkeletonProfile, bpmnSkeletonProfile, umlSkeletonProfile } from "./skeletons.js";
import { archimate2Profile } from "./archimate2.js";
import { uml2Profile } from "./uml2.js";

declare const __ST_FOCUS_DOSSIER__: boolean;

// The standalone dossier reads BPMN without converting it to an editable project.
const editableBpmnProfiles = typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__
  ? [bpmn3Profile] : [];

export * from "./dataflow.js";
export * from "./erd.js";
export * from "./lineage.js";
export * from "./generic.js";
export * from "./generic2.js";
export * from "./generated/bpmn.js";

export function createBpmnModdleRegistry(): ProfileRegistry {
  return createProfileRegistry([bpmn2Profile]);
}
export * from "./process.js";
export * from "./sequence.js";
export * from "./state.js";
export * from "./skeletons.js";
export * from "./archimate2.js";
export * from "./archimate2-notation.js";
export * from "./uml2.js";

/** `generic@1` alone: the only complete profile of this lot. */
export const completeProfiles = [genericProfile] as const;

/** The three declared skeletons. No conformance to BPMN, ArchiMate or UML is claimed. */
export const skeletonProfiles = [bpmnSkeletonProfile, archimateSkeletonProfile, umlSkeletonProfile] as const;

export const defaultProfileRegistry: ProfileRegistry = /* @__PURE__ */ createProfileRegistry([
  ...completeProfiles,
  ...skeletonProfiles,
]);

// The live fold client needs only identity to request worker defaults.
// Keep that check independent of the declarations, so a slim scene host
// doesn't import every profile just to compare two object references.
const workerDefaults = new WeakSet<object>();
function workerDefault<T extends object>(value:T):T {
  workerDefaults.add(value);
  return value;
}
export function isWorkerDefault(value:ProfileRegistry | ExecutorProfileBindings):boolean {
  return workerDefaults.has(value);
}

/**
 * `generic@2` next to the @1 profiles (M3 §5.5). Kept separate from
 * `defaultProfileRegistry` so the four retained @1 rows keep their exact
 * native behaviour and diagnostics; a consumer opts into @2 explicitly.
 */
export const m3ProfileRegistry: ProfileRegistry = /* @__PURE__ */ workerDefault(/* @__PURE__ */ createProfileRegistry([
  ...completeProfiles,
  ...skeletonProfiles,
  generic2Profile,
  bpmn2Profile,
  ...editableBpmnProfiles,
  archimate2Profile,
  uml2Profile,
  erdProfile,
  lineageProfile,
  processProfile,
  dataflowProfile,
  sequenceProfile,
  stateProfile,
]));

/** All @1/@2 ids for coexistence and reload witnesses (§3.13.2). */
export const allProfilesRegistry: ProfileRegistry = /* @__PURE__ */ createProfileRegistry([
  ...completeProfiles,
  ...skeletonProfiles,
  generic2Profile,
  bpmn2Profile,
  ...editableBpmnProfiles,
  archimate2Profile,
  uml2Profile,
  erdProfile,
  lineageProfile,
  processProfile,
  dataflowProfile,
  sequenceProfile,
  stateProfile,
]);

/**
 * The shipped `executor-profile-bindings@1` table (M3 §5.3.1): one verifying
 * row per shipped profile, with its imposed adapter. Consumers pass it
 * explicitly; absence of a table never silently selects an adapter for a
 * profile outside the four retained identities.
 *
 * Computed lazily on first `rows` use so importing the root never builds
 * the 1 047 531-byte preimage; the digest gate is unchanged.
 */
function lazyBindings(profiles: readonly Profile[]): ExecutorProfileBindings {
  let cached: ExecutorProfileBindings | undefined;
  return {
    schemaVersion: "1",
    get rows() {
      if (cached === undefined) cached = embeddedExecutorBindings([...profiles]);
      return cached.rows;
    },
  };
}

export const shippedExecutorBindings: ExecutorProfileBindings = /* @__PURE__ */ workerDefault(/* @__PURE__ */ lazyBindings([
  ...completeProfiles,
  ...skeletonProfiles,
  generic2Profile,
  bpmn2Profile,
  ...editableBpmnProfiles,
  archimate2Profile,
  uml2Profile,
  erdProfile,
  lineageProfile,
  processProfile,
  dataflowProfile,
  sequenceProfile,
  stateProfile,
]));

/**
 * The packaged verified default rows for exactly the four retained @1
 * identities (M3 §5.3.1), each with `legacy-constraints@1`. Every other
 * profile, any version, requires its own verified row.
 *
 * Lazy like the shipped table: no preimage work at import time.
 */
export const retainedExecutorBindings: ExecutorProfileBindings = /* @__PURE__ */ lazyBindings([
  ...completeProfiles,
  ...skeletonProfiles,
]);
