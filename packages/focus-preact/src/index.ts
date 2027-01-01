/**
 * Public surface of `@sentropic/focus-preact` (experimental, lot F1).
 *
 * WHAT THIS PACKAGE IS
 * The DS half of Focus: approved contract snapshot, closed JSON schemas, a
 * deterministic gate over a declarative component document, Preact SSR with the
 * real DS components, Signals islands, and a single-file artifact builder.
 *
 * WHAT IT DELIBERATELY DOES NOT EXPORT
 * The client runtime (`src/runtime/islands.ts`) and the adapters are bundled
 * into the artifact by esbuild; importing them here would drag Preact and
 * Signals into every build-time consumer, including the gate. They stay
 * internal, and the artifact is the only supported way to ship them.
 */

export { REFUSAL_CODES, RefusalError, compareRefusals, formatRefusal } from "./codes.js";
export type { Refusal, RefusalCode } from "./codes.js";

export {
  DECODER_LIMITS,
  base64,
  canonicalize,
  countNodes,
  depthOf,
  digestOf,
  digestOfBytes,
  digestOfText,
  escapePointer,
  isDigest,
  parseStrictJson,
  scalarsOf,
  sha256,
  utf8ByteLength,
  utf8Decode,
  utf8Encode,
} from "./canonical.js";
export type { Digest, JsonValue, StrictParseCounts, StrictParseOptions } from "./canonical.js";

export {
  CONTRACT_SNAPSHOT_FORMAT,
  COMPONENT_KIND,
  DIGEST_PATTERN,
  HOST_LIMITS,
  NAME_PATTERN,
  PROTOCOL_LIMITS,
  RESOURCE_ID_PREFIX,
  SNAPSHOT_ID_PATTERN,
  SSR_NODE_ENTRIES_FORMAT,
  componentIdOfRef,
  resourceIdOf,
} from "./types.js";
export type {
  Action,
  Check,
  ComponentSection,
  Contract,
  ContractDossier,
  ContractSnapshot,
  ContractStatus,
  DossierSection,
  EventDeclaration,
  ObjectSchema,
  Schema,
  SignalDeclaration,
  SlotDeclaration,
  SlotChild,
  SnapshotRef,
  SsrNodeEntries,
  SsrNodeEntry,
} from "./types.js";

export {
  DEFAULT_SCHEMA_BUDGET,
  admitSnapshot,
  admitSnapshotHandle,
  contractDigestOf,
  countSchema,
  createSnapshotHandle,
  isSnapshotHandle,
  snapshotDigestOf,
  snapshotWitness,
} from "./snapshot.js";
export type { HandleAdmission, SchemaBudgetLimits, SchemaCounts, SnapshotAdmission, SnapshotHandle } from "./snapshot.js";

export {
  SSR_NODE_ENTRIES_FILE,
  admitSsrNodeEntries,
  admitSsrNodeEntriesFor,
  readSsrNodeEntries,
  ssrNodeEntriesDigestOf,
} from "./ssr-node-entries.js";
export type { SsrNodeEntriesAdmission } from "./ssr-node-entries.js";

export { buildAnchorIndex, countPlannedInstances, diffIdentities, effectiveLimits, isTextInstance, resolvePointer, serializeManifest, validateDossier, verifyManifest } from "./validate/index.js";
export type {
  AnchorEntry,
  ComponentManifest,
  IdentityDelta,
  RenderedInstance,
  ValidationResult,
  ValidateOptions,
} from "./validate/index.js";

export {
  ASSET_INVENTORY_FORMAT,
  EMPTY_INVENTORY,
  MEDIA_TYPES,
  assetDataUrl,
  assetDigestOf,
  createInventory,
  inventoryWitness,
  readAssetInventory,
  resolveAssets,
  verifyAssetBytes,
} from "./assets.js";
export type { AssetInventory, AssetRecord, AssetResolution, MediaType } from "./assets.js";

export {
  IMPLEMENTATION_FORMAT,
  JSX_RUNTIME_SPECIFIER,
  RUNTIME_CLOSURE_KEY,
  RUNTIME_ENTRY,
  absoluteOfRecorded,
  adapterClosure,
  adapterDigestOf,
  adapterEntryPoints,
  closureBytes,
  closureWitness,
  collectClosure,
  createConsumedBytesPlugin,
  declarationOf,
  dsModuleOf,
  normaliseBundlerInput,
  resolveBundlerInput,
  runtimeClosure,
  runtimeDigestOf,
  verifiedClosureDigest,
  verifyBundlerCoverage,
  verifyImplementationClosure,
} from "./implementation.js";
export type {
  BundlerInput,
  Closure,
  ClosureDeclaration,
  ClosureEntryPoint,
  ClosureModule,
  ClosurePackage,
  ClosureRoots,
  ClosureVerification,
  ConsumedBytesPlugin,
  ConsumedInput,
} from "./implementation.js";

export { evaluateChecks } from "./checks.js";

export { SLOT_INSTANCE_DEPTH, acceptsOnlyObjects, admitSchema, deriveSlotsSchema, sortByJcs, sortEnumMembers, sortedStrings, validateValue } from "./json-schema.js";
export type { ValueIssue } from "./json-schema.js";

export { documentSchema, propsEnvelopeSchema, sectionSchema } from "./document-schema.js";

export {
  SNAPSHOT_ID,
  SNAPSHOT_VERSION,
  buildSnapshot,
  buildSsrNodeEntries,
  canonicalContractBody,
  computeGeneratedFiles,
  generationSummary,
  sortSchemaSets,
} from "./generate/index.js";
export type { GenerateContext, GeneratedFiles } from "./generate/index.js";
export { READINESS_FORMAT, buildReadiness } from "./generate/readiness.js";
export type { ReadinessReport, ReadinessRow, ReadinessVerdict } from "./generate/readiness.js";

export { COMMENT_ANCHOR_MAX, COMMENT_CEILING, COMMENTS_FORMAT, CommentStore, emitYaml, yamlScalar } from "./comments.js";
export type { CommentDraft, CommentStoreOptions, DraftInput, DraftResult } from "./comments.js";

export { dispatchEvent, initialState } from "./runtime/dispatch.js";
export type { DispatchHooks, DispatchInput, DispatchOutcome, RuntimeState } from "./runtime/dispatch.js";

export { buildStandalone, clientEntry, cspHash, formatSizes, readSnapshot, sanitize } from "./artifact/standalone.js";
export type { BuildOptions, BuildResult, SizeLine, SizeReport } from "./artifact/standalone.js";

export { findPackageRoot, packageRootOf, resolvePaths } from "./root.js";
export type { FocusPaths } from "./root.js";
