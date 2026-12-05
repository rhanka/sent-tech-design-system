// The live `sequence@1` scene the docs family page mounts.
//
// It is authored with the typed `@sentropic/diagram-core` helpers rather than
// pasted JSON, so a schema or vocabulary change breaks the type check instead
// of shipping a page that silently stops painting. The document is the neutral
// « order intake » example of `docs/diagram-library/SEQUENCE.md`: no client
// content, no token, and a drawing that fits a single column at reading size.

import {
  boolean,
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  quantity,
  reference,
  relationRef,
  SEQUENCE_PROFILE_ID,
  text,
  type SemanticDocument
} from "@sentropic/diagram-core";

interface Participant {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly kind: string;
}

interface Message {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly kind: "sync" | "async" | "return" | "self";
  readonly activate?: boolean;
  readonly fragment?: string;
}

interface Fragment {
  readonly id: string;
  readonly kind: "alt" | "loop" | "opt" | "par";
  readonly label: string;
}

/** Left to right, in the order the page names them. */
export const sequenceParticipants: readonly Participant[] = [
  { id: "client", name: "Client", subtitle: "web console", kind: "actor" },
  { id: "gateway", name: "Order gateway", subtitle: "stateless API", kind: "service" },
  { id: "store", name: "Stock store", subtitle: "reservation ledger", kind: "store" }
];

export const sequenceFragments: readonly Fragment[] = [
  { id: "stock", kind: "alt", label: "stock available" }
];

/** The authored time axis: `step` is the row, never the declaration order. */
export const sequenceMessages: readonly Message[] = [
  { id: "call", from: "client", to: "gateway", label: "POST /orders", kind: "sync", activate: true },
  { id: "reserve", from: "gateway", to: "store", label: "reserve stock", kind: "sync", fragment: "stock" },
  { id: "notify", from: "gateway", to: "store", label: "notify warehouse", kind: "async", fragment: "stock" },
  { id: "reserved", from: "store", to: "gateway", label: "reserved", kind: "return", fragment: "stock" },
  { id: "accepted", from: "gateway", to: "client", label: "202 Accepted", kind: "return" },
  { id: "retry", from: "gateway", to: "gateway", label: "retry settlement", kind: "self" }
];

function buildSequenceDocument(): SemanticDocument {
  const base = createDocument({
    documentId: documentRef("docs-sequence-order-intake"),
    profileRefs: [SEQUENCE_PROFILE_ID]
  });

  const entities: Record<string, SemanticDocument["entities"][string]> = {};
  sequenceParticipants.forEach((participant, order) => {
    entities[`entity:${participant.id}`] = {
      id: entityRef(participant.id),
      profile: SEQUENCE_PROFILE_ID,
      type: "participant",
      attributes: {
        name: text(participant.name),
        subtitle: text(participant.subtitle),
        kind: enumeration(participant.kind),
        order: quantity(order, "index")
      }
    };
  });
  for (const fragment of sequenceFragments) {
    entities[`entity:${fragment.id}`] = {
      id: entityRef(fragment.id),
      profile: SEQUENCE_PROFILE_ID,
      type: "fragment",
      attributes: { kind: enumeration(fragment.kind), label: text(fragment.label) }
    };
  }

  const relations: Record<string, SemanticDocument["relations"][string]> = {};
  sequenceMessages.forEach((message, step) => {
    relations[`relation:${message.id}`] = {
      id: relationRef(message.id),
      profile: SEQUENCE_PROFILE_ID,
      type: "message",
      endpoints: [
        { role: "from", target: entityRef(message.from) },
        { role: "to", target: entityRef(message.to) }
      ],
      attributes: {
        label: text(message.label),
        kind: enumeration(message.kind),
        step: quantity(step, "index"),
        ...(message.activate === true ? { activate: boolean(true) } : {}),
        ...(message.fragment === undefined ? {} : { fragment: reference(entityRef(message.fragment)) })
      }
    };
  });

  return { ...base, entities, relations };
}

export const sequenceDocument: SemanticDocument = buildSequenceDocument();

/**
 * The figure requires a typed synthesis presentation. A sequence document has
 * no cards, zones or connector accents to project — the matrix is geometry —
 * so the page passes the empty v2 presentation pinned to the shipped contract.
 */
export const sequencePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: []
} as const;

/** The label row the figure paints, kept in one place for the page and its test. */
export const sequenceReading = sequenceMessages.map((message, step) => ({
  step,
  from: sequenceParticipants.find((participant) => participant.id === message.from)?.name ?? message.from,
  to: sequenceParticipants.find((participant) => participant.id === message.to)?.name ?? message.to,
  kind: message.kind,
  label: message.label,
  fragment: message.fragment === undefined ? null : sequenceFragments.find((fragment) => fragment.id === message.fragment)?.label ?? message.fragment
}));
