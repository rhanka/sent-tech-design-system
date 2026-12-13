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
import { canonicalize } from "../src/canonical.js";
import { admitSchema, compareOrdinal } from "../src/json-schema.js";
import { sortSchemaSets } from "../src/generate/index.js";
import { CONTRACT_SNAPSHOT_FORMAT } from "../src/types.js";
import type { ContractSnapshot, Schema } from "../src/types.js";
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
    expect(Object.keys(value).sort()).toEqual([
      "contracts",
      "format",
      "id",
      "runtimeDigest",
      "snapshotDigest",
      "ssrNodeEntries",
      "version",
    ]);
    expect(value.contracts.map((entry) => entry.id)).toEqual([...F1]);
    const allowed = new Set(["adapterDigest", "assetProps", "checks", "contractDigest", "events", "id", "propsSchema", "reason", "signals", "slots", "status"]);
    for (const entry of value.contracts) {
      for (const key of Object.keys(entry)) expect(allowed.has(key)).toBe(true);
      for (const key of ["adapterDigest", "contractDigest", "id", "propsSchema", "reason", "status"]) {
        expect(Object.prototype.hasOwnProperty.call(entry, key)).toBe(true);
      }
    }
    // Tile is the one F1 contract that declares a local asset (spec §7.3).
    expect(Object.keys(contract("Tile")).sort()).toEqual(["adapterDigest", "assetProps", "contractDigest", "id", "propsSchema", "reason", "status"]);
    expect(contract("Tile").assetProps).toEqual([{ path: "/props/values/image", mediaTypes: ["image/png", "image/webp"] }]);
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
      Card: "sha256:e5d3f1e047d293832b51d4a887363fe4bd162e2340d6b8c3d8de3720948a09ca",
      DataTable: "sha256:756e98497811ccfcc749c29c783373b5c3380e92c67eaa22714b985cb4a2349d",
      Tabs: "sha256:bfe499395804912955bb01d34a55c4780a97b153d216d6534fc15183938da211",
      Tag: "sha256:2c0586400005127c4b290e36096c48277bf57b37224849b985d46a12ea924a09",
      Tile: "sha256:78965bb736558fe7e6f349b65af83c7ede346a20de2452f01a5ad12e57c14e76",
    });
    expect(snapshot().value.snapshotDigest).toBe("sha256:cbd67dfa75dfe4890eb2f99389f9e890900a4110f896b0b4e4a25def7c766e78");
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

