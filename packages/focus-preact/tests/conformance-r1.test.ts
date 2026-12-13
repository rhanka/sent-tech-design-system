/**
 * Conformance against ChatGPT's r1 review of DS-FOCUS-CONTRACTS-v1.0.
 *
 * One `describe` per finding, each headed by the spec clause that decides it.
 * Every refusal asserted here is produced by admission, never by a repair: the
 * gate states what it refuses, and the generator emits only what admission
 * accepts (spec §2.4).
 */

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSnapshot } from "../src/artifact/standalone.js";
import {
  DECODER_LIMITS,
  canonicalize,
  parseStrictJson,
  scalarsOf,
  utf8ByteLength,
} from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { canonicalContractBody } from "../src/generate/index.js";
import { acceptsOnlyObjects, admitSchema, validateValue } from "../src/json-schema.js";
import { admitSnapshot, contractDigestOf, createSnapshotHandle, snapshotDigestOf } from "../src/snapshot.js";
import {
  HOST_LIMITS,
  PROTOCOL_LIMITS,
  SEMVER_PATTERN,
  componentIdOfRef,
  resourceIdOf,
} from "../src/types.js";
import type { Contract, ContractSnapshot, Schema } from "../src/types.js";
import {
  effectiveLimits,
  resolvePointer,
  serializeManifest,
  validateDossier,
  verifyManifest,
} from "../src/validate/index.js";
import type { ComponentManifest } from "../src/validate/index.js";
import { clone, contract, fixture, generated, inventory, paths, snapshot } from "./helpers.js";

type Mutable = { [key: string]: unknown };

function record(value: unknown): Mutable {
  return value as Mutable;
}

function list(value: unknown): unknown[] {
  return value as unknown[];
}

/** The admitted snapshot, deep-copied for a targeted mutation. */
function draft(): Mutable {
  return clone(snapshot().value) as unknown as Mutable;
}

function contractIndex(id: string): number {
  const index = snapshot().value.contracts.findIndex((entry) => entry.id === id);
  if (index < 0) throw new Error(`no contract ${id}`);
  return index;
}

function contractPath(id: string): string {
  return `/contracts/${contractIndex(id)}`;
}

function entryOf(value: Mutable, id: string): Mutable {
  return record(list(value.contracts)[contractIndex(id)]);
}

function firstEvent(value: Mutable, id = "DataTable"): Mutable {
  return record(list(entryOf(value, id).events)[0]);
}

function firstPermission(value: Mutable, id = "DataTable"): Mutable {
  return record(list(firstEvent(value, id).actions)[0]);
}

/**
 * Recompute every digest after a mutation, so a test that breaks ONE rule gets
 * exactly that refusal instead of a digest mismatch on top of it.
 */
function reseal(value: Mutable): JsonValue {
  for (const entry of list(value.contracts)) {
    const contract_ = record(entry);
    contract_.contractDigest = contractDigestOf(contract_ as unknown as Contract);
  }
  value.snapshotDigest = snapshotDigestOf(value as unknown as ContractSnapshot);
  return value as unknown as JsonValue;
}

function codes(value: JsonValue): string[] {
  return admitSnapshot(value).refusals.map((item) => item.code);
}

function refusalsDetail(value: JsonValue): string[] {
  return admitSnapshot(value).refusals.map((item) => item.detail);
}

function refusalPaths(value: JsonValue): string[] {
  return admitSnapshot(value).refusals.map((item) => item.path);
}

/** Every `enum`, `required` and `oneOf` array of a JSON value, with its path. */
function setsOf(value: unknown, path = "", found: { path: string; kind: string; values: unknown[] }[] = []) {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) setsOf(item, `${path}/${index}`, found);
    return found;
  }
  if (value === null || typeof value !== "object") return found;
  for (const [key, item] of Object.entries(value as Mutable)) {
    if ((key === "enum" || key === "required" || key === "oneOf") && Array.isArray(item)) {
      found.push({ path: `${path}/${key}`, kind: key, values: item });
    } else {
      setsOf(item, `${path}/${key}`, found);
    }
  }
  return found;
}

/** A snapshot of exactly one synthetic contract, admitted and re-digested. */
function syntheticSnapshot(contract_: Mutable): { snapshot: ContractSnapshot; value: JsonValue } {
  const base = clone(snapshot().value) as unknown as Mutable;
  const sealed = { ...contract_ };
  sealed.contractDigest = contractDigestOf(sealed as unknown as Contract);
  const value = {
    format: base.format,
    id: base.id,
    version: base.version,
    runtimeDigest: base.runtimeDigest,
    ssrNodeEntries: base.ssrNodeEntries,
    contracts: [sealed],
  } as Mutable;
  value.snapshotDigest = snapshotDigestOf(value as unknown as ContractSnapshot);
  return { snapshot: value as unknown as ContractSnapshot, value: value as unknown as JsonValue };
}

// ---------------------------------------------------------------------------
// P1-1 — canonical ordering of EVERY contractual set (spec §2.4)
// ---------------------------------------------------------------------------

