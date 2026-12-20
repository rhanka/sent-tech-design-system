import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  GENERIC2_PROFILE_ID,
  createDocument,
  createPlacement,
  createView,
  documentRef,
  entityRef,
  enumeration,
  occurrenceRef,
  pinOccurrence,
  relationRef,
  text,
  viewRef,
  type ProfileId,
} from "@sentropic/diagram-core";
import {
  layoutAuthoredView,
  validateAuthoredPlacement,
} from "../../src/editor/scene/index.js";

const measureLines = (value: string, maxWidth: number) => {
  const lineHeight = 16;
  const charWidth = 7;
  const capacity = Math.max(1, Math.floor(maxWidth / charWidth));
  const count = Math.max(1, Math.ceil(value.length / capacity));
  return {
    lines: Array.from({ length: count }, (_, i) => value.slice(i * capacity, (i + 1) * capacity)),
    width: Math.min(value.length * charWidth, maxWidth),
    height: count * lineHeight,
    lineHeight,
  };
};

function repeatedDrawingFixture(profile: ProfileId) {
  const docId = documentRef(`authored-${profile.replace("@", "-")}`);
  const vId = viewRef("main");
  const eA = entityRef("shared-actor");
  const eB = entityRef("target-role");
  const rel = relationRef("rel-1");
  const occA1 = occurrenceRef("occ-a-1");
  const occA2 = occurrenceRef("occ-a-2");
  const occB = occurrenceRef("occ-b");
  const occRel = occurrenceRef("occ-rel-1");

  const typeA = profile === ARCHIMATE2_PROFILE_ID ? "business-actor" : "node";
  const typeB = profile === ARCHIMATE2_PROFILE_ID ? "business-role" : "node";
  const relType = profile === ARCHIMATE2_PROFILE_ID ? "assignment" : "link";

  const attrs = (name: string) =>
    profile === ARCHIMATE2_PROFILE_ID
      ? { name: text(name), layer: enumeration("business") }
      : { name: text(name) };

  const document = {
    ...createDocument({ documentId: docId, profileRefs: [profile] }),
    entities: {
      [eA]: { id: eA, profile, type: typeA, attributes: attrs("Shared Actor") },
      [eB]: { id: eB, profile, type: typeB, attributes: attrs("Target Role") },
    },
    relations: {
      [rel]: {
        id: rel,
        profile,
        type: relType,
        endpoints: [
          { role: "source", target: eA },
          { role: "target", target: eB },
        ],
        attributes: {},
      },
    },
  };

  const view = {
    ...createView({ viewId: vId, semanticDocumentId: docId }),
    entityOccurrences: {
      [occA1]: { id: occA1, entity: eA, geometry: { x: 40, y: 40, width: 160, height: 72 } },
      [occA2]: { id: occA2, entity: eA, geometry: { x: 420, y: 200, width: 180, height: 80 } },
      [occB]: { id: occB, entity: eB, geometry: { x: 420, y: 40, width: 160, height: 72 } },
    },
    relationOccurrences: {
      [occRel]: {
        id: occRel,
        relation: rel,
        endpoints: [
          { role: "source", occurrence: occA1 },
          { role: "target", occurrence: occB },
        ],
      },
    },
  };

  const basePlacement = pinOccurrence(
    createPlacement({ documentId: docId, viewId: vId, layoutMode: "manual" }),
    view,
    occA2,
    420,
    200,
    { w: 192, h: 88 },
  );
  // Ensure size overrides are present even when resolved against an older pre-#484 diagram-core symlink.
  const placement = {
    ...basePlacement,
    locks: {
      ...basePlacement.locks,
      [occA2]: { occurrence: occA2, x: 420, y: 200, w: 192, h: 88 },
    },
  };

  return { document, view, placement, occA1, occA2, occB, occRel };
}

