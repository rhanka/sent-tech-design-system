/**
 * The approved local snapshot (spec §2, P1-4 / P1-9).
 *
 * The property that matters: an operator holding only `snapshot.v1.json` plus
 * this package reproduces every digest byte-for-byte, offline. Nothing here
 * reads a registry, a compiler, or the DS sources.
 */

import { describe, expect, it } from "vitest";
import { admitSnapshot, contractDigestOf, snapshotDigestOf, snapshotWitness } from "../src/snapshot.js";
import type { JsonValue } from "../src/canonical.js";
import { CONTRACT_SNAPSHOT_FORMAT } from "../src/types.js";
import type { ContractSnapshot } from "../src/types.js";
import { clone, contract, fixture, generated, snapshot } from "./helpers.js";

const F1 = ["Card", "DataTable", "Tabs", "Tag", "Tile"] as const;

function codes(value: JsonValue): string[] {
  return admitSnapshot(value).refusals.map((item) => item.code);
}

function paths(value: JsonValue): string[] {
  return admitSnapshot(value).refusals.map((item) => item.path);
}

describe("snapshot format", () => {
  it("is the frozen ds-contract-snapshot/v1 shape", () => {
    const value = snapshot().value;
    expect(value.format).toBe(CONTRACT_SNAPSHOT_FORMAT);
    expect(value.format).toBe("ds-contract-snapshot/v1");
    expect(value.id).toBe("sentropic.focus.preact");
    expect(value.version).toBe("1.0.0");
    expect(Object.keys(value).sort()).toEqual(["contracts", "format", "id", "runtimeDigest", "snapshotDigest", "version"]);
    expect(value.contracts.map((entry) => entry.id)).toEqual([...F1]);
    const allowed = new Set(["adapterDigest", "checks", "contractDigest", "events", "id", "propsSchema", "reason", "signals", "slots", "status"]);
    for (const entry of value.contracts) {
      for (const key of Object.keys(entry)) expect(allowed.has(key)).toBe(true);
      for (const key of ["adapterDigest", "contractDigest", "id", "propsSchema", "reason", "status"]) {
        expect(Object.prototype.hasOwnProperty.call(entry, key)).toBe(true);
      }
    }
    expect(Object.keys(contract("Tile")).sort()).toEqual(["adapterDigest", "contractDigest", "id", "propsSchema", "reason", "status"]);
  });

  it("admits itself and reports no refusal", () => {
    const admission = admitSnapshot(snapshot().value as unknown as JsonValue);
    expect(admission.ok).toBe(true);
    expect(admission.refusals).toEqual([]);
  });
});

describe("digests are recomputable offline from the snapshot alone (P1-9)", () => {
  it("recomputes every contractDigest", () => {
    const value = snapshot().value;
    for (const entry of value.contracts) {
      expect(contractDigestOf(entry)).toBe(entry.contractDigest);
    }
  });

  it("recomputes the snapshotDigest over the record minus its own digest", () => {
    const value = snapshot().value;
    expect(snapshotDigestOf(value)).toBe(value.snapshotDigest);
  });

  it("matches the witness and the pinned digests of the five F1 components", () => {
    const witness = snapshotWitness(snapshot().value);
    expect(witness.snapshot.digest).toBe(witness.snapshot.declared);
    expect(witness.contracts.every((entry) => entry.digest === entry.declared && entry.canonicalBytes > 0)).toBe(true);
    const pinned = Object.fromEntries(contractsOf().map((entry) => [entry.component, entry.digest]));
    expect(pinned).toEqual({
      Card: "sha256:1ec68d7bac67071fe8fb0f8901892dd4a599b968e707bd61bf5d72ef526f129e",
      DataTable: "sha256:910f1905a51fa534bf9861360dc8f69cba6f5d6293f706d2ef455e8f026c9b69",
      Tabs: "sha256:c3bf244133746283ff2213f5c5f6620b07021c1c5e0b04c0306fd8a52214fcf1",
      Tag: "sha256:c462f8ae521f7c43b2b175217e5ca77beeef477112340d325dcea8fed354a5aa",
      Tile: "sha256:02ad6463bb986345a102d70aa06e12e677273f45e0a61349a7bcdd8e1b9d1d50",
    });
    expect(snapshot().value.snapshotDigest).toBe("sha256:b510f6e5854a310a40d993ab85ea2846994c9599de43e0075e3b82fe452fd539");
  });

  it("is the digest the demo dossier pins", () => {
    const dossier = fixture("dossier.demo.json");
    expect(dossier.contractSnapshot.digest).toBe(snapshot().value.snapshotDigest);
    expect(dossier.contractSnapshot.id).toBe(snapshot().value.id);
    expect(dossier.contractSnapshot.version).toBe(snapshot().value.version);
  });

  it("admits a locally re-signed snapshot: pinning is the only barrier", () => {
    const tampered = clone(snapshot().value) as unknown as { contracts: { id: string; propsSchema: { properties: { title: { maxLength: number } } }; contractDigest?: string }[]; snapshotDigest?: string } & JsonValue;
    const card = tampered.contracts.find((entry) => entry.id === "Card");
    if (card === undefined) throw new Error("Card must be in the snapshot");
    card.propsSchema.properties.title.maxLength = 999;
    card.contractDigest = contractDigestOf(card as unknown as { [key: string]: JsonValue });
    tampered.snapshotDigest = snapshotDigestOf(tampered as unknown as { [key: string]: JsonValue });
    const admission = admitSnapshot(tampered as unknown as JsonValue);
    expect(admission.ok).toBe(true);
  });
});

