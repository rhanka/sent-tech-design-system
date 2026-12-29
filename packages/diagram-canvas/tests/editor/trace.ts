/** The framework-free replay uses the same IDs and actions as the five browser hosts. */
import { occurrenceRef, type ViewRef } from "@sentropic/diagram-core";
import { DiagramViewHost, sourceForView } from "../../src/views/host.js";
import { EDITOR_ACTIONS, editorDigest, migrateProject, projectHead, type EditorProjectV1 } from "../../src/editor/core/index.js";
import { viewportFor, type ViewController } from "../../src/editor/controller.js";
import { applyPoint, worldToView } from "../../src/transform.js";
import { setup } from "./session-fixture.js";

export interface TraceInput { viewId: ViewRef; project: EditorProjectV1 }
const group = occurrenceRef("occ-zone-a"), added = occurrenceRef("edit-1"), output = occurrenceRef("output");
const publisher = occurrenceRef("occ-card-d");

export const trace = [
  { step: "open" }, { step: "edit" }, { step: "disabled-layout", layout: "timeline", reason: "dates" },
  { step: "add", action: { kind: "add", type: "node", name: "Archive", at: { x: 1024, y: 36 } } },
  { step: "connect", type: "link", from: output, to: added },
  { step: "rename", action: { kind: "rename", id: added, name: "Digital archive" } },
  { step: "change-type", action: { kind: "change-type", id: added, type: "container" } },
  { step: "fold", ids: [group] },
  { step: "move-group", ids: [group], start: { x: 64, y: 56 }, end: { x: 176, y: 120 } },
  { step: "undo" }, { step: "redo" },
  { step: "notation", action: { kind: "set-notation", notation: "archimate" } },
  { step: "notation", action: { kind: "set-notation", notation: "simple" } },
  { step: "notation", action: { kind: "set-notation", notation: "atlas" } },
  { step: "layout", action: { kind: "set-layout", layout: "workflow" } },
  { step: "nudge", id: publisher, key: "ArrowRight" },
  { step: "layout", action: { kind: "set-layout", layout: "architecture" } },
  { step: "layout", action: { kind: "set-layout", layout: "workflow" } },
  { step: "layout", action: { kind: "set-layout", layout: "architecture" } },
  { step: "save" }, { step: "reopen" },
] as const;

export async function* playTrace({ project, viewId }: TraceInput, locale = "en") {
  const first = setup(project, undefined, { activeViewId: viewId, allowedActions: EDITOR_ACTIONS });
  const initial = projectHead(migrateProject(project), 0, first.binding.packVersion);
  const host = new DiagramViewHost(() => {});
  let zoom = 1, camera = first.input.viewport;
  const surface = { clientWidth: 1440, clientHeight: 900, scrollLeft: 0, scrollTop: 0,
    style: { setProperty(name: string, value: string) { if (name === "--st-diagram-zoom") zoom = Number(value); } },
    hasPointerCapture: () => false, setPointerCapture() {}, releasePointerCapture() {} };
  let editor: ViewController | undefined;
  function check(result: { status: string; reason?: { message: string } }, expected = "accepted") {
    if (result.status !== expected) throw Error(result.reason?.message ?? result.status);
  }
  for (const item of trace) {
    if (item.step === "edit") editor = await first.open({ locale });
    else if (editor) {
      switch (item.step) {
        case "disabled-layout": {
          const option = editor.viewChoices().layouts.find(option => option.value === item.layout);
          if (option?.reason?.code !== item.reason) throw Error("Layout prerequisite missing from the selector");
          check(editor.perform({ kind: "set-layout", layout: item.layout }), "refused");
          break;
        }
        case "connect":
          check(editor.beginConnection(item.type, item.from), "started");
          check(editor.finishConnection(item.to));
          break;
        case "fold": check(editor.fold(item.ids)); break;
        case "move-group": {
          const matrix = worldToView(camera.transform);
          const start = applyPoint(matrix, item.start), end = applyPoint(matrix, item.end);
          check(editor.beginMove(item.ids, 1, start), "started");
          check(editor.previewMove(1, end), "preview");
          check(editor.finishMove(1, end));
          break;
        }
        case "undo": check(editor.undo()); break;
        case "redo": check(editor.redo()); break;
        case "nudge": check(editor.nudge(item.id, item.key)); break;
        case "save": check(await editor.save(), "saved"); break;
        case "reopen": {
          const saved = editor.snapshot().project;
          editor.dispose("user");
          editor = await setup(saved, first.storage, { activeViewId: viewId, allowedActions: EDITOR_ACTIONS }).open({ locale });
          break;
        }
        case "open": break;
        default: check(editor.perform(item.action));
      }
    }
    const snapshot = editor?.snapshot(), state = snapshot?.project ?? project;
    const scene = sourceForView(state, viewId);
    if (editor && item.step !== "reopen") host.acceptScene(scene);
    const frame = host.render({ prefix: "e1-", title: "Atlas", locale, scene });
    if (!frame.plan || frame.error) throw Error(frame.error);
    host.commit(frame, surface, () => {});
    const plan = frame.plan;
    camera = viewportFor(plan, { width: surface.clientWidth, height: surface.clientHeight, devicePixelRatio: 1,
      scrollLeft: surface.scrollLeft, scrollTop: surface.scrollTop,
      svg: { x: 0, y: 0, width: plan.width * zoom, height: plan.height * zoom } });
    editor?.updateViewport(camera);
    const head = snapshot?.head ?? initial;
    yield {
      step: item.step, plan, project: state, sequence: snapshot?.sequence ?? 0, dirty: snapshot?.dirty ?? false,
      documentDigest: editorDigest(state.document), viewDigest: head.viewHeads[viewId], head, change: snapshot?.change,
      visible: plan.facts.boxes.map(box => box.id), names: plan.root.children?.filter(s => s.attrs["data-card"]).map(s => s.attrs["aria-label"]),
      camera, focus: editor?.focus(plan, output), writes: first.storage.writes,
    };
  }
  editor?.dispose("user");
}
