import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { SemanticDocument } from "../src/document.js";
import {
  createPlacement,
  parsePlacement,
  pinOccurrence,
  unpinOccurrence,
  verifyPlacementLocks,
} from "../src/diagram-placement.js";
import {
  advanceViewHead,
  createBootstrapIdentity,
  createViewHead,
} from "../src/project-view-manifest.js";
import type { EntityRef, OccurrenceRef, RelationRef, ViewRef } from "../src/refs.js";
import type { ViewDocument } from "../src/view.js";
import { sha256Hex } from "../src/sha256.js";

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..", "fixtures", "archimate-m1");
const valid = JSON.parse(readFileSync(join(dir, "valid.json"), "utf8")) as { document: SemanticDocument };
const document = valid.document;

function retainedView(): ViewDocument {
  return {
    viewId: "view:scheduling-exposure" as ViewRef,
    semanticDocumentId: document.documentId,
    revision: document.revision,
    entityOccurrences: {
      "occurrence:scope": {
        id: "occurrence:scope" as OccurrenceRef,
        entity: "entity:scope" as EntityRef,
        geometry: { x: 80, y: 60, width: 560, height: 320 },
      },
      "occurrence:clerk": {
        id: "occurrence:clerk" as OccurrenceRef,
        entity: "entity:clerk" as EntityRef,
        geometry: { x: 120, y: 120, width: 200, height: 120 },
        group: "group:scope",
      },
      "occurrence:handling": {
        id: "occurrence:handling" as OccurrenceRef,
        entity: "entity:handling" as EntityRef,
        geometry: { x: 400, y: 120, width: 200, height: 120 },
      },
      "occurrence:roster-east": {
        id: "occurrence:roster-east" as OccurrenceRef,
        entity: "entity:roster" as EntityRef,
        geometry: { x: 640, y: 160, width: 200, height: 120 },
      },
    },
    relationOccurrences: {
      "occurrence:usage": {
        id: "occurrence:usage" as OccurrenceRef,
        relation: "relation:usage" as RelationRef,
        endpoints: [
          { role: "source", occurrence: "occurrence:handling" as OccurrenceRef },
          { role: "target", occurrence: "occurrence:roster-east" as OccurrenceRef },
        ],
      },
    },
    portOccurrences: {},
    groups: {
      "group:scope": {
        id: "group:scope",
        label: "Scope",
        occurrence: "occurrence:scope" as OccurrenceRef,
      },
    },
    filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 } },
  };
}

describe("diagram placement and view head (M1.2)", () => {
  it("round trips optional positive dimensions and rejects invalid sizes", () => {
    const view = retainedView();
    const placement = createPlacement({ documentId: document.documentId, viewId: view.viewId });
    const id = "occurrence:scope" as OccurrenceRef;
    const pinned = pinOccurrence(placement, view, id, 20, -30, { w: 460, h: 204.5 });
    expect(parsePlacement(JSON.stringify(pinned)).locks[id]).toEqual({ occurrence: id, x: 20, y: -30, w: 460, h: 204.5 });
    expect(() => pinOccurrence(pinned, view, id, 0, 0, { h: -1 })).toThrow(/positive/);
    expect(() => pinOccurrence(pinned, view, id, 0, 0, { w: Infinity })).toThrow(/finite/);
  });

  it("retains lock coordinates in the view and round-trips through JSON", () => {
    const view = retainedView();
    const pinned = pinOccurrence(
      createPlacement({ documentId: document.documentId, viewId: view.viewId }),
      view,
      "occurrence:roster-east" as OccurrenceRef,
      640,
      160,
    );
    expect(pinned.locks["occurrence:roster-east"]).toMatchObject({ x: 640, y: 160 });
    expect(verifyPlacementLocks(pinned, view)).toEqual([]);
    const revived = parsePlacement(JSON.stringify(pinned));
    expect(revived.locks["occurrence:roster-east"]).toMatchObject({ x: 640, y: 160 });
    expect(unpinOccurrence(pinned, "occurrence:roster-east" as OccurrenceRef).locks).toEqual({});
  });

  it("rejects a lock in another view and on a missing occurrence", () => {
    const view = retainedView();
    const placement = createPlacement({ documentId: document.documentId, viewId: view.viewId });
    expect(() =>
      pinOccurrence(placement, view, "occurrence:ghost" as OccurrenceRef, 0, 0),
    ).toThrow(/unknown occurrence/);
    const foreign = { ...view, viewId: "view:other" as ViewRef };
    expect(() =>
      pinOccurrence(placement, foreign, "occurrence:clerk" as OccurrenceRef, 0, 0),
    ).toThrow(/another view/);
  });

  it("advances the head on a DS-only move and refuses a stale base", () => {
    const view = retainedView();
    const bootstrap = createBootstrapIdentity({ documentId: document.documentId, viewId: view.viewId });
    const placement = pinOccurrence(
      createPlacement({ documentId: document.documentId, viewId: view.viewId }),
      view,
      "occurrence:roster-east" as OccurrenceRef,
      640,
      160,
    );
    const head = createViewHead({ bootstrap, view, placement });
    expect(head.sequence).toBe(0);
    const moved = {
      ...view,
      entityOccurrences: {
        ...view.entityOccurrences,
        "occurrence:clerk": {
          id: "occurrence:clerk" as OccurrenceRef,
          entity: "entity:clerk" as EntityRef,
          geometry: { x: 140, y: 130, width: 200, height: 120 },
          group: "group:scope",
        },
      },
    };
    const { head: next } = advanceViewHead({
      current: head,
      expectedDigest: sha256Hex(JSON.stringify(head)),
      view: moved,
      placement,
    });
    expect(next.sequence).toBe(1);
    expect(next.bootstrapDigest).toBe(head.bootstrapDigest);
    expect(() =>
      advanceViewHead({ current: head, expectedDigest: "stale", view: moved, placement }),
    ).toThrow(/stale base/);
  });
});
