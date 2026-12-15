/**
 * Deterministic generator of every committed artifact of the package:
 *
 *   generated/snapshot.v1.json            approved local contract snapshot
 *   generated/ssr-node-entries.v1.json    its Node-conditioned SSR record (r12)
 *   generated/closed-schemas.v1.json      closed props + slots schema per pair
 *   generated/component-section.v2.1.json closed ComponentSection v2.1 schema
 *   generated/readiness.v1.json           readiness of all 222 DS contracts
 *
 * Same inputs, same bytes: no clock, no locale, no filesystem ordering. A test
 * recomputes all five in memory and fails when the tree drifts, which is the
 * same guarantee `component-index` gives its own generated artifacts.
 */

import { canonicalize, copyWithout, digestOfText } from "../canonical.js";
import type { JsonValue } from "../canonical.js";
import type { Contract, ContractSnapshot, ObjectSchema, Scalar, Schema, SsrNodeEntries, SsrNodeEntry } from "../types.js";
import { CONTRACT_SNAPSHOT_FORMAT, SSR_NODE_ENTRIES_FORMAT } from "../types.js";
import { documentSchema, sectionSchema } from "../document-schema.js";
import { deriveSlotsSchema, lookupOf, sortByJcs, sortEnumMembers, sortedStrings } from "../json-schema.js";
import { admitSnapshot, contractDigestOf, snapshotDigestOf } from "../snapshot.js";
import { SSR_NODE_ENTRIES_FILE, admitSsrNodeEntriesFor, ssrNodeEntriesDigestOf } from "../ssr-node-entries.js";
import {
  BROWSER_RESOLVE_CONDITIONS,
  NODE_EXECUTION_CONDITIONS,
  adapterClosure,
  adapterDigestOf as adapterDigestOfComponent,
  declarationOf,
  runtimeClosure,
  runtimeDigestOf as runtimeDigestOfClosure,
  ssrDependencyClosure,
} from "../implementation.js";
import type { ClosureRoots } from "../implementation.js";
import { CONTRACT_SOURCES } from "./contracts.js";
import type { ContractSource } from "./contracts.js";
import { buildReadiness, READINESS_FORMAT } from "./readiness.js";

export const PACKAGE_NAME = "@sentropic/focus-preact";
export const PACKAGE_VERSION = "0.0.0-f1";
export const SNAPSHOT_ID = "sentropic.focus.preact";
export const SNAPSHOT_VERSION = "1.0.0";

export interface GenerateContext {
  /** `packages/focus-preact`. */
  packageDir: string;
  /** Repository root, for the DS component index. */
  repoRoot: string;
}

export interface GeneratedFiles {
  [relativePath: string]: string;
}

function closureRoots(context: GenerateContext): ClosureRoots {
  return { packageDir: context.packageDir, repoRoot: context.repoRoot };
}

/**
 * `adapterDigest` covers the adapter and its implementation dependencies
 * (spec §2.2): the adapter module, the DS component it renders and every
 * module either of them can reach, Preact and Signals included. The closed
 * implementation closure is what the exporter recomputes before embedding a
 * byte, so generation and verification agree by construction.
 */
function adapterDigestOf(context: GenerateContext, source: ContractSource): string {
  return adapterDigestOfComponent(
    source.id,
    declarationOf(source.id, source.dsModule),
    adapterClosure(closureRoots(context), source.id, source.dsModule),
  );
}

function runtimeDigestOf(context: GenerateContext, nodeEntries: readonly SsrNodeEntry[]): string {
  return runtimeDigestOfClosure(runtimeClosure(closureRoots(context)), nodeEntries);
}

