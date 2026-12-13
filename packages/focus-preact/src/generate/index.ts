/**
 * Deterministic generator of every committed artifact of the package:
 *
 *   generated/snapshot.v1.json            approved local contract snapshot
 *   generated/closed-schemas.v1.json      closed props + slots schema per pair
 *   generated/component-section.v2.1.json closed ComponentSection v2.1 schema
 *   generated/readiness.v1.json           readiness of all 222 DS contracts
 *
 * Same inputs, same bytes: no clock, no locale, no filesystem ordering. A test
 * recomputes all four in memory and fails when the tree drifts, which is the
 * same guarantee `component-index` gives its own generated artifacts.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalize, copyWithout, digestOf, digestOfBytes, digestOfText, parseStrictJson } from "../canonical.js";
import type { Contract, ContractSnapshot, ObjectSchema, Scalar, Schema } from "../types.js";
import { CONTRACT_SNAPSHOT_FORMAT } from "../types.js";
import { documentSchema, sectionSchema } from "../document-schema.js";
import { deriveSlotsSchema, lookupOf, sortByJcs, sortEnumMembers, sortedStrings } from "../json-schema.js";
import { admitSnapshot, contractDigestOf, snapshotDigestOf } from "../snapshot.js";
import { CONTRACT_SOURCES } from "./contracts.js";
import type { ContractSource } from "./contracts.js";
import { buildReadiness, READINESS_FORMAT } from "./readiness.js";

export const PACKAGE_NAME = "@sentropic/focus-preact";
export const PACKAGE_VERSION = "0.0.0-f1";
export const SNAPSHOT_ID = "sentropic.focus.preact";
export const SNAPSHOT_VERSION = "1.0.0";

/** Runtime modules covered by `runtimeDigest` (shared client runtime only). */
export const RUNTIME_MODULES = [
  "src/runtime/islands.ts",
  "src/runtime/dispatch.ts",
  "src/comments.ts",
] as const;

export interface GenerateContext {
  /** `packages/focus-preact`. */
  packageDir: string;
  /** Repository root, for the DS component index. */
  repoRoot: string;
}

export interface GeneratedFiles {
  [relativePath: string]: string;
}

/**
 * Raw bytes, never a lossy platform decode. A trusted build input is still
 * decoded by the fatal decoder of `canonical.ts`, so a source file that is not
 * UTF-8 is a refusal instead of a silently rewritten digest.
 */
function readBytes(path: string): Uint8Array {
  return readFileSync(path);
}

/** Declaration digest and version of one DS contract cell (Preact source of truth). */
function dsProvenance(context: GenerateContext, source: ContractSource): {
  package: string;
  version: string;
  declarationDigest: string;
  declarationPath: string;
} {
  const path = join(context.repoRoot, "packages", "component-index", "generated", "contracts", `${source.indexId}.json`);
  const cell = parseStrictJson(readBytes(path)) as unknown as {
    frameworks: { react: { source: { package: string; version: string; declarationDigest: string; declarationPath: string } } };
  };
  const provenance = cell.frameworks.react.source;
  return {
    package: provenance.package,
    version: provenance.version,
    declarationDigest: provenance.declarationDigest,
    declarationPath: provenance.declarationPath,
  };
}

function adapterDigestOf(context: GenerateContext, source: ContractSource): string {
  const moduleBytes = readBytes(join(context.packageDir, source.adapter));
  const ds = dsProvenance(context, source);
  return digestOf({
    adapter: {
      module: source.adapter,
      digest: digestOfBytes(moduleBytes),
      dsModule: source.dsModule,
    },
    declaration: {
      package: ds.package,
      version: ds.version,
      digest: ds.declarationDigest,
      path: ds.declarationPath,
    },
  });
}

function runtimeDigestOf(context: GenerateContext): string {
  return digestOf({
    package: PACKAGE_NAME,
    version: PACKAGE_VERSION,
    modules: RUNTIME_MODULES.map((module) => ({
      path: module,
      digest: digestOfBytes(readBytes(join(context.packageDir, module))),
    })),
  });
}

/**
 * §2.4 order for every set a contract carries.
 *
 * WHY HERE AND NOT IN THE AUTHORED SOURCE
 * The sources read in the order a human writes them (`neutral` first, `error`
 * last), and that order is not the protocol's: admission refuses a set that is
 * not in §2.4 order with CONTRACT_ORDER. Sorting once, on the way out, means
 * the rule holds for the sets written today and for any set a future contract
 * adds.
 *
 * WHY CONTEXT-AWARE WALKING AND NOT A KEY-NAME SCAN
 * A `propsSchema` may legitimately declare a property called `children` or
 * `enum`; a walk keyed on the name alone would reorder a value that is not a
 * contractual set. Each rule below is therefore applied where the grammar puts
 * the set: `contracts` by id, `slots`/`signals`/`events` by name, every
 * `children` and `mediaTypes` by string value, `assetProps` by path, and
 * `checks`, `actions`, `enum`, `oneOf`, `required` by their §2.4 key.
 */
export function sortSchemaSets<T extends Schema>(schema: T): T {
  const record = schema as unknown as { [key: string]: unknown };
  if (Array.isArray(record.oneOf)) {
    return {
      oneOf: sortByJcs(record.oneOf.map((branch) => sortSchemaSets(branch as Schema))),
    } as unknown as T;
  }
  if (Array.isArray(record.enum)) return { enum: sortEnumMembers(record.enum as Scalar[]) } as unknown as T;
  if (record.type === "object" && record.properties !== undefined) {
    const properties: { [key: string]: Schema } = {};
    for (const key of Object.keys(record.properties as { [key: string]: Schema })) {
      properties[key] = sortSchemaSets((record.properties as { [key: string]: Schema })[key] as Schema);
    }
    return { ...record, properties, ...(Array.isArray(record.required) ? { required: sortedStrings(record.required as string[]) } : {}) } as unknown as T;
  }
  if (record.type === "array" && record.items !== undefined) {
    return { ...record, items: sortSchemaSets(record.items as Schema) } as unknown as T;
  }
  return { ...record } as unknown as T;
}

