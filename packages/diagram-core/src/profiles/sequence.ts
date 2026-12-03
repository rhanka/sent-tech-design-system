import type { Profile } from "../profile.js";

export const SEQUENCE_PROFILE_ID = "sequence@1" as const;

export const SEQUENCE_PARTICIPANT_KINDS = ["actor", "service", "store", "external"] as const;
export type SequenceParticipantKind = (typeof SEQUENCE_PARTICIPANT_KINDS)[number];

export const SEQUENCE_MESSAGE_KINDS = ["sync", "async", "return", "self"] as const;
export type SequenceMessageKind = (typeof SEQUENCE_MESSAGE_KINDS)[number];

export const SEQUENCE_FRAGMENT_KINDS = ["alt", "loop", "opt", "par"] as const;
export type SequenceFragmentKind = (typeof SEQUENCE_FRAGMENT_KINDS)[number];

/**
 * `sequence@1` — lifelines, sync/async/return messages, activations and
 * alt/loop fragments.
 *
 * The time axis is authored, never inferred from relation order: every
 * message carries `step` (a non-negative index) and `from`/`to` name its own
 * lifelines, so the visual order survives document edits. Relation ids minted
 * by a lowering are `relation:<from>.<to>` with `.2`, `.3` for the ordinal
 * among messages of the same ordered pair, never a positional counter.
 *
 * Frames are plain entities: a `fragment` is a titled rectangle, not a
 * container, so no fold group is bound to it. Membership is carried by the
 * optional `fragment` attribute on each message (absent means outside every
 * frame), never duplicated onto the frame.
 */
export const sequenceProfile: Profile = {
  id: SEQUENCE_PROFILE_ID,
  name: "sequence",
  version: 1,
  completeness: "complete",
  entityTypes: [
    {
      id: "participant",
      label: "Participant",
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 200 },
        { name: "kind", kind: "enum", values: SEQUENCE_PARTICIPANT_KINDS },
        { name: "order", kind: "quantity", units: ["index"], integer: true, min: 0 },
        { name: "subtitle", kind: "text", maxLength: 200 },
      ],
    },
    {
      id: "fragment",
      label: "Fragment",
      attributes: [
        { name: "kind", kind: "enum", values: SEQUENCE_FRAGMENT_KINDS, required: true },
        { name: "label", kind: "text", required: true, maxLength: 200 },
        { name: "branchLabel", kind: "text", maxLength: 200 },
      ],
    },
  ],
  portTypes: [],
  relationTypes: [
    {
      id: "message",
      label: "Message",
      direction: "directed",
      roles: [
        { role: "from", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["participant"] },
        { role: "to", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["participant"] },
      ],
      attributes: [
        { name: "label", kind: "text", required: true, maxLength: 200 },
        { name: "kind", kind: "enum", values: SEQUENCE_MESSAGE_KINDS, required: true },
        { name: "step", kind: "quantity", units: ["index"], integer: true, min: 0, required: true },
        { name: "activate", kind: "boolean" },
        { name: "fragment", kind: "reference", refKind: "entity" },
      ],
    },
  ],
  constraints: [],
  limits: {
    maxEntities: 500,
    maxRelations: 5000,
    maxEndpointsPerRelation: 2,
  },
  notes: [
    "Sequence diagram profile: authored time axis (message.step), activations and alt/loop frames.",
    "A message's optional `fragment` attribute names its frame; the frame itself carries no membership list.",
  ],
};
