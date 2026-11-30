/**
 * `diagram-notation@2` — closed notation vocabulary and pin for full ArchiMate 3.2
 * and future notation families (REQ-R7-02).
 *
 * Extends `diagram-notation@1` additively while keeping `notation.ts` and
 * `DIAGRAM_NOTATION_PIN` (`b4bfa717...`) byte-identical.
 */

import type { StrokeStyle } from "./connector-registry.js";
import type { NotationEncoding, NotationMode, NotationSlot, NotationTypeRef } from "./notation.js";
import type { PresentationPin } from "./presentation.js";
import { canonicalBytes, sha256Hex } from "./sha256.js";

export const DIAGRAM_NOTATION_V2_VOCABULARY = "diagram-notation@2" as const;

export const DIAGRAM_NOTATION_V2_MODES = ["strict", "metadata"] as const;
export const DIAGRAM_NOTATION_V2_ROLES = [
  "card",
  "container",
  "lane",
  "entity-table",
  "flow-node",
  "notation-node",
  "notation-group",
  "notation-junction",
] as const;
export const DIAGRAM_NOTATION_V2_NATURES = [
  "component",
  "responsibility",
  "data",
  "activity",
  "active",
  "behaviour",
  "passive",
  "motivation",
  "composite",
  "other",
] as const;
export const DIAGRAM_NOTATION_V2_VARIANTS = [
  "task",
  "start",
  "end",
  "decision",
  "subprocess",
  "data",
  "document",
  "participant",
  "and",
  "or",
] as const;
export const DIAGRAM_NOTATION_V2_SHAPES = [
  "rect-square",
  "rect-rounded",
  "rect-top-band",
  "rect-double-band",
  "rect-wave",
  "rect-split-band",
  "box-3d",
  "rect-dogear",
  "rect-chamfered",
  "frame-dashed-tab",
  "circle-junction",
] as const;
export const DIAGRAM_NOTATION_V2_LAYER_TOKENS = [
  "business",
  "application",
  "technology",
  "physical",
  "motivation",
  "strategy",
  "implementation",
  "grouping",
  "location",
  "junction",
] as const;
export const DIAGRAM_NOTATION_V2_ENCODINGS = ["arrow", "containment", "detail", "footer"] as const;
export const DIAGRAM_NOTATION_V2_STROKE_STYLES = ["solid", "dashed", "dotted"] as const;
export const DIAGRAM_NOTATION_V2_ENDS = [
  "none",
  "arrow",
  "cardinality",
  "arrow-open",
  "arrow-open-sm",
  "arrow-half-open",
  "triangle-hollow",
  "diamond-filled",
  "diamond-hollow",
  "dot-filled",
] as const;

export type NotationV2Role = (typeof DIAGRAM_NOTATION_V2_ROLES)[number];
export type NotationV2Nature = (typeof DIAGRAM_NOTATION_V2_NATURES)[number];
export type NotationV2Variant = (typeof DIAGRAM_NOTATION_V2_VARIANTS)[number];
export type NotationV2Shape = (typeof DIAGRAM_NOTATION_V2_SHAPES)[number];
export type NotationV2LayerToken = (typeof DIAGRAM_NOTATION_V2_LAYER_TOKENS)[number];
export type NotationV2StrokeStyle = StrokeStyle;
export type NotationV2Ends = (typeof DIAGRAM_NOTATION_V2_ENDS)[number];

export type NotationTypedSlot<T extends string> =
  | T
  | { readonly attribute: string; readonly values: Readonly<Record<string, T>>; readonly default: T };

export interface NotationNodeV2 {
  readonly role: NotationV2Role;
  readonly nature: NotationV2Nature;
  readonly variant?: NotationSlot;
  readonly icon?: NotationSlot;
  readonly kicker?: NotationSlot;
  readonly shape?: NotationV2Shape;
  readonly layerToken?: NotationTypedSlot<NotationV2LayerToken>;
  /** Roles of direct containment children. */
  readonly holds?: readonly NotationV2Role[];
}