describe("admission refuses tampering with stable codes", () => {
  it("refuses a mutated contract body at both digest levels", () => {
    const tampered = clone(snapshot().value) as unknown as { contracts: { propsSchema: { properties: { title: { maxLength: number } } } }[] } & JsonValue;
    tampered.contracts[0]!.propsSchema.properties.title.maxLength = 999;
    expect(codes(tampered).sort()).toEqual(["SNAPSHOT_DIGEST_MISMATCH", "SNAPSHOT_DIGEST_MISMATCH"]);
    expect(paths(tampered)).toContain("/contracts/0/contractDigest");
    expect(paths(tampered)).toContain("/snapshotDigest");
  });

  it("refuses a wrong snapshotDigest alone", () => {
    const tampered = clone(snapshot().value) as unknown as { snapshotDigest: string } & JsonValue;
    tampered.snapshotDigest = `sha256:${"0".repeat(64)}`;
    expect(codes(tampered)).toEqual(["SNAPSHOT_DIGEST_MISMATCH"]);
    expect(paths(tampered)).toEqual(["/snapshotDigest"]);
  });

  it("refuses an unknown format, unsorted contracts, duplicates and dangling slots", () => {
    const format = clone(snapshot().value) as unknown as { format: string } & JsonValue;
    format.format = "ds-contract-snapshot/v0";
    expect(codes(format)).toContain("SNAPSHOT_FORMAT");

    const order = clone(snapshot().value) as unknown as { contracts: unknown[] } & JsonValue;
    order.contracts.reverse();
    expect(codes(order)).toContain("SNAPSHOT_ARRAY_ORDER");

    const duplicate = clone(snapshot().value) as unknown as { contracts: unknown[] } & JsonValue;
    duplicate.contracts.push(clone(duplicate.contracts[0]));
    expect(codes(duplicate)).toContain("SNAPSHOT_DUPLICATE");

    const dangling = clone(snapshot().value) as unknown as { contracts: { id: string; slots?: { children: string[] }[] }[] } & JsonValue;
    const card = dangling.contracts.find((entry) => entry.id === "Card");
    if (card?.slots === undefined) throw new Error("Card must declare a slot");
    card.slots[0]!.children.push("Absent");
    expect(codes(dangling)).toContain("SCHEMA_INVALID");
  });

  it("refuses an open props schema: the snapshot is closed by construction (P1-1)", () => {
    const open = clone(snapshot().value) as unknown as { contracts: { propsSchema: { additionalProperties?: unknown } }[] } & JsonValue;
    delete open.contracts[0]!.propsSchema.additionalProperties;
    expect(codes(open)).toContain("SCHEMA_NOT_CLOSED");
  });
});

function contractsOf(): { component: string; digest: string }[] {
  const value = snapshot().value;
  return value.contracts.map((entry) => ({ component: entry.id, digest: entry.contractDigest }));
}

