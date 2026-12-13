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
import { canonicalize, copyWithout, digestOf, digestOfBytes, digestOfText, utf8Encode } from "../canonical.js";
import type { Check, Contract, ContractSnapshot, ObjectSchema, Scalar } from "../types.js";
import { CONTRACT_SNAPSHOT_FORMAT } from "../types.js";
import { documentSchema, sectionSchema } from "../document-schema.js";
import { deriveSlotsSchema, sortEnumMembers } from "../json-schema.js";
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

function readText(path: string): string {
  return readFileSync(path, "utf8");
}

/** Declaration digest and version of one DS contract cell (Preact source of truth). */
function dsProvenance(context: GenerateContext, source: ContractSource): {
  package: string;
  version: string;
  declarationDigest: string;
  declarationPath: string;
} {
  const path = join(context.repoRoot, "packages", "component-index", "generated", "contracts", `${source.indexId}.json`);
  const cell = JSON.parse(readText(path)) as {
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
  const moduleBytes = utf8Encode(readText(join(context.packageDir, source.adapter)));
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
      digest: digestOfBytes(utf8Encode(readText(join(context.packageDir, module)))),
    })),
  });
}

/**
 * §2.4 order for every `enum` a contract carries.
 *
 * WHY HERE AND NOT IN THE AUTHORED SOURCE
 * The sources read in the order a human writes them (`neutral` first, `error`
 * last), and that order is not the protocol's: admission refuses an enum that
 * is not sorted by its JCS form, with CONTRACT_ORDER. Sorting once, on the way
 * out, means the rule holds for the enums written today and for any enum a
 * future contract adds — including one nested in a signal or an event payload,
 * which a fix aimed only at `propsSchema` would miss.
 *
 * Exported because the rule is a property of the generator, not of the five
 * contracts it emits today: the test drives this function with an enum in a
 * signal and one inside a union branch.
 */
export function sortEnumsDeep<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => sortEnumsDeep(item)) as unknown as T;
  if (value !== null && typeof value === "object") {
    const walked: { [key: string]: unknown } = {};
    for (const [key, item] of Object.entries(value)) {
      walked[key] = key === "enum" && Array.isArray(item) ? sortEnumMembers(item as Scalar[]) : sortEnumsDeep(item);
    }
    return walked as T;
  }
  return value;
}

/** Build the snapshot value (digests included) without touching the disk. */
export function buildSnapshot(context: GenerateContext): ContractSnapshot {
  const runtimeDigest = runtimeDigestOf(context);
  const contracts = [...CONTRACT_SOURCES]
    .sort((left, right) => (left.id < right.id ? -1 : 1))
    .map((source) => {
      const body = sortEnumsDeep({
        id: source.id,
        adapterDigest: adapterDigestOf(context, source),
        status: source.status,
        reason: source.reason,
        propsSchema: source.propsSchema,
        ...(source.slots === undefined ? {} : { slots: [...source.slots].sort(byName) }),
        ...(source.signals === undefined ? {} : { signals: [...source.signals].sort(byName) }),
        ...(source.events === undefined ? {} : { events: [...source.events].sort(byName) }),
        ...(source.checks === undefined ? {} : { checks: [...source.checks].sort(byCheck) }),
      }) as unknown as Contract;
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

function byCheck(left: Check, right: Check): number {
  const leftKey = canonicalize(left as unknown as never);
  const rightKey = canonicalize(right as unknown as never);
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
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
      slotsSchema: deriveSlotsSchema(contract),
      sectionSchema: sectionSchema(contract),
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
