import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { SemanticDocument } from "../src/document.js";
import {
  createPlacement,
  pinOccurrence,
  placementFromJson,
  unpinOccurrence,
  verifyPlacementLocks,
} from "../src/diagram-placement.js";
import {
  advanceViewHead,
  createBootstrapIdentity,
  createViewHead,
} from "../src/project-view-manifest.js";
import type { ViewDocument } from "../src/view.js";
import { sha256Hex } from "../src/sha256.js";

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..", "fixtures", "archimate-m1");
const valid = JSON.parse(readFileSync(join(dir, "valid.json"), "utf8")) as { document: SemanticDocument };
const document = valid.document;

function retainedView(): ViewDocument {
  return {
    viewId: "view:scheduling-exposure",
    semanticDocumentId: document.documentId,
    revision: document.revision,
    entityOccurrences: {
      "occurrence:schedule-group": {
        id: "occurrence:schedule-group",
        entity: "entity:schedule-group",
        geometry: { x: 80, y: 60, width: 560, height: 320 },
      },
      "occurrence:planner": {
        id: "occurrence:planner",
        entity: "entity:planner",
        geometry: { x: 120, y: 120, width: 200, height: 120 },
        group: "group:schedule",
      },
      "occurrence:calendar-east": {
        id: "occurrence:calendar-east",
        entity: "entity:calendar",
        geometry: { x: 640, y: 160, width: 200, height: 120 },
      },
    },
    relationOccurrences: {
      "occurrence:planner-calendar": {
        id: "occurrence:planner-calendar",
        relation: "relation:planner-calendar",
        endpoints: [
          { role: "source", occurrence: "occurrence:planner" },
          { role: "target", occurrence: "occurrence:calendar-east" },
        ],
      },
    },
    portOccurrences: {},
    groups: {
      "group:schedule": { id: "group:schedule", label: "Scheduling", occurrence: "occurrence:schedule-group" },
    },
    filters: [],
    presentation: { camera: { x: 0, y: 0, zoom: 1 } },
  };
}

describe("diagram placement and view head (M1.2)", () => {
  it("retains lock coordinates in the view and round-trips through JSON", () => {
    const view = retainedView();
    const pinned = pinOccurrence(
      createPlacement({ documentId: document.documentId, viewId: view.viewId }),
      view,
      "occurrence:calendar-east",
      640,
      160,
    );
    expect(pinned.locks["occurrence:calendar-east"]).toMatchObject({ x: 640, y: 160 });
    expect(verifyPlacementLocks(pinned, view)).toEqual([]);
    const revived = placementFromJson(JSON.stringify(pinned));
    expect(revived.locks["occurrence:calendar-east"]).toMatchObject({ x: 640, y: 160 });
    expect(unpinOccurrence(pinned, "occurrence:calendar-east").locks).toEqual({});
  });

  it("rejects a lock in another view and on a missing occurrence", () => {
    const view = retainedView();
    const placement = createPlacement({ documentId: document.documentId, viewId: view.viewId });
    expect(() => pinOccurrence(placement, view, "occurrence:ghost", 0, 0)).toThrow(/unknown occurrence/);
    const foreign = { ...view, viewId: "view:other" };
    expect(() => pinOccurrence(placement, foreign, "occurrence:planner", 0, 0)).toThrow(/another view/);
  });

  it("advances the head on a DS-only move and refuses a stale base", () => {
    const view = retainedView();
    const bootstrap = createBootstrapIdentity({ documentId: document.documentId, viewId: view.viewId });
    const placement = pinOccurrence(
      createPlacement({ documentId: document.documentId, viewId: view.viewId }),
      view,
      "occurrence:calendar-east",
      640,
      160,
    );
    const head = createViewHead({ bootstrap, view, placement });
    expect(head.sequence).toBe(0);
    const moved = {
      ...view,
      entityOccurrences: {
        ...view.entityOccurrences,
        "occurrence:planner": {
          id: "occurrence:planner",
          entity: "entity:planner",
          geometry: { x: 140, y: 130, width: 200, height: 120 },
          group: "group:schedule",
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
