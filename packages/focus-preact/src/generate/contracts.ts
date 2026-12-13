/**
 * The Focus-facing declarative surface of the five F1 components.
 *
 * WHY THESE ARE AUTHORED HERE AND NOT DERIVED FROM THE INDEX
 * `packages/component-index/generated/contracts/*` is declaration-derived: it
 * reports `partial` cells, `$defs`/`$ref` schemas, open-ended maps and dropped
 * renderable props, and its own README says it is not a publishable render
 * contract. A Focus contract is a design decision on top of it: which props are
 * declarative data, which slots are bounded and which behaviour is expressed as
 * an action descriptor. Deriving that automatically would silently admit
 * `href`, render functions and open maps.
 *
 * WHAT IS DERIVED
 * The adapter digest of each contract binds the DS implementation: the
 * declaration digest of the built Preact declaration (from the committed DS
 * contract cell) plus the bytes of the Focus adapter module. A change to either
 * side moves `adapterDigest`, then `contractDigest`, then `snapshotDigest`.
 */

import type { AssetProperty, Check, Contract, EventDeclaration, ObjectSchema, Schema, SignalDeclaration, SlotDeclaration } from "../types.js";

/** Provenance of one contract: DS index identity plus the Focus adapter. */
export interface ContractSource {
  /** Focus contract id (also the DS component name, `Name` grammar). */
  id: string;
  /** `componentId` of `packages/component-index/generated/contracts`. */
  indexId: string;
  /** Focus adapter module, relative to the package root. */
  adapter: string;
  /** DS component module, for the provenance record only. */
  dsModule: string;
  status: Contract["status"];
  reason: string;
  propsSchema: ObjectSchema;
  slots?: SlotDeclaration[];
  signals?: SignalDeclaration[];
  events?: EventDeclaration[];
  checks?: Check[];
  /** Declared asset properties (spec §7.3), sorted by path by the generator. */
  assetProps?: readonly AssetProperty[];
}

const string = (minLength: number, maxLength: number): Schema => ({ type: "string", minLength, maxLength });
const optionalString = (maxLength: number): Schema => ({ type: "string", maxLength });

const SORT_DIRECTION = ["asc", "desc"] as const;

/** Columns and rows are inert text: no cell renderer, no `decorations` map. */
const sortOrderSchema: ObjectSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    column: string(1, 64),
    direction: { enum: [...SORT_DIRECTION] },
  },
  required: ["column", "direction"],
};

export const CONTRACT_SOURCES: readonly ContractSource[] = [
  {
    id: "Card",
    indexId: "card",
    adapter: "src/adapters/card.ts",
    dsModule: "Card.tsx",
    status: "admissible",
    reason: "Declarative content and a bounded body slot",
    propsSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: string(1, 160),
        subtitle: optionalString(240),
        interactive: { type: "boolean" },
      },
      required: ["title"],
    },
    slots: [
      { name: "body", min: 0, max: 16, children: ["Card", "DataTable", "Tabs", "Tag", "Tile"], text: true },
    ],
  },
  {
    id: "DataTable",
    indexId: "data-table",
    adapter: "src/adapters/data-table.ts",
    dsModule: "DataTable.tsx",
    status: "admissible-with-actions",
    reason: "Sort and filter are declarative action descriptors over local signals",
    propsSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        columns: { type: "array", minItems: 1, maxItems: 32, items: string(1, 64) },
        rows: {
          type: "array",
          maxItems: 1000,
          items: { type: "array", maxItems: 32, items: optionalString(1024) },
        },
        caption: optionalString(240),
      },
      required: ["columns", "rows"],
    },
    signals: [
      { name: "query", bind: "filter", schema: optionalString(256) },
      { name: "sortOrder", bind: "sort", schema: sortOrderSchema },
    ],
    events: [
      {
        name: "filter",
        payloadSchema: optionalString(256),
        actions: [{ action: "filter", state: "query" }],
      },
      {
        name: "sort",
        payloadSchema: sortOrderSchema,
        actions: [{ action: "sort", state: "sortOrder" }],
      },
    ],
    checks: [
      { kind: "member", value: "/props/state/sortOrder/column", array: "/props/values/columns" },
      { kind: "rowWidth", rows: "/props/values/rows", columns: "/props/values/columns" },
      { kind: "unique", path: "/props/values/columns" },
    ],
  },
  {
    id: "Tabs",
    indexId: "tabs",
    adapter: "src/adapters/tabs.ts",
    dsModule: "Tabs.tsx",
    status: "admissible-with-actions",
    reason: "The active panel is a declarative integer signal, set by the tab-change event",
    propsSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        labels: { type: "array", minItems: 1, maxItems: 8, items: string(1, 80) },
      },
      required: ["labels"],
    },
    slots: [{ name: "panels", min: 1, max: 8, children: ["Card", "DataTable", "Tag", "Tile"], text: false }],
    signals: [{ name: "active", bind: "activeTab", schema: { type: "integer", minimum: 0, maximum: 7 } }],
    events: [
      {
        name: "tab-change",
        payloadSchema: { type: "integer", minimum: 0, maximum: 7 },
        actions: [{ action: "set", state: "active" }],
      },
    ],
    checks: [
      { kind: "index", value: "/props/state/active", array: "/slots/panels" },
      { kind: "sameLength", left: "/props/values/labels", right: "/slots/panels" },
    ],
  },
  {
    id: "Tag",
    indexId: "tag",
    adapter: "src/adapters/tag.ts",
    dsModule: "Tag.tsx",
    status: "admissible",
    reason: "Declarative label, tone and size",
    propsSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        label: string(1, 80),
        tone: { enum: ["neutral", "info", "success", "warning", "error"] },
        size: { enum: ["sm", "md"] },
      },
      required: ["label"],
    },
  },
  {
    id: "Tile",
    indexId: "tile",
    adapter: "src/adapters/tile.ts",
    dsModule: "Tile.tsx",
    status: "admissible",
    reason: "Declarative title, description and selectable variant; no href prop (navigation is an action)",
    propsSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: string(1, 160),
        description: optionalString(512),
        variant: { enum: ["static", "selectable"] },
        selected: { type: "boolean" },
        image: {
          type: "object",
          additionalProperties: false,
          properties: { assetId: { type: "string", maxLength: 128 } },
          required: ["assetId"],
        },
      },
      required: ["title"],
    },
    // A local picture only: the id must resolve in the trusted inventory and the
    // bytes are verified by the exporter, never by the gate (§7.3).
    assetProps: [{ path: "/props/values/image", mediaTypes: ["image/png", "image/webp"] }],
  },
] as const;