/**
 * The files a Node resolution adds to the browser-conditioned SSR closure
 * (review P1-D r10, r12) — the input of both the record and `runtimeDigest`.
 *
 * WHY THE BROWSER CLOSURE IS NOT ENOUGH
 * `runtimeDigest` and `adapterDigest` walk the browser conditions the client
 * bundle uses, so `preact/hooks` is hashed as `hooks.module.js` and
 * `@preact/signals` as `signals.module.js`. The server bundle runs under Node's
 * conditions and loads `hooks.mjs` and `signals.mjs`: files no digest in the
 * snapshot describes, whose digests the renderer computed at load time and
 * compared with nothing. What is recorded here is the DIFFERENCE between the two
 * walks — every file a Node resolution adds, and nothing else — so the record
 * stays a statement about the build rather than a second copy of the source tree.
 *
 * WHY IT IS ONE FUNCTION AND NOT TWO WALKS (r13, r14)
 * The set is not a side record any more: it is part of the runtime the snapshot
 * commits to through `runtimeDigest`. Both callers therefore read it from here,
 * and `computeGeneratedFiles` calls this function ONCE and passes the result to
 * both artifacts (`buildSnapshot`, `buildSsrNodeEntries`), so the set the record
 * seals and the set the digest covers cannot drift — the second walk r13 still
 * performed is gone.
 */
export function ssrNodeEntryFiles(context: GenerateContext): SsrNodeEntry[] {
  const roots = closureRoots(context);
  const browser = ssrDependencyClosure(roots, BROWSER_RESOLVE_CONDITIONS);
  const covered = new Set(browser.modules.map((module) => module.path));
  return ssrDependencyClosure(roots, NODE_EXECUTION_CONDITIONS)
    .modules.filter((module) => !covered.has(module.path))
    .map((module) => ({ path: module.path, digest: module.digest }));
}

/**
 * The approved Node-conditioned SSR entries, as their own record (review P1-D r10,
 * r12), with the digest that seals them.
 *
 * WHY NOT IN THE SNAPSHOT (r12)
 * `ds-contract-snapshot/v1` is an interface with h2a, which reads exactly five
 * keys plus `snapshotDigest`. The set is therefore a separate artifact, bound to
 * the snapshot by two independent fields: the `snapshotDigest` it declares, and
 * the snapshot's own `runtimeDigest`, which commits to these entries (r13). The
 * key set of the snapshot is untouched by both.
 */
export function buildSsrNodeEntries(
  context: GenerateContext,
  snapshotDigest: string,
  nodeEntries: readonly SsrNodeEntry[] = ssrNodeEntryFiles(context),
): SsrNodeEntries {
  const body = {
    format: SSR_NODE_ENTRIES_FORMAT,
    snapshotDigest,
    files: nodeEntries,
  } as unknown as SsrNodeEntries;
  return { ...body, recordDigest: ssrNodeEntriesDigestOf(body) };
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
export function buildSnapshot(
  context: GenerateContext,
  nodeEntries: readonly SsrNodeEntry[] = ssrNodeEntryFiles(context),
): ContractSnapshot {
  // r13: the Node-conditioned entries are part of the runtime the snapshot
  // approves, so they are walked before the digest that commits to them. r14:
  // the walk is the caller's when it has one, so a generation walks the set once
  // and both artifacts read the same bytes.
  const runtimeDigest = runtimeDigestOf(context, nodeEntries);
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
        ...(source.assetProps === undefined ? {} : { assetProps: source.assetProps }),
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
  // r14: ONE walk of the Node-entry set, shared by the two artifacts that depend
  // on it — the record and the `runtimeDigest` that commits to it. A second walk
  // could only ever differ from the first by disagreeing with it.
  const nodeEntries = ssrNodeEntryFiles(context);
  const snapshot = buildSnapshot(context, nodeEntries);
  const admission = admitSnapshot(snapshot as unknown as never);
  if (!admission.ok) {
    throw new Error(`generated snapshot does not admit itself: ${admission.refusals.map((item) => `${item.code} ${item.path} ${item.detail}`).join("; ")}`);
  }

  // The second artifact: one record, bound to the digest just computed, sealed by
  // its own. It is admitted and RE-BOUND here so a generator bug is a failure at
  // generation time and not a refusal in every consumer.
  const nodeRecord = buildSsrNodeEntries(context, snapshot.snapshotDigest, nodeEntries);
  const nodeAdmission = admitSsrNodeEntriesFor(nodeRecord as unknown as JsonValue, snapshot.snapshotDigest);
  if (!nodeAdmission.ok) {
    throw new Error(`generated Node-entry record does not admit itself: ${nodeAdmission.refusals.map((item) => `${item.code} ${item.path} ${item.detail}`).join("; ")}`);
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
    [`generated/${SSR_NODE_ENTRIES_FILE}`]: json(nodeRecord),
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