export interface NotationRelationV2 {
  readonly encoding: NotationEncoding;
  readonly ends?: NotationV2Ends;
  readonly strokeStyle?: NotationV2StrokeStyle;
  readonly startEnd?: NotationTypedSlot<NotationV2Ends>;
  readonly endEnd?: NotationTypedSlot<NotationV2Ends>;
  readonly endLabelAttribute?: string;
  readonly nestable?: boolean;
  readonly provisional?: { readonly attribute: string; readonly equals: string };
  readonly lift?: { readonly via: NotationTypeRef; readonly ancestors: readonly NotationTypeRef[] };
  readonly fallback?: { readonly encoding: "detail" | "footer"; readonly on: string; readonly label: string };
  readonly on?: string;
  readonly label?: string;
}

export interface NotationBlockV2 {
  readonly vocabulary: typeof DIAGRAM_NOTATION_V2_VOCABULARY;
  readonly mode?: NotationMode;
  readonly entityTypes: Readonly<Record<string, NotationNodeV2>>;
  readonly relationTypes: Readonly<Record<string, NotationRelationV2>>;
}

const TEXT = { type: "string", minLength: 1, maxLength: 40 };
const NAME = { type: "string", minLength: 1, maxLength: 80 };

function lookupSlotSchema(valueRef: string): Record<string, unknown> {
  return {
    anyOf: [
      { $ref: valueRef },
      {
        type: "object",
        properties: {
          attribute: { $ref: "#/$defs/name" },
          values: { type: "object", maxProperties: 32, additionalProperties: { $ref: valueRef } },
          default: { $ref: valueRef },
        },
        required: ["attribute", "values", "default"],
        additionalProperties: false,
      },
    ],
  };
}

const PRIVATE_V2_SCHEMA: Record<string, unknown> = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "engram:diagram-notation-schema/2",
  title: "diagram-notation@2 block",
  type: "object",
  properties: {
    vocabulary: { const: DIAGRAM_NOTATION_V2_VOCABULARY },
    mode: { enum: [...DIAGRAM_NOTATION_V2_MODES] },
    entityTypes: { type: "object", additionalProperties: { $ref: "#/$defs/node" } },
    relationTypes: { type: "object", additionalProperties: { $ref: "#/$defs/relation" } },
  },
  required: ["vocabulary", "entityTypes", "relationTypes"],
  additionalProperties: false,
  $defs: {
    text: TEXT,
    name: NAME,
    role: { enum: [...DIAGRAM_NOTATION_V2_ROLES] },
    nature: { enum: [...DIAGRAM_NOTATION_V2_NATURES] },
    shape: { enum: [...DIAGRAM_NOTATION_V2_SHAPES] },
    layerToken: { enum: [...DIAGRAM_NOTATION_V2_LAYER_TOKENS] },
    strokeStyle: { enum: [...DIAGRAM_NOTATION_V2_STROKE_STYLES] },
    endKind: { enum: [...DIAGRAM_NOTATION_V2_ENDS] },
    slot: lookupSlotSchema("#/$defs/text"),
    layerTokenSlot: lookupSlotSchema("#/$defs/layerToken"),
    endSlot: lookupSlotSchema("#/$defs/endKind"),
    typeRef: {
      type: "object",
      properties: { profile: { $ref: "#/$defs/name" }, type: { $ref: "#/$defs/name" } },
      required: ["profile", "type"],
      additionalProperties: false,
    },
    node: {
      type: "object",
      properties: {
        role: { $ref: "#/$defs/role" },
        nature: { $ref: "#/$defs/nature" },
        variant: { $ref: "#/$defs/slot" },
        icon: { $ref: "#/$defs/slot" },
        kicker: { $ref: "#/$defs/slot" },
        shape: { $ref: "#/$defs/shape" },
        layerToken: { $ref: "#/$defs/layerTokenSlot" },
        holds: { type: "array", items: { $ref: "#/$defs/role" }, uniqueItems: true },
      },
      required: ["role", "nature"],
      additionalProperties: false,
    },
    relation: {
      type: "object",
      properties: {
        encoding: { enum: [...DIAGRAM_NOTATION_V2_ENCODINGS] },
        ends: { $ref: "#/$defs/endKind" },
        strokeStyle: { $ref: "#/$defs/strokeStyle" },
        startEnd: { $ref: "#/$defs/endSlot" },
        endEnd: { $ref: "#/$defs/endSlot" },
        endLabelAttribute: { $ref: "#/$defs/name" },
        nestable: { type: "boolean" },
        provisional: {
          type: "object",
          properties: { attribute: { $ref: "#/$defs/name" }, equals: { $ref: "#/$defs/text" } },
          required: ["attribute", "equals"],
          additionalProperties: false,
        },
        lift: {
          type: "object",
          properties: {
            via: { $ref: "#/$defs/typeRef" },
            ancestors: { type: "array", minItems: 1, items: { $ref: "#/$defs/typeRef" } },
          },
          required: ["via", "ancestors"],
          additionalProperties: false,
        },
        fallback: {
          type: "object",
          properties: {
            encoding: { enum: ["detail", "footer"] },
            on: { $ref: "#/$defs/name" },
            label: { $ref: "#/$defs/text" },
          },
          required: ["encoding", "on", "label"],
          additionalProperties: false,
        },
        on: { $ref: "#/$defs/name" },
        label: { $ref: "#/$defs/text" },
      },
      required: ["encoding"],
      additionalProperties: false,
    },
  },
};