describe("G01: wrapped #484 authored fixed layout", () => {
  it("keeps repeated occurrences independent and preserves exact boxes across phone resize for archimate@2 and generic@2", () => {
    for (const profile of [ARCHIMATE2_PROFILE_ID, GENERIC2_PROFILE_ID] as const) {
      const f = repeatedDrawingFixture(profile);

      const desktop = layoutAuthoredView({
        document: f.document,
        view: f.view,
        placement: f.placement,
        targetWidth: 1280,
        measureLines,
      });
      expect(desktop.ok, desktop.ok ? "" : JSON.stringify(desktop.reasons)).toBe(true);
      if (!desktop.ok) continue;

      const phone = layoutAuthoredView({
        document: f.document,
        view: f.view,
        placement: f.placement,
        targetWidth: 320,
        measureLines,
      });
      expect(phone.ok, phone.ok ? "" : JSON.stringify(phone.reasons)).toBe(true);
      if (!phone.ok) continue;

      // Repeated drawings of the same entity must have distinct rectangles and stay fixed on phone width.
      const rectA1 = phone.rects.get(f.occA1)!;
      const rectA2 = phone.rects.get(f.occA2)!;
      expect(rectA1).toEqual({ x: 40, y: 40, width: 160, height: 72 });
      expect(rectA2).toEqual({ x: 420, y: 200, width: 192, height: 88 });
      expect(phone.layout.status).toBe("laid-out");
      expect(desktop.layout.status).toBe("laid-out");
      expect(phone.layout.view.entityOccurrences[f.occA1]!.geometry).toEqual(rectA1);
      expect(phone.layout.view.entityOccurrences[f.occA2]!.geometry).toEqual(rectA2);
      expect(phone.layout.view.entityOccurrences[f.occA1]!.geometry).toEqual(
        desktop.layout.view.entityOccurrences[f.occA1]!.geometry,
      );
      expect(phone.layout.view.entityOccurrences[f.occA2]!.geometry).toEqual(
        desktop.layout.view.entityOccurrences[f.occA2]!.geometry,
      );
    }
  });

  it("refuses foreign placements, composition grids, and unsupported profiles", () => {
    const f = repeatedDrawingFixture(GENERIC2_PROFILE_ID);

    // Foreign viewId.
    const wrongView = createPlacement({
      documentId: f.document.documentId,
      viewId: viewRef("other-view"),
      layoutMode: "manual",
    });
    expect(
      validateAuthoredPlacement({ document: f.document, view: f.view, placement: wrongView }).ok,
    ).toBe(false);

    // Foreign lock referencing missing occurrence.
    const foreignLock = {
      ...f.placement,
      locks: {
        ...f.placement.locks,
        [occurrenceRef("ghost-occ")]: { occurrence: occurrenceRef("ghost-occ"), x: 0, y: 0 },
      },
    };
    const badLock = validateAuthoredPlacement({ document: f.document, view: f.view, placement: foreignLock });
    expect(badLock.ok).toBe(false);
    if (!badLock.ok) {
      expect(badLock.reasons.some((r) => r.code === "foreign-placement")).toBe(true);
    }

    // Composition grid alongside authored placement.
    const withComposition = validateAuthoredPlacement({
      document: f.document,
      view: f.view,
      placement: f.placement,
      hasComposition: true,
    });
    expect(withComposition.ok).toBe(false);
    if (!withComposition.ok) {
      expect(withComposition.reasons.some((r) => r.code === "composition-grid-unsupported")).toBe(true);
    }

    // Unsupported profile (sequence@1).
    const seqDoc = createDocument({ documentId: documentRef("seq"), profileRefs: ["sequence@1" as ProfileId] });
    const seqView = createView({ viewId: viewRef("main"), semanticDocumentId: seqDoc.documentId });
    const seqPlacement = createPlacement({ documentId: seqDoc.documentId, viewId: seqView.viewId, layoutMode: "manual" });
    const seqRes = validateAuthoredPlacement({ document: seqDoc, view: seqView, placement: seqPlacement });
    expect(seqRes.ok).toBe(false);
    if (!seqRes.ok) {
      expect(seqRes.reasons.some((r) => r.code === "unsupported-profile")).toBe(true);
    }
  });
});
