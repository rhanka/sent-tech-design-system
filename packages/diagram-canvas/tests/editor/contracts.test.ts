import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  GENERIC2_PROFILE_ID,
  createDocument,
  createView,
  documentRef,
  entityRef,
  occurrenceRef,
  viewRef,
  type ProfileId,
} from "@sentropic/diagram-core";
import {
  EDITOR_ACTIONS,
  EDITOR_HISTORY_LIMIT,
  assertAuthorizedProfile,
  checkPackProfile,
  collectSubtreeOccurrences,
  planSubtreeMove,
  type EditorMoveIntent,
} from "../../src/editor/core/index.js";
import {
  createFakePack,
  createMemoryEditorStorage,
  createNestedFixture,
  createRecordingRenderer,
} from "./doubles.js";

describe("Stage 0 / C02: frozen editor & pack contracts", () => {
  it("allows a fake pack to express repeated member roles natively", () => {
    const fixture = createNestedFixture(GENERIC2_PROFILE_ID);
    const pack = createFakePack({ profile: GENERIC2_PROFILE_ID });
    const context = {
      document: fixture.project.document,
      views: fixture.project.views,
      activeViewId: fixture.binding.activeViewId,
      placements: fixture.project.placements,
      collapsed: [],
    };

    // 3 distinct endpoints all sharing role "member".
    expect(fixture.memberEnds).toHaveLength(3);
    expect(fixture.memberEnds.every((end) => end.role === "member")).toBe(true);

    const options = pack.relationKinds({ context, ends: fixture.memberEnds });
    const association = options.find((opt) => opt.relationType === "association");
    const link = options.find((opt) => opt.relationType === "link");

    expect(association?.legal).toBe(true);
    expect(association?.reasons).toEqual([]);
    expect(association?.roles).toEqual([{ role: "member", min: 2, max: 8, targets: ["entity"] }]);
    expect(link?.legal).toBe(false);
    expect(link?.reasons.length).toBeGreaterThan(0);

    // Duplicate occurrence inside repeated roles is refused with a typed reason.
    const dupEnds = [fixture.memberEnds[0]!, fixture.memberEnds[0]!];
    const dupAssoc = pack.relationKinds({ context, ends: dupEnds }).find((opt) => opt.relationType === "association");
    expect(dupAssoc?.legal).toBe(false);
    expect(dupAssoc?.reasons.some((r) => r.code === "duplicate-member")).toBe(true);
  });

  it("refuses to open when the pack or document profile is foreign", () => {
    const foreignProfile = "foreign@1" as ProfileId;
    const expectedPack = createFakePack({ profile: GENERIC2_PROFILE_ID });
    const wrongPack = createFakePack({ profile: ARCHIMATE2_PROFILE_ID });
    const doc = createDocument({ documentId: documentRef("d"), profileRefs: [GENERIC2_PROFILE_ID] });
    const foreignDoc = createDocument({ documentId: documentRef("d"), profileRefs: [foreignProfile] });
    const mixedDoc = createDocument({
      documentId: documentRef("d"),
      profileRefs: [GENERIC2_PROFILE_ID, ARCHIMATE2_PROFILE_ID],
    });

    expect(checkPackProfile({ authorizedProfile: GENERIC2_PROFILE_ID, document: doc, pack: expectedPack })).toBeUndefined();

    const mismatchPack = checkPackProfile({ authorizedProfile: GENERIC2_PROFILE_ID, document: doc, pack: wrongPack });
    expect(mismatchPack?.code).toBe("foreign-profile");
    expect(() =>
      assertAuthorizedProfile({ authorizedProfile: GENERIC2_PROFILE_ID, document: doc, pack: wrongPack }),
    ).toThrow(/foreign-profile/);

    const mismatchDoc = checkPackProfile({ authorizedProfile: GENERIC2_PROFILE_ID, document: foreignDoc, pack: expectedPack });
    expect(mismatchDoc?.code).toBe("foreign-profile");

    const mismatchMixed = checkPackProfile({ authorizedProfile: GENERIC2_PROFILE_ID, document: mixedDoc, pack: expectedPack });
    expect(mismatchMixed?.code).toBe("foreign-profile");
  });

  it("moves a grouping block's entire subtree by the same delta (owner requirement)", () => {
    const fixture = createNestedFixture(GENERIC2_PROFILE_ID);
    const view = fixture.project.views[fixture.binding.activeViewId]!;

    const subtree = collectSubtreeOccurrences(view, fixture.groupOcc);
    expect(subtree).toEqual([fixture.groupOcc, fixture.childOcc, fixture.grandchildOcc]);
    expect(subtree).not.toContain(fixture.siblingOcc);

    const delta = { x: 25, y: -10 };
    const plan = planSubtreeMove(view, fixture.groupOcc, delta);
    expect(plan).toHaveLength(3);
    for (const entry of plan) {
      expect(entry.to.x).toBe(entry.from.x + delta.x);
      expect(entry.to.y).toBe(entry.from.y + delta.y);
      expect(entry.to.width).toBe(entry.from.width);
      expect(entry.to.height).toBe(entry.from.height);
    }

    const intent: EditorMoveIntent = {
      kind: "move",
      viewId: fixture.binding.activeViewId,
      target: fixture.groupOcc,
      point: { x: 65, y: 30 },
      subtreePolicy: "move-subtree",
    };
    expect(intent.subtreePolicy).toBe("move-subtree");

    // Moving a missing root yields an empty plan, and non-finite deltas throw.
    expect(collectSubtreeOccurrences(view, occurrenceRef("missing"))).toEqual([]);
    expect(() => planSubtreeMove(view, fixture.groupOcc, { x: Number.NaN, y: 0 })).toThrow();
  });

  it("terminates cleanly if a malformed view has cyclic visual groups", () => {
    const docId = documentRef("cyclic");
    const vId = viewRef("cyclic-v");
    const a = occurrenceRef("occ-a");
    const b = occurrenceRef("occ-b");
    const cyclicView = {
      ...createView({ viewId: vId, semanticDocumentId: docId }),
      entityOccurrences: {
        [a]: { id: a, entity: entityRef("a"), geometry: { x: 0, y: 0, width: 100, height: 100 }, group: "gb" },
        [b]: { id: b, entity: entityRef("b"), geometry: { x: 10, y: 10, width: 80, height: 80 }, group: "ga" },
      },
      groups: {
        ga: { id: "ga", occurrence: a },
        gb: { id: "gb", occurrence: b },
      },
    };
    expect(collectSubtreeOccurrences(cyclicView, a)).toEqual([a, b]);
  });

  it("exposes no separate preview painter on packs and records viewer-compatible renderer calls", () => {
    const fixture = createNestedFixture();
    const pack = createFakePack();
    expect("previewPainter" in pack).toBe(false);
    expect("renderCardSvg" in pack).toBe(false);
    expect(EDITOR_HISTORY_LIMIT).toBe(40);
    expect(EDITOR_ACTIONS).toContain("retype");
    expect(EDITOR_ACTIONS).toContain("move");

    const projection = pack.projectScene({
      context: {
        document: fixture.project.document,
        views: fixture.project.views,
        activeViewId: fixture.binding.activeViewId,
        placements: fixture.project.placements,
        collapsed: [],
      },
      viewId: fixture.binding.activeViewId,
    });
    const renderer = createRecordingRenderer<{ tag: string }>();
    renderer.mount({ tag: "svg-slot" });
    renderer.update(projection, [fixture.groupOcc]);
    renderer.setCamera({ x: 12, y: -4, zoom: 1.5 }, 2);
    renderer.drawOverlay({ kind: "ghost", bounds: { x: 0, y: 0, width: 160, height: 72 }, label: "Card", valid: true });
    renderer.drawOverlay(null);
    renderer.dispose();

    expect(renderer.calls.map((c) => c.method)).toEqual([
      "mount",
      "update",
      "setCamera",
      "drawOverlay",
      "drawOverlay",
      "dispose",
    ]);
  });

  it("provides compare-and-swap memory storage with conflict and fault injection", async () => {
    const storage = createMemoryEditorStorage();
    expect(await storage.load()).toBeNull();
    expect(await storage.compareAndSwap(null, "v1")).toBe(true);
    expect(await storage.compareAndSwap(null, "stale")).toBe(false);
    expect(storage.peek()).toBe("v1");

    storage.failNextSave = true;
    await expect(storage.compareAndSwap("v1", "v2")).rejects.toThrow("simulated save failure");
    expect(storage.peek()).toBe("v1");

    storage.failNextLoad = true;
    await expect(storage.load()).rejects.toThrow("simulated load failure");
    expect(await storage.load()).toBe("v1");
  });
});