export type NotationV2SlotRule = "required" | "optional" | "refused" | "participant-only";

export interface NotationV2RoleRule {
  readonly natures: readonly NotationV2Nature[];
  readonly icon: NotationV2SlotRule;
  readonly kicker: NotationV2SlotRule;
  readonly shape: "required" | "optional" | "refused";
  readonly layerToken: "required" | "optional" | "refused";
  readonly variant: "refused" | "by-nature";
  readonly holds: readonly NotationV2Role[];
  readonly holdsEffectiveFor?: NotationV2Variant;
}

const PRIVATE_V2_RULES = {
  vocabulary: DIAGRAM_NOTATION_V2_VOCABULARY,
  defaultMode: "strict",
  roles: {
    card: {
      natures: ["component"],
      icon: "required",
      kicker: "optional",
      shape: "refused",
      layerToken: "refused",
      variant: "refused",
      holds: ["card", "entity-table", "flow-node"],
    },
    container: {
      natures: ["component"],
      icon: "required",
      kicker: "optional",
      shape: "refused",
      layerToken: "refused",
      variant: "refused",
      holds: ["card", "container", "entity-table", "lane", "flow-node"],
    },
    lane: {
      natures: ["responsibility"],
      icon: "refused",
      kicker: "refused",
      shape: "refused",
      layerToken: "refused",
      variant: "refused",
      holds: ["flow-node", "lane"],
    },
    "entity-table": {
      natures: ["data"],
      icon: "optional",
      kicker: "refused",
      shape: "refused",
      layerToken: "refused",
      variant: "refused",
      holds: [],
    },
    "flow-node": {
      natures: ["activity", "data", "responsibility"],
      icon: "participant-only",
      kicker: "refused",
      shape: "refused",
      layerToken: "refused",
      variant: "by-nature",
      holds: ["flow-node"],
      holdsEffectiveFor: "subprocess",
    },
    "notation-node": {
      natures: ["active", "behaviour", "passive", "motivation", "composite"],
      icon: "required",
      kicker: "optional",
      shape: "required",
      layerToken: "required",
      variant: "refused",
      holds: ["notation-node", "notation-group", "notation-junction"],
    },
    "notation-group": {
      natures: ["composite"],
      icon: "optional",
      kicker: "optional",
      shape: "required",
      layerToken: "required",
      variant: "refused",
      holds: ["notation-node", "notation-group", "notation-junction"],
    },
    "notation-junction": {
      natures: ["other"],
      icon: "optional",
      kicker: "refused",
      shape: "required",
      layerToken: "required",
      variant: "by-nature",
      holds: [],
    },
  },
  variants: {
    activity: ["task", "start", "end", "decision", "subprocess"],
    data: ["data", "document"],
    responsibility: ["participant"],
    component: [],
    active: [],
    behaviour: [],
    passive: [],
    motivation: [],
    composite: [],
    other: ["and", "or"],
  },
  iconPattern: "^[a-z][a-z0-9-]{0,39}$",
  encodings: {
    arrow: {
      properties: [
        "encoding",
        "ends",
        "strokeStyle",
        "startEnd",
        "endEnd",
        "endLabelAttribute",
        "nestable",
        "provisional",
      ],
      required: ["encoding"],
    },
    containment: { properties: ["encoding", "lift", "fallback"], required: ["encoding"] },
    detail: { properties: ["encoding", "on", "label"], required: ["encoding", "on", "label"] },
    footer: { properties: ["encoding", "on", "label"], required: ["encoding", "on", "label"] },
  },
  endsDefault: { directed: "arrow", undirected: "none" },
  slotOwners: {
    detail: ["card", "container", "entity-table"],
    footer: ["card", "container"],
  },
  liftAncestorRoles: ["card", "container", "notation-node", "notation-group"],
  containmentHierarchyShape: "tree",
} as const;