/** Every contractual set of one contract body, in §2.4 order (spec §2.4). */
export function canonicalContractBody(body: Contract): Contract {
  return {
    ...body,
    propsSchema: sortSchemaSets(body.propsSchema),
    ...(body.slots === undefined
      ? {}
      : { slots: body.slots.map((slot) => ({ ...slot, children: sortedStrings(slot.children) })).sort(byName) }),
    ...(body.signals === undefined
      ? {}
      : { signals: body.signals.map((signal) => ({ ...signal, schema: sortSchemaSets(signal.schema) })).sort(byName) }),
    ...(body.events === undefined
      ? {}
      : {
          events: body.events
            .map((event) => ({ ...event, payloadSchema: sortSchemaSets(event.payloadSchema), actions: sortByJcs(event.actions) }))
            .sort(byName),
        }),
    ...(body.checks === undefined ? {} : { checks: sortByJcs(body.checks) }),
    ...(body.assetProps === undefined
      ? {}
      : { assetProps: body.assetProps.map((asset) => ({ ...asset, mediaTypes: sortedStrings(asset.mediaTypes) })).sort(byPath) }),
  };
}

/** Build the snapshot value (digests included) without touching the disk. */
export function buildSnapshot(context: GenerateContext): ContractSnapshot {
  const runtimeDigest = runtimeDigestOf(context);
  const contracts = [...CONTRACT_SOURCES]
    .sort((left, right) => (left.id < right.id ? -1 : 1))
    .map((source) => {
      const body = canonicalContractBody({
        id: source.id,
        adapterDigest: adapterDigestOf(context, source),
        status: source.status,
        reason: source.reason,
        propsSchema: source.propsSchema,
        ...(source.slots === undefined ? {} : { slots: source.slots }),
        ...(source.signals === undefined ? {} : { signals: source.signals }),
        ...(source.events === undefined ? {} : { events: source.events }),
        ...(source.checks === undefined ? {} : { checks: source.checks }),
      } as Contract);
      return { ...body, contractDigest: contractDigestOf(body) } as Contract;
    });

  const snapshot = {
    format: CONTRACT_SNAPSHOT_FORMAT,
    id: SNAPSHOT_ID,
    version: SNAPSHOT_VERSION,
    runtimeDigest,
    contracts,
  } as unknown as ContractSnapshot;
  return { ...snapshot, snapshotDigest: snapshotDigestOf(snapshot) } as ContractSnapshot;
}

function byName(left: { name: string }, right: { name: string }): number {
  return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
}

function byPath(left: { path: string }, right: { path: string }): number {
  return left.path < right.path ? -1 : left.path > right.path ? 1 : 0;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** The four committed artifacts, as text, keyed by package-relative path. */
export function computeGeneratedFiles(context: GenerateContext): GeneratedFiles {
  const snapshot = buildSnapshot(context);
  const admission = admitSnapshot(snapshot as unknown as never);
  if (!admission.ok) {
    throw new Error(`generated snapshot does not admit itself: ${admission.refusals.map((item) => `${item.code} ${item.path} ${item.detail}`).join("; ")}`);
  }

  const registry = lookupOf(snapshot.contracts);
  const closedSchemas = {
    format: "focus-closed-schemas/v1",
    experimental: true,
    note:
      "Experimental local copy of the Focus v2.1 closed props and slots schemas. The protocol team owns the real schema " +
      "(DS–Focus component contracts v1.0). Closed: additionalProperties is false at every object level.",
    contractSnapshot: { id: snapshot.id, version: snapshot.version, digest: snapshot.snapshotDigest },
    components: snapshot.contracts.map((contract) => ({
      id: contract.id,
      contractDigest: contract.contractDigest,
      propsSchema: contract.propsSchema,
      slotsSchema: deriveSlotsSchema(contract, registry),
      sectionSchema: sectionSchema(contract, registry),
    })),
  };

  const documentSchemaArtifact = {
    format: "focus-component-section-schema/v1",
    experimental: true,
    note:
      "Closed ComponentSection v2.1 schema for the approved snapshot: one discriminated branch per " +
      "(component, contractDigest) pair, contractDigest pinned as a const. Recursively closed: every object " +
      "refuses undeclared members. Nested slot payloads are validated by the gate against the child branch.",
    contractSnapshot: { id: snapshot.id, version: snapshot.version, digest: snapshot.snapshotDigest },
    schema: documentSchema(snapshot),
  };

  const readiness = buildReadiness(context, snapshot);

  return {
    "generated/snapshot.v1.json": json(snapshot),
    "generated/closed-schemas.v1.json": json(closedSchemas),
    "generated/component-section.v2.1.json": json(documentSchemaArtifact),
    "generated/readiness.v1.json": json(readiness),
  };
}

/** One-line witness used by the report and by the freshness test. */
export function generationSummary(context: GenerateContext): string {
  const snapshot = buildSnapshot(context);
  return [
    `${snapshot.id}@${snapshot.version}`,
    `snapshotDigest=${snapshot.snapshotDigest}`,
    ...snapshot.contracts.map((contract) => `${contract.id}=${contract.contractDigest}`),
  ].join(" ");
}

export { READINESS_FORMAT };
export type { ObjectSchema };
export { copyWithout, digestOfText };