describe("enum order: every enum is §2.4 sorted, and admission enforces it", () => {
  it("refuses an unsorted enum with CONTRACT_ORDER once the snapshot is re-signed", () => {
    const tampered = clone(snapshot().value) as unknown as {
      contracts: { id: string; propsSchema: { properties: { size: { enum: string[] } } }; contractDigest?: string }[];
      snapshotDigest?: string;
    } & JsonValue;
    const tag = tampered.contracts.find((entry) => entry.id === "Tag");
    if (tag === undefined) throw new Error("Tag must be in the snapshot");
    tag.propsSchema.properties.size.enum = ["sm", "md"];
    tag.contractDigest = contractDigestOf(tag as unknown as { [key: string]: JsonValue });
    tampered.snapshotDigest = snapshotDigestOf(tampered as unknown as { [key: string]: JsonValue });
    // Re-signing removes both digest refusals: the order is all that is left.
    expect(codes(tampered)).toEqual(["CONTRACT_ORDER"]);
    expect(paths(tampered)).toEqual(["/contracts/3/propsSchema/properties/size/enum"]);
  });

  it("compares JCS forms, not the raw members: an escape moves the order", () => {
    expect(admitSchema({ enum: ["a[", 'a"'] })).toEqual([]);
    expect(admitSchema({ enum: ['a"', "a["] }).map((item) => `${item.code} ${item.path}`)).toEqual([
      "CONTRACT_ORDER /enum",
    ]);
  });

  it("sorts every enum of the snapshot and of the two closed artifacts", () => {
    const targets: [string, unknown][] = [
      ["snapshot", snapshot().value],
      ["closed-schemas", generated("closed-schemas.v1.json")],
      ["component-section", generated("component-section.v2.1.json")],
    ];
    for (const [name, value] of targets) {
      const found = enumsOf(value);
      expect(found.length, name).toBeGreaterThan(0);
      for (const entry of found) {
        const forms = entry.values.map((item) => canonicalize(item as JsonValue));
        expect(forms, `${name}${entry.path}`).toEqual([...forms].sort(compareOrdinal));
      }
    }
  });

  it("carries the three enums h2a refused in the order §2.4 requires", () => {
    expect(enumOf("Tag", "size")).toEqual(["md", "sm"]);
    expect(enumOf("Tag", "tone")).toEqual(["error", "info", "neutral", "success", "warning"]);
    expect(enumOf("Tile", "variant")).toEqual(["selectable", "static"]);
  });

  it("sorts an enum the author wrote in another order, wherever it sits", () => {
    const authored: {
      propsSchema: Schema;
      signals: { name: string; bind: string; schema: Schema }[];
      events: { name: string; payloadSchema: Schema }[];
    } = {
      propsSchema: {
        type: "object",
        additionalProperties: false,
        properties: { tone: { enum: ["neutral", "info", "success", "warning", "error"] } },
        required: ["tone"],
      },
      signals: [
        {
          name: "sortOrder",
          bind: "sort",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: { direction: { enum: ["desc", "asc"] } },
            required: ["direction"],
          },
        },
      ],
      events: [{ name: "format", payloadSchema: { enum: ["yaml", "json"] } }],
    };
    expect(admitSchema(authored.propsSchema).map((item) => item.code)).toEqual(["CONTRACT_ORDER"]);

    const emitted = {
      propsSchema: sortSchemaSets(authored.propsSchema),
      signals: authored.signals.map((signal) => ({ ...signal, schema: sortSchemaSets(signal.schema) })),
      events: authored.events.map((event) => ({ ...event, payloadSchema: sortSchemaSets(event.payloadSchema) })),
    };
    const props = emitted.propsSchema as unknown as { properties: { tone: { enum: string[] } } };
    const signal = emitted.signals[0]!.schema as unknown as { properties: { direction: { enum: string[] } } };
    expect(props.properties.tone.enum).toEqual(["error", "info", "neutral", "success", "warning"]);
    expect(signal.properties.direction.enum).toEqual(["asc", "desc"]);
    expect((emitted.events[0]!.payloadSchema as unknown as { enum: string[] }).enum).toEqual(["json", "yaml"]);
    // What the generator emits is what the gate admits: the two halves agree.
    expect(admitSchema(emitted.propsSchema)).toEqual([]);
    expect(admitSchema(emitted.signals[0]!.schema)).toEqual([]);
    expect(admitSchema(emitted.events[0]!.payloadSchema)).toEqual([]);
  });
});

function enumOf(id: string, property: string): unknown {
  const schema = (contract(id).propsSchema as unknown as { properties: Record<string, unknown> }).properties[property] as { enum?: unknown[] };
  return schema.enum;
}

/** Every `enum` array of a JSON value, with the path it sits at. */
function enumsOf(value: unknown, path = "", found: { path: string; values: unknown[] }[] = []): { path: string; values: unknown[] }[] {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) enumsOf(item, `${path}/${index}`, found);
    return found;
  }
  if (value === null || typeof value !== "object") return found;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key === "enum" && Array.isArray(item)) found.push({ path: `${path}/enum`, values: item });
    else enumsOf(item, `${path}/${key}`, found);
  }
  return found;
}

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
      const schema = component.sectionSchema as { properties: { contractDigest: { const: string }; component: { enum: string[] } } };
      expect(schema.properties.contractDigest.const).toBe(component.contractDigest);
      expect(schema.properties.component.enum).toEqual([component.id, `ui://sentropic/components/${component.id}`]);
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