describe("P1-1 canonical set ordering (§2.4)", () => {
  it("emits every contractual set of the committed snapshot already in §2.4 order", () => {
    for (const entry of snapshot().value.contracts) {
      // The generator's own canonicaliser is a no-op on what it emitted: an
      // unsorted signal, event, permission, check, slot, children, required,
      // oneOf or enum array anywhere would survive here and fail the compare.
      expect(canonicalContractBody(entry)).toEqual(entry);
    }
    const enums = setsOf(snapshot().value).filter((set) => set.kind === "enum");
    expect(enums.length).toBeGreaterThan(0);
    for (const set of enums) {
      const values = set.values as (string | number | boolean | null)[];
      const sorted = [...values].sort((left, right) =>
        canonicalize(left as JsonValue) < canonicalize(right as JsonValue) ? -1 : 1,
      );
      expect(set.path).toBeDefined();
      expect(values).toEqual(sorted);
      expect(new Set(values.map((item) => canonicalize(item as JsonValue))).size).toBe(values.length);
    }
  });

  it("refuses an unsorted set and an unsorted snapshot array", () => {
    const reversedContracts = draft();
    list(reversedContracts.contracts).reverse();
    expect(codes(reseal(reversedContracts))).toContain("SNAPSHOT_ARRAY_ORDER");

    const reversedSignals = draft();
    list(entryOf(reversedSignals, "DataTable").signals as unknown[]).reverse();
    expect(codes(reseal(reversedSignals))).toEqual(["CONTRACT_ORDER"]);
    expect(refusalPaths(reseal(reversedSignals))).toEqual([`${contractPath("DataTable")}/signals`]);

    const reversedEvents = draft();
    list(entryOf(reversedEvents, "DataTable").events as unknown[]).reverse();
    expect(codes(reseal(reversedEvents))).toEqual(["CONTRACT_ORDER"]);

    const reversedChildren = draft();
    const slot = record(list(entryOf(reversedChildren, "Card").slots)[0]);
    (slot.children as string[]).reverse();
    expect(codes(reseal(reversedChildren))).toEqual(["CONTRACT_ORDER"]);

    const reversedSlots = draft();
    const slots = list(entryOf(reversedSlots, "Card").slots);
    slots.push({ name: "aside", min: 0, max: 4, children: ["Tag"], text: true });
    expect(codes(reseal(reversedSlots))).toEqual(["CONTRACT_ORDER"]);

    const reversedEnum = draft();
    record(record(record(entryOf(reversedEnum, "Tile").propsSchema).properties).variant).enum = ["static", "selectable"];
    expect(codes(reseal(reversedEnum))).toEqual(["CONTRACT_ORDER"]);
    expect(refusalPaths(reseal(reversedEnum))).toEqual([`${contractPath("Tile")}/propsSchema/properties/variant/enum`]);

    const reversedRequired = draft();
    record(record(record(entryOf(reversedRequired, "DataTable").signals)[1]).schema).required = ["direction", "column"];
    expect(codes(reseal(reversedRequired))).toEqual(["CONTRACT_ORDER"]);

    const reversedOneOf = draft();
    record(record(entryOf(reversedOneOf, "Tag").propsSchema).properties).meta = {
      oneOf: [
        { enum: ["alpha"] },
        { type: "object", additionalProperties: false, properties: { b: { type: "string", maxLength: 8 } }, required: [] },
      ],
    };
    expect(codes(reseal(reversedOneOf))).toEqual(["CONTRACT_ORDER"]);
    expect(refusalPaths(reseal(reversedOneOf))).toEqual([`${contractPath("Tag")}/propsSchema/properties/meta/oneOf`]);
  });

  it("refuses a duplicate in every set it also refuses to sort", () => {
    const duplicateContract = draft();
    list(duplicateContract.contracts).push(clone(list(duplicateContract.contracts)[0]));
    expect(codes(reseal(duplicateContract))).toContain("SNAPSHOT_DUPLICATE");

    const duplicateSignal = draft();
    const signals = list(entryOf(duplicateSignal, "DataTable").signals);
    signals[0] = { ...record(signals[0]), name: record(signals[1]).name };
    expect(codes(reseal(duplicateSignal))).toContain("SNAPSHOT_DUPLICATE");

    const duplicateBinding = draft();
    const bound = list(entryOf(duplicateBinding, "DataTable").signals);
    record(bound[1]).bind = record(bound[0]).bind;
    expect(codes(reseal(duplicateBinding))).toContain("SNAPSHOT_DUPLICATE");

    const duplicateEvent = draft();
    const events = list(entryOf(duplicateEvent, "DataTable").events);
    events[0] = { ...record(events[0]), name: record(events[1]).name };
    expect(codes(reseal(duplicateEvent))).toContain("SNAPSHOT_DUPLICATE");

    const duplicateChild = draft();
    const children = record(list(entryOf(duplicateChild, "Card").slots)[0]).children as string[];
    children.push(children[0] as string);
    expect(codes(reseal(duplicateChild))).toContain("SNAPSHOT_DUPLICATE");

    const duplicateSlot = draft();
    const slots = list(entryOf(duplicateSlot, "Card").slots);
    slots.push({ ...record(slots[0]) });
    expect(codes(reseal(duplicateSlot))).toContain("SNAPSHOT_DUPLICATE");

    const duplicateEnum = draft();
    record(record(record(entryOf(duplicateEnum, "Tag").propsSchema).properties).size).enum = ["md", "md"];
    expect(codes(reseal(duplicateEnum))).toContain("SCHEMA_INVALID");
  });

  it("refuses an unsorted or duplicated permission list", () => {
    const unsorted = draft();
    firstEvent(unsorted).actions = [{ action: "navigateAnchor" }, { action: "filter", state: "query" }];
    const refusals = admitSnapshot(reseal(unsorted));
    expect(refusals.refusals.map((item) => item.code)).toContain("CONTRACT_ORDER");
    expect(refusals.refusals.map((item) => item.path)).toContain(`${contractPath("DataTable")}/events/0/actions`);

    const duplicated = draft();
    firstEvent(duplicated).actions = [{ action: "navigateAnchor" }, { action: "navigateAnchor" }];
    expect(codes(reseal(duplicated))).toContain("SNAPSHOT_DUPLICATE");
  });

  it("orders mediaTypes and assetProps when a contract declares an asset", () => {
    const assets = draft();
    const tag = entryOf(assets, "Tag");
    record(record(tag.propsSchema).properties).icon = { type: "string", maxLength: 256 };
    tag.assetProps = [
      { path: "/props/values/icon", mediaTypes: ["image/png", "image/svg+xml"] },
      { path: "/props/values/label", mediaTypes: ["text/plain"] },
    ];
    expect(admitSnapshot(reseal(assets)).ok).toBe(true);

    const unsortedMedia = draft();
    const unsortedTag = entryOf(unsortedMedia, "Tag");
    record(record(unsortedTag.propsSchema).properties).icon = { type: "string", maxLength: 256 };
    unsortedTag.assetProps = [{ path: "/props/values/icon", mediaTypes: ["image/svg+xml", "image/png"] }];
    expect(codes(reseal(unsortedMedia))).toEqual(["CONTRACT_ORDER"]);

    const unsortedAssets = draft();
    const unsortedAssetsTag = entryOf(unsortedAssets, "Tag");
    record(record(unsortedAssetsTag.propsSchema).properties).icon = { type: "string", maxLength: 256 };
    unsortedAssetsTag.assetProps = [
      { path: "/props/values/label", mediaTypes: ["text/plain"] },
      { path: "/props/values/icon", mediaTypes: ["image/png"] },
    ];
    expect(codes(reseal(unsortedAssets))).toEqual(["CONTRACT_ORDER"]);

    const duplicateMedia = draft();
    const duplicateMediaTag = entryOf(duplicateMedia, "Tag");
    record(record(duplicateMediaTag.propsSchema).properties).icon = { type: "string", maxLength: 256 };
    duplicateMediaTag.assetProps = [{ path: "/props/values/icon", mediaTypes: ["image/png", "image/png"] }];
    expect(codes(reseal(duplicateMedia))).toContain("SNAPSHOT_DUPLICATE");
  });
});