function deepClone<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return (value as readonly unknown[]).map((item) => deepClone(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    out[key] = deepClone((value as Record<string, unknown>)[key]);
  }
  return out as unknown as T;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  return Object.freeze(value);
}

deepFreeze(PRIVATE_V2_SCHEMA);
deepFreeze(PRIVATE_V2_RULES);

export interface DiagramNotationV2Rules {
  readonly vocabulary: typeof DIAGRAM_NOTATION_V2_VOCABULARY;
  readonly defaultMode: NotationMode;
  readonly roles: Readonly<Record<NotationV2Role, NotationV2RoleRule>>;
  readonly variants: Readonly<Record<NotationV2Nature, readonly NotationV2Variant[]>>;
  readonly iconPattern: string;
  readonly encodings: Readonly<Record<NotationEncoding, { readonly properties: readonly string[]; readonly required: readonly string[] }>>;
  readonly endsDefault: { readonly directed: NotationV2Ends; readonly undirected: NotationV2Ends };
  readonly slotOwners: Readonly<Record<"detail" | "footer", readonly NotationV2Role[]>>;
  readonly liftAncestorRoles: readonly NotationV2Role[];
  readonly containmentHierarchyShape: "tree";
}

/** The structural JSON Schema of a `diagram-notation@2` block, deeply frozen. */
export const DIAGRAM_NOTATION_V2_SCHEMA: Readonly<Record<string, unknown>> = deepFreeze(deepClone(PRIVATE_V2_SCHEMA));

/** The semantic rules of `diagram-notation@2`, as data, deeply frozen. */
export const DIAGRAM_NOTATION_V2_RULES: DiagramNotationV2Rules = deepFreeze(
  deepClone(PRIVATE_V2_RULES),
) as DiagramNotationV2Rules;

/** SHA-256 (64 lowercase hex) of the RFC 8785 bytes of `{ schema, rules }`. */
export const DIAGRAM_NOTATION_V2_DIGEST: string = sha256Hex(
  canonicalBytes({ schema: PRIVATE_V2_SCHEMA, rules: PRIVATE_V2_RULES }),
);

/** The pin of `diagram-notation@2`. */
export const DIAGRAM_NOTATION_V2_PIN: PresentationPin = deepFreeze({
  id: "diagram-notation",
  version: "2",
  contentDigest: DIAGRAM_NOTATION_V2_DIGEST,
});
