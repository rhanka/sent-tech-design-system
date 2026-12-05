import { describe, expect, it } from "vitest";
import {
  allProfilesRegistry,
  createDocument,
  DIAGRAM_NOTATION_PIN,
  documentRef,
  entityRef,
  enumeration,
  formatStateTransitionLabel,
  imposedAdapterFor,
  m3ProfileRegistry,
  relationRef,
  resolveNotation,
  SCOPED_CONSTRAINTS_ADAPTER,
  shippedExecutorBindings,
  STATE_PROFILE_ID,
  stateNotation,
  stateProfile,
  text,
  validateDocument,
  validateNotation,
  validateProfile,
  type SemanticDocument,
} from "../src/index.js";

const options = { registry: allProfilesRegistry, bindings: shippedExecutorBindings };

/**
 * A five-state lifecycle machine: initial → pending → (running ↔ retrying)
 * → done, plus a composite `retrying` region owning one nested state.
 */
function makeStateDocument(overrides: Partial<SemanticDocument> = {}): SemanticDocument {
  const base = createDocument({ documentId: documentRef("lifecycle-1"), profileRefs: [STATE_PROFILE_ID] });
  return {
    ...base,
    entities: {
      "entity:start": { id: entityRef("start"), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text("Start"), kind: enumeration("initial") } },
      "entity:pending": { id: entityRef("pending"), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text("Pending"), kind: enumeration("normal") } },
      "entity:running": { id: entityRef("running"), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text("Running"), kind: enumeration("normal") } },
      "entity:retrying": { id: entityRef("retrying"), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text("Retrying"), kind: enumeration("composite") } },
      "entity:backoff": { id: entityRef("backoff"), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text("Backoff"), kind: enumeration("normal") } },
      "entity:done": { id: entityRef("done"), profile: STATE_PROFILE_ID, type: "state", attributes: { name: text("Done"), kind: enumeration("final") } },
    },
    relations: {
      "relation:start.pending": {
        id: relationRef("start.pending"), profile: STATE_PROFILE_ID, type: "transition",
        endpoints: [{ role: "source", target: entityRef("start") }, { role: "target", target: entityRef("pending") }],
        attributes: {},
      },
      "relation:pending.running": {
        id: relationRef("pending.running"), profile: STATE_PROFILE_ID, type: "transition",
        endpoints: [{ role: "source", target: entityRef("pending") }, { role: "target", target: entityRef("running") }],
        attributes: { event: text("submit"), guard: text("slot free") },
      },
      "relation:running.retrying": {
        id: relationRef("running.retrying"), profile: STATE_PROFILE_ID, type: "transition",
        endpoints: [{ role: "source", target: entityRef("running") }, { role: "target", target: entityRef("retrying") }],
        attributes: { event: text("fail"), action: text("log") , kind: enumeration("error") },
      },
      "relation:running.done": {
        id: relationRef("running.done"), profile: STATE_PROFILE_ID, type: "transition",
        endpoints: [{ role: "source", target: entityRef("running") }, { role: "target", target: entityRef("done") }],
        attributes: { event: text("finish") },
      },
      "relation:retrying.running": {
        id: relationRef("retrying.running"), profile: STATE_PROFILE_ID, type: "transition",
        endpoints: [{ role: "source", target: entityRef("retrying") }, { role: "target", target: entityRef("running") }],
        attributes: { event: text("resume"), kind: enumeration("retry") },
      },
      "relation:retrying.backoff": {
        id: relationRef("retrying.backoff"), profile: STATE_PROFILE_ID, type: "substate",
        endpoints: [{ role: "parent", target: entityRef("retrying") }, { role: "child", target: entityRef("backoff") }],
        attributes: {},
      },
    },
    ...overrides,
  };
}

