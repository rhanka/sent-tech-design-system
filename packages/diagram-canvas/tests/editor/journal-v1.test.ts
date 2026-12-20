import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  GENERIC2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  pinOccurrence,
  text,
  viewRef,
  type Entity,
  type EntityOccurrence,
} from "@sentropic/diagram-core";
import {
  EDITOR_HISTORY_LIMIT,
  EDITOR_PROJECT_SCHEMA,
  computeEditorHead,
  openEditorJournal,
  type EditorProjectV1,
} from "../../src/editor/core/index.js";
import { createMemoryEditorStorage } from "./doubles.js";

function makeProject(): EditorProjectV1 {
  const docId = documentRef("journal-doc");
  const v1Id = viewRef("primary");
  const v2Id = viewRef("secondary");
  const eA = entityRef("ent-a");
  const eB = entityRef("ent-b");
  const occA1 = occurrenceRef("occ-a-1");
  const occB2 = occurrenceRef("occ-b-2");

  const entities: Record<string, Entity> = {
    [eA]: { id: eA, profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Primary Card") } },
    [eB]: { id: eB, profile: GENERIC2_PROFILE_ID, type: "node", attributes: { name: text("Secondary Card") } },
  };
  const v1Occs: Record<string, EntityOccurrence> = {
    [occA1]: { id: occA1, entity: eA, geometry: { x: 20, y: 20, width: 160, height: 72 } },
  };
  const v2Occs: Record<string, EntityOccurrence> = {
    [occB2]: { id: occB2, entity: eB, geometry: { x: 40, y: 60, width: 160, height: 72 } },
  };
  const view1 = { ...createView({ viewId: v1Id, semanticDocumentId: docId }), entityOccurrences: v1Occs };
  const view2 = { ...createView({ viewId: v2Id, semanticDocumentId: docId }), entityOccurrences: v2Occs };

  return {
    schema: EDITOR_PROJECT_SCHEMA,
    projectId: "proj-journal",
    profile: GENERIC2_PROFILE_ID,
    document: { ...createDocument({ documentId: docId, profileRefs: [GENERIC2_PROFILE_ID] }), entities, relations: {} },
    views: { [v1Id]: view1, [v2Id]: view2 },
    placements: {
      [v1Id]: createPlacement({ documentId: docId, viewId: v1Id, layoutMode: "manual" }),
      [v2Id]: createPlacement({ documentId: docId, viewId: v2Id, layoutMode: "manual" }),
    },
    presentations: {},
    folds: { [v1Id]: [], [v2Id]: [] },
  };
}

function movePrimary(project: EditorProjectV1, x: number): EditorProjectV1 {
  const v1Id = viewRef("primary");
  const occA1 = occurrenceRef("occ-a-1");
  const view = project.views[v1Id]!;
  const occ = view.entityOccurrences[occA1]!;
  const nextView = {
    ...view,
    entityOccurrences: {
      ...view.entityOccurrences,
      [occA1]: { ...occ, geometry: { ...occ.geometry, x } },
    },
  };
  return {
    ...project,
    views: { ...project.views, [v1Id]: nextView },
    placements: {
      ...project.placements,
      [v1Id]: pinOccurrence(project.placements[v1Id]!, nextView, occA1, x, occ.geometry.y),
    },
  };
}

function moveSecondary(project: EditorProjectV1, x: number): EditorProjectV1 {
  const v2Id = viewRef("secondary");
  const occB2 = occurrenceRef("occ-b-2");
  const view = project.views[v2Id]!;
  const occ = view.entityOccurrences[occB2]!;
  const nextView = {
    ...view,
    entityOccurrences: {
      ...view.entityOccurrences,
      [occB2]: { ...occ, geometry: { ...occ.geometry, x } },
    },
  };
  return {
    ...project,
    views: { ...project.views, [v2Id]: nextView },
    placements: {
      ...project.placements,
      [v2Id]: pinOccurrence(project.placements[v2Id]!, nextView, occB2, x, occ.geometry.y),
    },
  };
}

describe("C05: complete head digest and atomic journal writer", () => {
  it("refuses a save when a secondary view head is stale and preserves the winning writer", async () => {
    const initial = makeProject();
    const storage = createMemoryEditorStorage();

    const writerA = await openEditorJournal({
      storage,
      initialProject: initial,
      authorizedProfile: GENERIC2_PROFILE_ID,
      packVersion: "r7/1",
    });
    const writerB = await openEditorJournal({
      storage,
      initialProject: initial,
      authorizedProfile: GENERIC2_PROFILE_ID,
      packVersion: "r7/1",
    });

    const headA = writerA.head();
    const headB = writerB.head();
    expect(Object.keys(headA.viewHeads).sort()).toEqual(["view:primary", "view:secondary"]);
    expect(headA).toEqual(headB);

    // Secondary view changes via writerA (primary view is untouched).
    const secondaryCandidate = moveSecondary(initial, 140);
    const won = await writerA.commit({
      opId: "move-sec-1",
      kind: "gesture",
      expectedHead: headA,
      candidate: secondaryCandidate,
      intents: [],
    });
    expect(won.status).toBe("accepted");
    expect(storage.writes).toBe(1);
    const winningBytes = storage.peek();
    expect(writerA.head().sequence).toBe(headA.sequence + 1);
    expect(writerA.head().projectDigest).not.toBe(headA.projectDigest);
    expect(writerA.head().viewHeads["view:primary"]).toBe(headA.viewHeads["view:primary"]);
    expect(writerA.head().viewHeads["view:secondary"]).not.toBe(headA.viewHeads["view:secondary"]);

    // writerB tries to save using a head whose secondary viewDigest is stale.
    const primaryCandidate = movePrimary(initial, 90);
    const stale = await writerB.commit({
      opId: "move-pri-stale",
      kind: "gesture",
      expectedHead: headB,
      candidate: primaryCandidate,
      intents: [],
    });
    expect(stale.status).toBe("conflict");
    expect(storage.peek()).toBe(winningBytes);
    // writerB reloaded the winning state automatically after CAS returned false.
    expect(writerB.head()).toEqual(writerA.head());
    const writesAfterConflict = storage.writes;

    // Even if someone spoofs projectDigest with the latest value while passing a stale secondary viewHead,
    // it MUST refuse before calling storage at all.
    const spoofedHead = {
      ...writerA.head(),
      viewHeads: {
        ...writerA.head().viewHeads,
        "view:secondary": headB.viewHeads["view:secondary"]!,
      },
    };
    const spoofed = await writerA.commit({
      opId: "move-spoofed",
      kind: "gesture",
      expectedHead: spoofedHead,
      candidate: primaryCandidate,
      intents: [],
    });
    expect(spoofed.status).toBe("conflict");
    expect(storage.peek()).toBe(winningBytes);
    expect(storage.writes).toBe(writesAfterConflict);
  });

  it("changes head digest when packVersion, folds, or presentations change", () => {
    const project = makeProject();
    const base = computeEditorHead(project, 0, "r7/1");
    const otherPack = computeEditorHead(project, 0, "r7/2");
    const folded = computeEditorHead(
      { ...project, folds: { ...project.folds, [viewRef("secondary")]: [occurrenceRef("occ-b-2")] } },
      0,
      "r7/1",
    );
    expect(otherPack.projectDigest).not.toBe(base.projectDigest);
    expect(folded.viewHeads["view:secondary"]).not.toBe(base.viewHeads["view:secondary"]);
    expect(folded.projectDigest).not.toBe(base.projectDigest);
  });

  it("replays accepted opId idempotently, rejects invalid candidate with zero writes, and recovers CAS conflict", async () => {
    const initial = makeProject();
    const storage = createMemoryEditorStorage();
    const writer = await openEditorJournal({
      storage,
      initialProject: initial,
      authorizedProfile: GENERIC2_PROFILE_ID,
      packVersion: "r7/1",
    });

    const baseHead = writer.head();
    const cand = movePrimary(initial, 64);
    const first = await writer.commit({
      opId: "op-1",
      kind: "gesture",
      expectedHead: baseHead,
      candidate: cand,
      intents: [],
    });
    expect(first.status).toBe("accepted");
    const saved = storage.peek();
    const writesAfterFirst = storage.writes;

    // Replaying exact same opId & payload returns the original receipt with zero new writes.
    const replay = await writer.commit({
      opId: "op-1",
      kind: "gesture",
      expectedHead: baseHead,
      candidate: cand,
      intents: [],
    });
    expect(replay).toEqual(first);
    expect(storage.writes).toBe(writesAfterFirst);

    // Reusing opId with different candidate refuses with zero writes.
    const reused = await writer.commit({
      opId: "op-1",
      kind: "gesture",
      expectedHead: writer.head(),
      candidate: movePrimary(initial, 128),
      intents: [],
    });
    expect(reused.status).toBe("refused");
    expect(storage.peek()).toBe(saved);
    expect(storage.writes).toBe(writesAfterFirst);

    // Invalid candidate (foreign profile) refuses with zero writes and leaves history unchanged.
    const badCand: EditorProjectV1 = { ...cand, profile: ARCHIMATE2_PROFILE_ID };
    const invalid = await writer.commit({
      opId: "op-invalid",
      kind: "gesture",
      expectedHead: writer.head(),
      candidate: badCand,
      intents: [],
    });
    expect(invalid.status).toBe("refused");
    expect(writer.history()).toHaveLength(1);
    expect(storage.peek()).toBe(saved);
    expect(storage.writes).toBe(writesAfterFirst);

    // Competing writer wins via CAS while a second writer was still on the old head.
    const writer2 = await openEditorJournal({
      storage,
      initialProject: initial,
      authorizedProfile: GENERIC2_PROFILE_ID,
      packVersion: "r7/1",
    });
    const headBeforeRace = writer.head();
    const win2 = await writer2.commit({
      opId: "op-winner",
      kind: "gesture",
      expectedHead: headBeforeRace,
      candidate: moveSecondary(writer2.snapshot().project, 200),
      intents: [],
    });
    expect(win2.status).toBe("accepted");
    const winnerBytes = storage.peek();

    const lost = await writer.commit({
      opId: "op-loser",
      kind: "gesture",
      expectedHead: headBeforeRace,
      candidate: movePrimary(writer.snapshot().project, 222),
      intents: [],
    });
    expect(lost.status).toBe("conflict");
    expect(storage.peek()).toBe(winnerBytes);
    // Loser reloaded the winning state automatically.
    expect(writer.head()).toEqual(writer2.head());
  });

  // 43 sequential digest-computing commits: exceeds the 10 s default under
  // CI load (measured ~20 s wall on a loaded runner). Assertions unchanged.
  it("bounds undo history to EDITOR_HISTORY_LIMIT (40) and preserves storage on CAS throw", { timeout: 60_000 }, async () => {
    const initial = makeProject();
    const storage = createMemoryEditorStorage();
    const writer = await openEditorJournal({
      storage,
      initialProject: initial,
      authorizedProfile: GENERIC2_PROFILE_ID,
      packVersion: "r7/1",
    });
    for (let i = 1; i <= EDITOR_HISTORY_LIMIT + 3; i += 1) {
      const res = await writer.commit({
        opId: `step-${i}`,
        kind: "gesture",
        expectedHead: writer.head(),
        candidate: movePrimary(writer.snapshot().project, 20 + i),
        intents: [],
      });
      expect(res.status).toBe("accepted");
    }
    expect(writer.history()).toHaveLength(EDITOR_HISTORY_LIMIT + 3);
    expect(writer.snapshot().canUndo).toBe(true);

    const beforeFault = storage.peek();
    const headBeforeFault = writer.head();
    storage.failNextSave = true;
    const faulted = await writer.commit({
      opId: "step-fault",
      kind: "gesture",
      expectedHead: headBeforeFault,
      candidate: movePrimary(writer.snapshot().project, 500),
      intents: [],
    });
    expect(faulted.status).toBe("refused");
    expect(storage.peek()).toBe(beforeFault);
    expect(writer.head()).toEqual(headBeforeFault);

    const reopened = await openEditorJournal({
      storage,
      initialProject: initial,
      authorizedProfile: GENERIC2_PROFILE_ID,
      packVersion: "r7/1",
    });
    expect(reopened.head()).toEqual(headBeforeFault);
    expect(reopened.undoDepth()).toBe(EDITOR_HISTORY_LIMIT);
  });
});