describe("published closed schemas (P1-1)", () => {
  const generated_ = generated("closed-schemas.v1.json") as unknown as {
    format: string;
    experimental: boolean;
    contractSnapshot: { digest: string };
    components: { id: string; contractDigest: string; propsSchema: unknown; slotsSchema: unknown; sectionSchema: unknown }[];
  };

  it("declares the experimental local status and the snapshot it was cut from", () => {
    expect(generated_.format).toBe("focus-closed-schemas/v1");
    expect(generated_.experimental).toBe(true);
    expect(generated_.contractSnapshot.digest).toBe(snapshot().value.snapshotDigest);
    expect(generated_.components.map((entry) => entry.id)).toEqual([...F1]);
  });

  it("closes props, slots and section schemas recursively with additionalProperties: false", () => {
    for (const component of generated_.components) {
      const issues: string[] = [];
      walkSchema(component.propsSchema, `#/${component.id}/props`, issues);
      walkSchema(component.slotsSchema, `#/${component.id}/slots`, issues);
      walkSchema(component.sectionSchema, `#/${component.id}/section`, issues);
      expect(issues).toEqual([]);
    }
  });

  it("pins the contract digest as a const in every section schema", () => {
    for (const component of generated_.components) {
      const schema = component.sectionSchema as { properties: { contractDigest: { const: string }; component: { const: string } } };
      expect(schema.properties.contractDigest.const).toBe(component.contractDigest);
      expect(schema.properties.component.const).toBe(component.id);
    }
  });

  it("bounds every array and every string", () => {
    for (const component of generated_.components) {
      const issues: string[] = [];
      walkBounds(component.propsSchema, `#/${component.id}/props`, issues);
      walkBounds(component.slotsSchema, `#/${component.id}/slots`, issues);
      expect(issues).toEqual([]);
    }
  });
});

/** Every object level is closed; no `Record<string, …>` escapes the check. */
function walkSchema(schema: unknown, path: string, issues: string[]): void {
  if (Array.isArray(schema)) {
    for (const [index, item] of schema.entries()) walkSchema(item, `${path}/${index}`, issues);
    return;
  }
  if (schema === null || typeof schema !== "object") return;
  const record = schema as Record<string, unknown>;
  if (record.type === "object") {
    if (record.additionalProperties !== false) issues.push(`${path}: open object`);
    if (record.properties !== undefined) for (const [key, value] of Object.entries(record.properties as Record<string, unknown>)) walkSchema(value, `${path}/properties/${key}`, issues);
  }
  if (record.items !== undefined) walkSchema(record.items, `${path}/items`, issues);
  for (const key of ["oneOf", "anyOf", "allOf"] as const) {
    if (Array.isArray(record[key])) walkSchema(record[key], `${path}/${key}`, issues);
  }
}

function walkBounds(schema: unknown, path: string, issues: string[]): void {
  if (Array.isArray(schema)) {
    for (const [index, item] of schema.entries()) walkBounds(item, `${path}/${index}`, issues);
    return;
  }
  if (schema === null || typeof schema !== "object") return;
  const record = schema as Record<string, unknown>;
  if (record.type === "array" && typeof record.maxItems !== "number") issues.push(`${path}: unbounded array`);
  if (record.type === "string" && typeof record.maxLength !== "number") issues.push(`${path}: unbounded string`);
  if (record.properties !== undefined) for (const [key, value] of Object.entries(record.properties as Record<string, unknown>)) walkBounds(value, `${path}/properties/${key}`, issues);
  if (record.items !== undefined) walkBounds(record.items, `${path}/items`, issues);
  for (const key of ["oneOf", "anyOf", "allOf"] as const) {
    if (Array.isArray(record[key])) walkBounds(record[key], `${path}/${key}`, issues);
  }
}

describe("contract resolution", () => {
  it("resolves by canonical component id and by ui:// resource id", () => {
    const handle = snapshot().handle;
    const card = contract("Card");
    expect(handle.resolve("Card", card.contractDigest)?.id).toBe("Card");
    expect(handle.resolve("ui://sentropic/components/Card", card.contractDigest)?.id).toBe("Card");
  });

  it("refuses a digest that does not match, and an unknown component", () => {
    const handle = snapshot().handle;
    expect(handle.resolve("Card", contract("Tag").contractDigest)).toBeNull();
    expect(handle.resolve("Unknown", contract("Card").contractDigest)).toBeNull();
    expect(handle.resolveId("Unknown")).toBeNull();
  });
});