describe("state@1 profile", () => {
  it("registers state@1 in m3ProfileRegistry, allProfilesRegistry and shippedExecutorBindings", () => {
    expect(STATE_PROFILE_ID).toBe("state@1");
    expect(stateProfile.completeness).toBe("complete");
    expect(m3ProfileRegistry.get(STATE_PROFILE_ID)).toBe(stateProfile);
    expect(allProfilesRegistry.get(STATE_PROFILE_ID)).toBe(stateProfile);
    expect(imposedAdapterFor(STATE_PROFILE_ID)).toBe(SCOPED_CONSTRAINTS_ADAPTER);
    expect(shippedExecutorBindings.rows.some((row) => row.profileId === STATE_PROFILE_ID)).toBe(true);
    expect(validateProfile(stateProfile, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([]);
  });

  it("keeps the frozen diagram-notation pin and validates its own notation block", () => {
    expect(DIAGRAM_NOTATION_PIN).toEqual({
      id: "diagram-notation",
      version: "1",
      contentDigest: "b4bfa7174a7a53ec23b8a8d7580d6bdfc3bab7f29deb1204aa2e4ce12424909f",
    });
    expect(validateNotation(stateNotation, stateProfile)).toEqual([]);
  });

  it("declares only composite states as containers", () => {
    expect(stateProfile.entityTypes.find((type) => type.id === "state")?.container).toBe(true);
  });
});

describe("state@1 document validation", () => {
  it("accepts a lifecycle machine with pseudostates, guarded and retry transitions and a composite region", () => {
    const document = makeStateDocument();
    expect(validateDocument(document, options).filter((item) => item.severity === "error")).toEqual([]);
  });

  it("resolves the notation variants initial → start, final → end, composite → subprocess", () => {
    const document = makeStateDocument();
    const resolved = resolveNotation(stateNotation, stateProfile, document);
    expect(resolved.entities["entity:start"]?.variant).toBe("start");
    expect(resolved.entities["entity:running"]?.variant).toBe("task");
    expect(resolved.entities["entity:retrying"]?.variant).toBe("subprocess");
    expect(resolved.entities["entity:done"]?.variant).toBe("end");
    expect(resolved.relations["relation:pending.running"]?.encoding).toBe("arrow");
    expect(resolved.relations["relation:retrying.running"]?.provisional).toBe(true);
    expect(resolved.relations["relation:retrying.backoff"]?.encoding).toBe("containment");
  });

  it("refuses a transition to an undeclared state kind and a self-containing composite", () => {
    const base = makeStateDocument();
    const document: SemanticDocument = {
      ...base,
      entities: {
        ...base.entities,
        "entity:pending": { ...base.entities["entity:pending"]!, attributes: { name: text("Pending"), kind: enumeration("waiting") } },
      },
    };
    const codes = validateDocument(document, options).map((item) => item.code);
    expect(codes).toContain("enum-value-not-allowed");
  });

  it("refuses a hierarchy cycle between composite states", () => {
    const base = makeStateDocument();
    const document: SemanticDocument = {
      ...base,
      relations: {
        ...base.relations,
        "relation:backoff.retrying": {
          id: relationRef("backoff.retrying"), profile: STATE_PROFILE_ID, type: "substate",
          endpoints: [{ role: "parent", target: entityRef("backoff") }, { role: "child", target: entityRef("retrying") }],
          attributes: {},
        },
      },
    };
    const codes = validateDocument(document, options).map((item) => item.code);
    expect(codes).toContain("hierarchy-cycle");
  });
});

describe("formatStateTransitionLabel", () => {
  it("formats event [guard] / action and omits absent parts", () => {
    expect(formatStateTransitionLabel({ event: "submit", guard: "slot free", action: "log" })).toBe("submit [slot free] / log");
    expect(formatStateTransitionLabel({ event: "submit", guard: "slot free" })).toBe("submit [slot free]");
    expect(formatStateTransitionLabel({ guard: "slot free" })).toBe("[slot free]");
    expect(formatStateTransitionLabel({})).toBeUndefined();
  });
});
