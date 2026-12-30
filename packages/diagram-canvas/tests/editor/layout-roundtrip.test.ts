import { expect, it } from "vitest";
import { createPlacement, type OccurrenceRef } from "@sentropic/diagram-core";
import { migrateProject, validateV2 } from "../../src/editor/core/index.js";
import { planView } from "../../src/views/index.js";
import { atlasDrawing } from "./action-fixture.js";
import { setup } from "./session-fixture.js";

const options = { title: "Publishing", prefix: "round-trip-" };
const layouts = ["workflow", "architecture", "dataflow", "tree", "lifecycle", "file"] as const;

it.each(layouts)("saves and reopens a generated edit sequence ending in %s", async ending => {
  const { project, viewId, copy } = atlasDrawing();
  const start = migrateProject(project);
  const placement = createPlacement({ viewId, documentId: start.document.documentId });
  const boxes = Object.fromEntries(Object.values(start.views[viewId]!.entityOccurrences).map(({ id, geometry }) => [id, geometry]));
  const seed = { ...start, settings: { ...start.settings, [viewId]: { ...start.settings[viewId]!,
    inactive: { file: { boxes, bends: {}, placement } },
  } } };
  const { open, storage } = setup(seed, undefined, { activeViewId: viewId });
  const editor = await open();
  let state = 0x563e2e + layouts.indexOf(ending);
  function pick(length: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * length);
  }
  const added: OccurrenceRef[] = [];
  for (let step = 0; step < 10; step++) {
    const available = layouts.filter(layout => layout !== editor.scene.authored.choice?.layout);
    const layout = step === 0 ? "workflow" : step === 1 ? "architecture" : available[pick(available.length)]!;
    expect(editor.perform({ kind: "set-layout", layout })).toMatchObject({ status: "accepted" });
    expect(editor.perform({ kind: "add", type: "node", name: "Card " + step,
      at: { x: 80 + pick(800), y: 600 + pick(300) } })).toMatchObject({ status: "accepted" });
    const { project, change } = editor.snapshot();
    const card = project.views[viewId]!.entityOccurrences[change!.affected[0]!]!;
    added.push(card.id);
    const moved = step < 2 ? card.id : [copy, ...added][pick(1 + added.length)]!;
    expect(editor.nudge(moved, "ArrowRight")).toMatchObject({ status: "accepted" });
    if (step >= 2) {
      const [remove] = added.splice(pick(added.length), 1);
      expect(editor.perform({ kind: "remove", id: remove! })).toMatchObject({ status: "accepted" });
    }
  }
  if (editor.scene.authored.choice!.layout !== ending)
    expect(editor.perform({ kind: "set-layout", layout: ending })).toMatchObject({ status: "accepted" });
  const before = editor.snapshot();
  expect(() => validateV2(before.project)).not.toThrow();
  expect((await editor.save()).status).toBe("saved");
  const reopened = await setup(before.project, storage, { activeViewId: viewId }).open();
  expect(reopened.snapshot().project).toEqual(before.project);
  expect(reopened.snapshot().head).toEqual(before.head);
  expect(await planView(reopened.scene, options)).toEqual(await planView(editor.scene, options));
  for (const layout of layouts.filter(layout => layout !== ending)) {
    expect(reopened.perform({ kind: "set-layout", layout }).status).toBe("accepted");
    expect(editor.perform({ kind: "set-layout", layout }).status).toBe("accepted");
    expect(reopened.snapshot().project).toEqual(editor.snapshot().project);
  }
}, 20_000);