// ---------------------------------------------------------------------------
// P1-3 — `SlotChild ::= Component | String` (spec §5)
// ---------------------------------------------------------------------------

describe("P1-3 slot wire grammar (§5)", () => {
  it("accepts a bare string child and refuses a {kind:'text'} node", () => {
    const dossier = clone(fixture("dossier.demo.json")) as unknown as Mutable;
    const card = record(list(dossier.sections)[0]);
    expect(validateDossier(dossier, { snapshot: snapshot().handle, assets: inventory() }).valid).toBe(true);

    (record(card.slots).body as unknown[])[0] = { kind: "text", text: "Adopter" };
    const refused = validateDossier(dossier, { snapshot: snapshot().handle, assets: inventory() });
    expect(refused.valid).toBe(false);
    // A `{kind:"text"}` object is not a `Component`: the only object form of a
    // slot child is a closed component section, and its kind must be
    // "component".
    expect(refused.refusals.map((item) => item.code)).toContain("SECTION_KIND_INVALID");
    expect(refused.refusals.map((item) => item.path)).toContain("/sections/0/slots/body/0/kind");
  });

  it("generates a slot branch that is a complete instance, not a bare identity", () => {
    const schemas = generated("closed-schemas.v1.json") as unknown as {
      components: { id: string; contractDigest: string; slotsSchema: Schema | null }[];
    };
    const card = schemas.components.find((entry) => entry.id === "Card");
    const body = record(record(record(card?.slotsSchema).properties).body);
    const branches = list(record(body.items).oneOf);
    // One branch per declared child, plus the string branch of §5.
    expect(branches).toHaveLength(6);
    expect(branches.some((branch) => record(branch).type === "string")).toBe(true);

    const componentBranches = branches.map(record).filter((branch) => branch.properties !== undefined);
    expect(componentBranches).toHaveLength(5);
    for (const child of ["Card", "DataTable", "Tabs", "Tag", "Tile"]) {
      // P1-5: both the canonical id and its derived `ui://` resource id are
      // admitted, in §2.4 order (JCS, so the canonical id sorts first).
      const match = componentBranches.find(
        (branch) => JSON.stringify(record(record(branch.properties).component).enum) === JSON.stringify([child, `ui://sentropic/components/${child}`]),
      );
      expect(match).toBeDefined();
      // A complete instance: identity, pinned digest, props envelope, strings.
      expect(record(match?.properties).kind).toEqual({ const: "component" });
      expect(record(record(match?.properties).contractDigest).const).toBe(contract(child).contractDigest);
      const base = ["component", "contractDigest", "id", "kind", "props"];
      const mandatorySlots = (contract(child).slots ?? []).some((slot) => slot.min > 0);
      expect(match?.required).toEqual(mandatorySlots ? [...base, "slots"] : base);
      // The instance carries everything section admission requires of it.
      for (const key of ["kind", "id", "component", "contractDigest", "props", "caption", "alt", "accessibleName"]) {
        expect(record(match?.properties)[key]).toBeDefined();
      }
      const envelope = record(record(match?.properties).props).required as unknown as string[];
      expect(envelope).toContain("values");
      expect(envelope).toEqual([...envelope].sort());
      expect(match?.additionalProperties).toBe(false);
    }

    const tagBranch = componentBranches.find(
      (branch) => (record(record(branch.properties).component).enum as unknown as string[] | undefined)?.[0] === "Tag",
    ) as Mutable;
    const instance = {
      kind: "component",
      id: "tag-child",
      component: "Tag",
      contractDigest: contract("Tag").contractDigest,
      props: { values: { label: "Risque", size: "sm", tone: "neutral" } },
    };
    expect(validateValue(tagBranch as unknown as Schema, instance as unknown as JsonValue)).toEqual([]);
    const unpinned = { ...instance } as Mutable;
    delete unpinned.contractDigest;
    expect(validateValue(tagBranch as unknown as Schema, unpinned as unknown as JsonValue).length).toBeGreaterThan(0);
  });

  it("keeps text out of a slot that does not declare it", () => {
    const schemas = generated("closed-schemas.v1.json") as unknown as {
      components: { id: string; slotsSchema: Schema | null }[];
    };
    const tabs = schemas.components.find((entry) => entry.id === "Tabs");
    const panels = record(record(record(tabs?.slotsSchema).properties).panels);
    const branches = list(record(panels.items).oneOf);
    expect(branches.some((branch) => record(branch).type === "string")).toBe(false);
    expect(branches).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// P1-4 — exhaustive closed-record admission (spec §1 closed records, §§2–4)
// ---------------------------------------------------------------------------

describe("P1-4 closed-record admission (§4)", () => {
  it("refuses an unknown field on the snapshot, a contract and every declaration record", () => {
    const extra = draft();
    extra.unexpected = true;
    expect(codes(reseal(extra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const contractExtra = draft();
    entryOf(contractExtra, "Card").nickname = "Card";
    expect(codes(reseal(contractExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const slotExtra = draft();
    record(list(entryOf(slotExtra, "Card").slots)[0]).order = 1;
    expect(codes(reseal(slotExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const signalExtra = draft();
    record(list(entryOf(signalExtra, "DataTable").signals)[0]).initial = "x";
    expect(codes(reseal(signalExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const eventExtra = draft();
    firstEvent(eventExtra).debounce = 30;
    expect(codes(reseal(eventExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const checkExtra = draft();
    record(list(entryOf(checkExtra, "DataTable").checks)[0]).message = "nope";
    expect(codes(reseal(checkExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const permissionExtra = draft();
    firstPermission(permissionExtra).payload = true;
    expect(codes(reseal(permissionExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);

    const assetExtra = draft();
    const assetTag = entryOf(assetExtra, "Tag");
    record(record(assetTag.propsSchema).properties).icon = { type: "string", maxLength: 256 };
    assetTag.assetProps = [{ path: "/props/values/icon", mediaTypes: ["image/png"], alt: "icone" }];
    expect(codes(reseal(assetExtra))).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);
  });

  it("refuses an optional declaration array that is not an array of records", () => {
    const objectSignal = draft();
    entryOf(objectSignal, "DataTable").signals = { query: { bind: "filter" } };
    expect(codes(reseal(objectSignal))).toEqual(["SCHEMA_INVALID", "SCHEMA_INVALID", "SCHEMA_INVALID", "CHECK_INVALID_PATH"]);
    expect(refusalPaths(reseal(objectSignal))[0]).toBe(`${contractPath("DataTable")}/signals`);

    const stringChecks = draft();
    entryOf(stringChecks, "DataTable").checks = "unique";
    expect(codes(reseal(stringChecks))[0]).toBe("SCHEMA_INVALID");
    expect(refusalPaths(reseal(stringChecks))[0]).toBe(`${contractPath("DataTable")}/checks`);

    const scalarSlot = draft();
    entryOf(scalarSlot, "Card").slots = [["body"]];
    // Admission is total: a malformed record is refused, never thrown.
    expect(codes(reseal(scalarSlot))).toContain("SCHEMA_INVALID");
  });

  it("applies the closed permission grammar and the export formats", () => {
    const unknownAction = draft();
    firstPermission(unknownAction).action = "dispatch";
    expect(codes(reseal(unknownAction))).toEqual(["SCHEMA_INVALID"]);
    expect(refusalPaths(reseal(unknownAction))).toEqual([`${contractPath("DataTable")}/events/0/actions/0/action`]);

    const exportWithState = draft();
    firstPermission(exportWithState).action = "exportComments";
    expect(codes(reseal(exportWithState))).toContain("SNAPSHOT_UNKNOWN_FIELD");

    const navigateWithFormat = draft();
    firstPermission(navigateWithFormat).action = "navigateAnchor";
    firstPermission(navigateWithFormat).format = "xml";
    expect(codes(reseal(navigateWithFormat))).toContain("SNAPSHOT_UNKNOWN_FIELD");

    const badFormat = draft();
    firstEvent(badFormat).actions = [{ action: "exportComments", format: "xml" }];
    expect(codes(reseal(badFormat))).toEqual(["SCHEMA_INVALID"]);
    expect(refusalPaths(reseal(badFormat))).toEqual([`${contractPath("DataTable")}/events/0/actions/0/format`]);

    const goodFormat = draft();
    firstEvent(goodFormat).actions = [{ action: "exportComments", format: "yaml" }];
    expect(admitSnapshot(reseal(goodFormat)).ok).toBe(true);

    const stateUnknown = draft();
    firstEvent(stateUnknown).actions = [{ action: "filter", state: "nope" }];
    expect(codes(reseal(stateUnknown))).toEqual(["SCHEMA_INVALID"]);
    expect(refusalPaths(reseal(stateUnknown))).toEqual([`${contractPath("DataTable")}/events/0/actions/0/state`]);
  });

  it("refuses a propsSchema that does not accept object values only", () => {
    // §4: "propsSchema MUST accept object values only". A union whose branches
    // are in §2.4 order but include a non-object branch is refused for the
    // branch, not for the order.
    const union = draft();
    entryOf(union, "Tag").propsSchema = {
      oneOf: [
        { type: "object", additionalProperties: false, properties: { a: { type: "string", maxLength: 4 } }, required: [] },
        { enum: ["alpha", "beta"] },
      ],
    };
    expect(codes(reseal(union))).toEqual(["SCHEMA_INVALID"]);
    expect(refusalPaths(reseal(union))).toEqual([`${contractPath("Tag")}/propsSchema`]);
    expect(refusalsDetail(reseal(union))).toEqual(["propsSchema must accept object values only"]);

    const array = draft();
    entryOf(array, "Tag").propsSchema = { type: "array", items: { type: "string", maxLength: 8 }, maxItems: 4 };
    expect(codes(reseal(array))).toEqual(["SCHEMA_INVALID"]);

    // The schema meta-model admits a closed union on its own; it is the
    // contract field that demands object values only (§4), so the predicate is
    // what admission calls.
    expect(
      acceptsOnlyObjects({
        oneOf: [
          { type: "object", additionalProperties: false, properties: {}, required: [] },
          { enum: ["a"] },
        ],
      }),
    ).toBe(false);
    expect(acceptsOnlyObjects({ type: "object", additionalProperties: false, properties: {}, required: [] })).toBe(true);
  });

  it("refuses a closed record at the top of the schema meta-model too", () => {
    expect(admitSchema({ type: "object", additionalProperties: true, properties: {} }).map((item) => item.code)).toContain(
      "SCHEMA_NOT_CLOSED",
    );
    expect(admitSchema({ type: "string", maxLength: 4, minLength: 8 }).map((item) => item.code)).toContain("SCHEMA_INVALID");
  });
});

// ---------------------------------------------------------------------------
// P1-6 — exact manifest verification (spec §8)
// ---------------------------------------------------------------------------

describe("P1-6 manifest exactness (§8)", () => {
  function manifestOf(pairs: { id: string; contractDigest: string }[]): ComponentManifest {
    return {
      contractSnapshot: {
        id: snapshot().value.id,
        version: snapshot().value.version,
        digest: snapshot().value.snapshotDigest,
      },
      components: pairs,
    };
  }

  const digest = `sha256:${"a".repeat(64)}`;

  it("compares closed records, positionally, without collapsing duplicates", () => {
    const expected = manifestOf([{ id: "Card", contractDigest: digest }]);

    const duplicate = clone(expected) as unknown as Mutable;
    list(duplicate.components).push({ id: "Card", contractDigest: digest });
    const duplicateRefusals: Parameters<typeof verifyManifest>[2] = [];
    verifyManifest(duplicate, expected, duplicateRefusals);
    // A Map keyed by id would keep the last record and pass; the exact
    // verifier refuses the second pair by position.
    expect(duplicateRefusals.map((item) => item.code)).toEqual(["MANIFEST_RECORD_INVALID"]);
    expect(duplicateRefusals.map((item) => item.path)).toContain("/manifest/components/1");

    const unknown = clone(expected) as unknown as Mutable;
    unknown.extra = true;
    const unknownRefusals: Parameters<typeof verifyManifest>[2] = [];
    verifyManifest(unknown, expected, unknownRefusals);
    expect(unknownRefusals.map((item) => item.code)).toEqual(["MANIFEST_RECORD_INVALID"]);
    expect(unknownRefusals.map((item) => item.path)).toEqual(["/manifest"]);

    const extraField = clone(expected) as unknown as Mutable;
    record(list(extraField.components)[0]).label = "Card";
    const extraRefusals: Parameters<typeof verifyManifest>[2] = [];
    verifyManifest(extraField, expected, extraRefusals);
    expect(extraRefusals.map((item) => item.code)).toContain("MANIFEST_RECORD_INVALID");
    expect(extraRefusals.map((item) => item.path)).toContain("/manifest/components/0");

    const clean = clone(expected) as unknown as Mutable;
    const cleanRefusals: Parameters<typeof verifyManifest>[2] = [];
    verifyManifest(clean, expected, cleanRefusals);
    expect(cleanRefusals).toEqual([]);
  });

  it("measures the limit on the bytes the exporter actually writes", () => {
    // 8,600 pairs: the pretty-printed manifest the exporter embeds is over
    // 1,048,576 bytes while its compact canonical form is under. A verifier
    // measuring canonical JSON would accept a manifest that does not fit.
    const pairs = Array.from({ length: 8_600 }, (_, index) => ({
      id: `C${String(index).padStart(5, "0")}`,
      contractDigest: digest,
    }));
    const expected = manifestOf(pairs);
    const text = serializeManifest(expected);
    expect(utf8ByteLength(text)).toBeGreaterThan(PROTOCOL_LIMITS.manifestBytes);
    expect(utf8ByteLength(canonicalize(expected as unknown as JsonValue))).toBeLessThan(PROTOCOL_LIMITS.manifestBytes);

    const refusals: Parameters<typeof verifyManifest>[2] = [];
    verifyManifest(clone(expected), expected, refusals);
    expect(refusals.map((item) => item.code)).toEqual(["MANIFEST_SIZE_EXCEEDED"]);
    expect(refusals[0]?.detail).toContain(String(PROTOCOL_LIMITS.manifestBytes));
  });
});

// ---------------------------------------------------------------------------
// P2-2 — relational pointers prove own-property traversal (spec §7.2)
// ---------------------------------------------------------------------------

describe("P2-2 relational pointers (§7.2)", () => {
  it("refuses an array index in an admitted pointer", () => {
    const indexed = draft();
    record(list(entryOf(indexed, "DataTable").checks)[2]).path = "/props/values/columns/0";
    const refusals = admitSnapshot(reseal(indexed));
    expect(refusals.refusals.map((item) => item.code)).toEqual(["CHECK_INVALID_PATH"]);
    expect(refusals.refusals.map((item) => item.path)).toEqual([`${contractPath("DataTable")}/checks/2/path`]);
  });

  it("refuses an undeclared property and an incompatible operand", () => {
    const undeclared = draft();
    record(list(entryOf(undeclared, "DataTable").checks)[2]).path = "/props/values/absent";
    expect(codes(reseal(undeclared))).toEqual(["CHECK_INVALID_PATH"]);

    const wrongOperand = draft();
    record(list(entryOf(wrongOperand, "DataTable").checks)[2]).path = "/props/values/caption";
    expect(codes(reseal(wrongOperand))).toEqual(["CHECK_INVALID_PATH"]);

    const outside = draft();
    record(list(entryOf(outside, "DataTable").checks)[2]).path = "/props/caption";
    expect(codes(reseal(outside))).toEqual(["CHECK_INVALID_PATH"]);

    const stateUnknown = draft();
    record(list(entryOf(stateUnknown, "DataTable").checks)[0]).value = "/props/state/nope";
    expect(codes(reseal(stateUnknown))).toEqual(["CHECK_INVALID_PATH"]);
  });

  it("refuses a union step that only one branch declares", () => {
    const unioned = draft();
    const tag = entryOf(unioned, "Tag");
    record(record(tag.propsSchema).properties).meta = {
      oneOf: [
        {
          type: "object",
          additionalProperties: false,
          properties: {
            shape: { const: "a" },
            a: { type: "array", items: { type: "string", maxLength: 4 }, maxItems: 4 },
          },
          required: ["a", "shape"],
        },
        {
          type: "object",
          additionalProperties: false,
          properties: {
            shape: { const: "b" },
            b: { type: "array", items: { type: "string", maxLength: 4 }, maxItems: 4 },
          },
          required: ["b", "shape"],
        },
      ],
    };
    tag.checks = [{ kind: "unique", path: "/props/values/meta/a" }];
    // Every applicable union branch must satisfy the proof, so a step only one
    // branch declares is refused rather than resolved opportunistically.
    expect(codes(reseal(unioned))).toEqual(["CHECK_INVALID_PATH"]);
  });

  it("resolves runtime pointers on own properties only, never on an index", () => {
    expect(resolvePointer({ rows: ["a"] } as unknown as JsonValue, "/rows")).toEqual({ found: true, value: ["a"] });
    expect(resolvePointer({ rows: ["a"] } as unknown as JsonValue, "/rows/0")).toEqual({ found: false, value: null });
    expect(resolvePointer({ rows: ["a"] } as unknown as JsonValue, "/toString")).toEqual({ found: false, value: null });
    expect(resolvePointer({ "a/b": 1 } as unknown as JsonValue, "/a~1b")).toEqual({ found: true, value: 1 });
  });
});

// ---------------------------------------------------------------------------
// P2-3 — raw bytes and a fatal UTF-8 decoder (spec §2.3)
// ---------------------------------------------------------------------------

describe("P2-3 strict UTF-8 everywhere (§2.3)", () => {
  function decode(bytes: number[]): string {
    try {
      parseStrictJson(new Uint8Array(bytes));
      return "accepted";
    } catch (error) {
      return (error as { code?: string }).code ?? "thrown";
    }
  }

  it("refuses every illegal leading byte and every overlong or truncated sequence", () => {
    // A JSON string carrying each byte sequence between its quotes.
    const quoted = (bytes: number[]) => [0x22, ...bytes, 0x22];
    expect(decode(quoted([0xf8, 0x88, 0x80, 0x80]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xc0, 0xaf]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xc1, 0x81]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xe0, 0x80, 0x80]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xed, 0xa0, 0x80]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xf5, 0x80, 0x80, 0x80]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xff]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0xe2, 0x82]))).toBe("JSON_INVALID_UTF8");
    expect(decode(quoted([0x80]))).toBe("JSON_INVALID_UTF8");
    // What must stay legal: a 4-byte scalar beyond the BMP.
    expect(decode(quoted([0xf0, 0x9f, 0x98, 0x80]))).toBe("accepted");
  });

  it("reads the snapshot as raw bytes, so an invalid sequence is refused, not replaced", () => {
    const dir = mkdtempSync(join(tmpdir(), "focus-utf8-"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "snapshot.v1.json"), Buffer.from([0x7b, 0x22, 0xf8, 0x88, 0x80, 0x80, 0x22, 0x7d]));
    let code = "none";
    try {
      readSnapshot({ ...paths(), generatedDir: dir });
    } catch (error) {
      code = (error as { code?: string }).code ?? "thrown";
    }
    // A lossy `"utf8"` read would have produced U+FFFD and then a JSON error;
    // the raw-byte path reports the decoding failure itself.
    expect(code).toBe("JSON_INVALID_UTF8");
  });
});

// ---------------------------------------------------------------------------
// P2-4 — global admission budgets, cumulative and iterative (spec §3)
// ---------------------------------------------------------------------------

describe("P2-4 admission budgets (§3)", () => {
  it("bounds the decoded input before materialising anything", () => {
    expect(
      refused(() => parseStrictJson(`{"a":"${"x".repeat(200)}"}`, { maxBytes: 64 })),
    ).toBe("LIMIT_INPUT_BYTES");
    expect(refused(() => parseStrictJson(`{"a":${"1".repeat(300)}}`))).toBe("LIMIT_NUMBER_TOKEN");
    expect(refused(() => parseStrictJson(`{"a":${"1".repeat(3)}}`, { numericTokenBytes: 2 }))).toBe("LIMIT_NUMBER_TOKEN");
    expect(refused(() => parseStrictJson('{"a":{"b":{"c":1}}}', { maxDepth: 2 }))).toBe("JSON_DEPTH_EXCEEDED");
    expect(refused(() => parseStrictJson('{"a":[1,2,3,4,5]}', { maxNodes: 4 }))).toBe("JSON_NODE_LIMIT");
    expect(refused(() => parseStrictJson(`"${"é".repeat(20)}"`, { maxStringScalars: 19 }))).toBe("LIMIT_STRING");
  });

  it("counts cumulative string, node and union budgets on the whole snapshot", () => {
    const longReason = draft();
    entryOf(longReason, "Tag").reason = "x".repeat(PROTOCOL_LIMITS.stringScalars + 1);
    // Preflight runs before any recursive admission, so the budget refusal is
    // the only one reported.
    expect(codes(longReason as unknown as JsonValue)).toEqual(["LIMIT_STRING"]);

    // Branch accounting is cumulative ACROSS declarations and counts a nested
    // union inside a branch. 1,024 signals of 16 branches is exactly 16,384:
    // the budget passes (the signals are refused for another reason, duplicate
    // bindings), and one nested branch more tips it over.
    const branch = (extra?: object) => ({
      type: "object",
      additionalProperties: false,
      properties: { d: { type: "string", maxLength: 4 }, ...(extra ?? {}) },
      required: [],
    });
    const signalsOf = (count: number, nested: boolean) =>
      Array.from({ length: count }, (_, index) => ({
        name: `s${index}`,
        bind: "filter",
        schema: {
          oneOf: Array.from({ length: 16 }, (_, inner) =>
            nested && index === 0 && inner === 0
              ? branch({ n: { oneOf: [{ enum: ["a"] }, { enum: ["b"] }] } })
              : branch(),
          ),
        },
      }));

    const atLimit = draft();
    entryOf(atLimit, "Tag").signals = signalsOf(1_024, false);
    const atLimitCodes = codes(atLimit as unknown as JsonValue);
    expect(atLimitCodes).not.toContain("SCHEMA_LIMIT_EXCEEDED");
    expect(atLimitCodes).toContain("SNAPSHOT_DUPLICATE");

    const overLimit = draft();
    entryOf(overLimit, "Tag").signals = signalsOf(1_024, true);
    expect(codes(overLimit as unknown as JsonValue)).toContain("SCHEMA_LIMIT_EXCEEDED");
  });

  it("clamps a host profile down to the protocol maxima", () => {
    const raised = effectiveLimits({
      componentDepth: 1_000,
      componentInstances: 1_000_000,
      propsDepth: 1_000,
      slotChildren: 1_000,
      dataItems: 1_000_000,
      stringScalars: 1_000_000,
    });
    expect(raised.componentDepth).toBe(PROTOCOL_LIMITS.componentDepth);
    expect(raised.componentInstances).toBe(PROTOCOL_LIMITS.componentInstances);
    expect(raised.propsDepth).toBe(PROTOCOL_LIMITS.dataDepth);
    expect(raised.slotChildren).toBe(PROTOCOL_LIMITS.childrenPerSlot);
    expect(raised.dataItems).toBe(PROTOCOL_LIMITS.itemsPerDataArray);
    expect(raised.stringScalars).toBe(PROTOCOL_LIMITS.stringScalars);
    // A stricter host profile is honoured as written.
    expect(effectiveLimits({ componentDepth: 3 }).componentDepth).toBe(3);
    expect(HOST_LIMITS.componentDepth).toBeLessThanOrEqual(PROTOCOL_LIMITS.componentDepth);
  });

  it("bounds the checks a document can instantiate, cumulatively", () => {
    const props = Array.from({ length: PROTOCOL_LIMITS.checksPerContract }, (_, index) =>
      `a${String(index).padStart(2, "0")}`,
    );
    const template = clone(contract("Tag")) as unknown as Mutable;
    template.id = "Bulky";
    template.propsSchema = {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(
        props.map((name) => [name, { type: "array", items: { type: "string", maxLength: 8 }, maxItems: 4 }]),
      ),
      required: [],
    };
    template.checks = props.map((name) => ({ kind: "unique", path: `/props/values/${name}` }));
    const built = syntheticSnapshot(template);
    expect(admitSnapshot(built.value).ok).toBe(true);

    const instances = Math.floor(PROTOCOL_LIMITS.totalInstantiatedChecks / PROTOCOL_LIMITS.checksPerContract) + 1;
    const values = Object.fromEntries(props.map((name) => [name, ["x"]]));
    const sections = Array.from({ length: instances }, (_, index) => ({
      kind: "component",
      id: `b-${String(index).padStart(5, "0")}`,
      component: "Bulky",
      contractDigest: built.snapshot.contracts[0]!.contractDigest,
      props: { values },
    }));
    const result = validateDossier(
      {
        format: "contract-dossier/v1",
        id: "sentropic.focus.dossier",
        version: "1.0.0",
        title: "Budget",
        contractSnapshot: {
          id: built.snapshot.id,
          version: built.snapshot.version,
          digest: built.snapshot.snapshotDigest,
        },
        sections,
      },
      { snapshot: createSnapshotHandle(built.snapshot), limits: effectiveLimits({ componentInstances: PROTOCOL_LIMITS.componentInstances }) },
    );
    expect(instances * PROTOCOL_LIMITS.checksPerContract).toBeGreaterThan(PROTOCOL_LIMITS.totalInstantiatedChecks);
    expect(result.refusals.map((item) => item.code)).toContain("LIMIT_INSTANTIATED_CHECKS");
  });
});

// ---------------------------------------------------------------------------
// P3 — the minor findings of the review
// ---------------------------------------------------------------------------

describe("P3 verification gaps", () => {
  it("accepts SemVer 2.0.0 build metadata (§1 exact SemVer)", () => {
    expect(SEMVER_PATTERN.test("1.2.3+build.5")).toBe(true);
    expect(SEMVER_PATTERN.test("1.0.0-rc.1+2024-01-01")).toBe(true);
    expect(SEMVER_PATTERN.test("1.2.3")).toBe(true);
    expect(SEMVER_PATTERN.test("1.2")).toBe(false);
    expect(SEMVER_PATTERN.test("01.2.3")).toBe(false);
    expect(SEMVER_PATTERN.test("v1.2.3")).toBe(false);
    expect(SEMVER_PATTERN.test("1.2.3+")).toBe(false);

    const versioned = draft();
    versioned.version = "1.0.0+f1.2";
    expect(admitSnapshot(reseal(versioned)).ok).toBe(true);
  });

  it("refuses a lone surrogate at canonicalisation, not only at encoding", () => {
    expect(() => canonicalize({ a: "\ud800" } as unknown as JsonValue)).toThrowError(/surrogate/);
    expect(() => canonicalize({ a: "\udfff" } as unknown as JsonValue)).toThrowError(/surrogate/);
    expect(canonicalize({ a: "\u{1f600}" } as unknown as JsonValue)).toBe('{"a":"\u{1f600}"}');
  });

  it("holds the frozen canonical vectors", () => {
    // Escaped duplicate keys are duplicates, not two properties.
    expect(refused(() => parseStrictJson('{"a":1,"\\u0061":2}'))).toBe("JSON_DUPLICATE_KEY");
    // Nested duplicates too.
    expect(refused(() => parseStrictJson('{"o":{"a":1,"a":2}}'))).toBe("JSON_DUPLICATE_KEY");
    // RFC 8785 sorts keys by UTF-16 code unit, so the surrogate pair that
    // spells U+10000 sorts BEFORE U+FFFF. A code-point sort (and any locale
    // collation) would order them the other way round.
    expect(canonicalize({ "\u{10000}": 1, "\uffff": 2 } as unknown as JsonValue)).toBe('{"\u{10000}":1,"\uffff":2}');
    // No Unicode normalisation: NFC and NFD spellings stay distinct digests.
    expect(canonicalize({ é: 1 } as unknown as JsonValue)).not.toBe(canonicalize({ "e\u0301": 1 } as unknown as JsonValue));
    expect(canonicalize({ a: 1, b: 2 } as unknown as JsonValue)).toBe('{"a":1,"b":2}');
  });

  it("keeps resource identifiers injective (§1)", () => {
    for (const id of ["Card", "DataTable", "Tabs", "Tag", "Tile"]) {
      expect(componentIdOfRef(resourceIdOf(id))).toBe(id);
      expect(resourceIdOf(id)).toBe(`${"ui://sentropic/components/"}${id}`);
    }
    const refs = new Set(["Card", "DataTable", "Tabs", "Tag", "Tile"].map((id) => resourceIdOf(id)));
    expect(refs.size).toBe(5);
    expect(componentIdOfRef("ui://sentropic/components/")).toBeNull();
    expect(componentIdOfRef("ui://sentropic/components/Card/extra")).toBeNull();
    expect(componentIdOfRef("ui://sentropic/components/9Card")).toBeNull();
    expect(componentIdOfRef("ui://other/components/Card")).toBeNull();
  });
});

function refused(run: () => unknown): string {
  try {
    run();
    return "accepted";
  } catch (error) {
    return (error as { code?: string }).code ?? "thrown";
  }
}
