# Editing a retained DiagramView

This is the E1 engine contract for the five host adapters. No host enables editing in this change. The reader has one additional optional, type-only prop, `DiagramViewProps.editing`. An application that only reads a diagram never supplies a loader.

## Source and authority

1. Keep the authoritative `EditorProjectV1` or `EditorProjectV2` in the parent. Use `sourceForView(project, activeViewId)` from `@sentropic/diagram-canvas/views/host` as the scene. Memoize it for that snapshot. It retains the exact document, occurrence map, placement, presentation and folds. A graph, raw XML, BPMN file, projected copy or bare document can still be read. None grants edit access.
2. Supply `enabled`, `binding` and a lazy `load`. The binding carries `project`, `projectId`, `documentId`, `activeViewId`, `profile`, `packVersion`, `actor`, `storage`, `coverage`, `allowedActions` and optionally `baseDigest` from the accepted head. Keep these values immutable. The two accepted combinations use the architecture layout.

| Document profile | Notation | Required pack version |
| --- | --- | --- |
| `generic@2` | Atlas | `r7-pack/1` |
| `archimate@2` | ArchiMate | `archimate-pack/1` |

3. Use `editingFor(props)` from the reader to gate the Edit affordance. Suppress it on a frame error. This function never loads a pack or reads storage. On explicit Edit only, call the supplied loader. Always use a type import for the controller in a host.

```ts
import { editingFor } from "@sentropic/diagram-canvas/views/host";
import type { ViewEditingCapability } from "@sentropic/diagram-canvas/editor/controller";

const editing: ViewEditingCapability = {
  enabled: true, binding,
  load: async profile => (await import("@sentropic/diagram-canvas/editor/controller")).bundle(profile),
};
const capability = editingFor({ ...props, editing });
if (capability && !frame.error) {
  const { pack, attach } = await capability.load(capability.binding.profile);
  if (!isCurrent()) return;
  const controller = await attach({
    slot, pack, binding: capability.binding, scene: props.scene, viewport, locale,
    collapsed, isCurrent, onSnapshot, onDone, onError,
  });
  if (!isCurrent()) controller.dispose("revoked");
}
```

`isCurrent()` belongs to this mount and source generation. It must become false on revocation, replacement or unmount, even during a pending load. Use the retained occurrence IDs from the reader for `collapsed`. Omit that field when there is no transient reader choice. The slot is opaque. Attachment installs no DOM, styles, listeners or workers. An unsuccessful attach calls `onError` and rejects. Keep the reader mounted.

## Binding the commands

Read `controller.can(action)` for permission. Only complete coverage can add, connect, rename or retype. Local-only coverage permits changes to the current view and checks historical restores against the whole retained state. Preserve the distinction between an occurrence ID and a semantic ID even when only one card is visible.

| Interaction | Controller call |
| --- | --- |
| Search | `palette(query)` returns the pack catalogue with localized labels. Use the chosen ID as the type. |
| Add | `perform({ kind: "add", type, name, at, parent })` takes a world point and optional parent occurrence. A junction takes `operator` equal to `"and"` or `"or"`. |
| Rename | `perform({ kind: "rename", id, name })` updates the shared name or the pack's relation label. Requires `edit-label`. |
| Change type | Show `changeTypes(id)`, including disabled reasons. Send `perform({ kind: "change-type", id, type })`. Requires `retype`. |
| Connect | Use `relationKinds(ids)` and `targets(type, selectedIds)`. For a drag pass the captured pointer ID to both `beginConnection(type, from, pointerId)` and `finishConnection(to, pointerId)`. For C and two clicks or taps omit the pointer ID on both. For two to eight Atlas association members use `perform({ kind: "connect", type: "association", ends })` in selection order. |
| Remove | Delete calls `perform({ kind: "remove", id })`. This removes the drawing, owned port drawings and incident link drawings in this view. A populated group must be emptied first. Semantic facts remain. |
| Move | Shift and arrows call `perform({ kind: "move", ids, delta })` in world units. For a drag call `beginMove(ids, pointerId, point)`, `previewMove(pointerId, point)` and `finishMove(pointerId, point)`. A preview returns a temporary reader scene. Keep the committed camera through preview and discard the preview on release. |
| Fold | Space or the reader toggle calls `fold(nextCollapsedIds)`. Use `foldAll(true)` and `foldAll(false)` for the whole view. On a flat view, `summary` indicates a named summary with counts. Keep Expand all accessible. |
| History | Ctrl/Cmd+Z calls `undo()`. Add Shift for `redo()`. Use the snapshot's `canUndo` and `canRedo`. |

Leave text inputs alone. Enter starts a label field. Escape, lost capture, pointer cancellation and a second finger call `cancelGesture()`. Release capture in the host and let the reader handle pan and zoom. Call `focus(plan, selected)` after a fold to find the visible ancestor. Supply optional synchronous `claim(ids)`, `release(ids)` and `presence(id)` hooks for host coordination. A false claim refuses the transaction.

## One plan and one camera

Keep the current DiagramViewHost, scroll surface and reader shape tree. Use `viewportFor(frame.plan, metrics)` from the loaded controller module. Metrics include viewport width and height, scroll offsets, device pixel ratio and `svg`, the rendered SVG rectangle in CSS pixels relative to the unscrolled content. Update with `updateViewport` after resize, pan or zoom. Pass pointer coordinates relative to the visible viewport in CSS pixels. `toWorld` applies the inverse viewBox and scroll transform. Do not apply device pixel ratio to pointer positions.

`parts(plan)` returns stable body, label, toggle, handle, port, shaft and head IDs with world bounds and CSS bounds. Bind handles in a separate top layer with 44 CSS pixel targets. Never append them to the exported root or print tree. `linksFor(plan, drawingId)` resolves a segment or aggregate to the original links. Open a chooser for multiple results before offering any command. Only the chosen occurrence may be submitted. Visual junctions, member segments and aggregates have no durable identity.

On `onSnapshot(snapshot)`, build the next scene once from `snapshot.project`, call `host.acceptScene(scene)` before rendering that exact object and bind `controller.collapsed`. Echo the same project via `controller.updateBinding`. This preserves camera and focus. A different project, view, actor or storage replaces the session. To revoke call `updateBinding(undefined)`. On Done use `dispose("user")`, on unmount use `dispose()`. Clear any overlays, release pointer capture and return focus to the invoking control. Disposal is idempotent.

## Saving and recovery

A gesture returns `accepted` with one receipt, or `refused` or `conflict` with a localized `reason`. Announce that message. An accepted gesture updates the in-memory draft only. The snapshot contains its head, view heads, sequence, dirty state and most recent change with actor, affected IDs and before/after versions. The journal keeps 40 steps. Undo and redo restore its exact snapshots while the sequence advances. A new edit clears redo.

Call `await controller.save()` explicitly. Only `saved` confirms durability. A refused save or conflict retains the draft and history. Keep it available for retry or reconciliation before disposing. Storage supplies `load()` and atomic `compareAndSwap(expectedBytes, nextBytes)`. An absent record is `null`. Preserve the original bytes for comparison. The parent may read the winning project with `readJournal(raw, initialProject, packVersion)` from the lazy `/editor/core` entry. A stale authoritative project cannot attach over a different saved head.

The v2 project keeps the DiagramState document and views, placement locks and explicit bend presence. Settings hold the active and default choices, view version, summary and inactive layout snapshots. Editor journal v1 migrates its own undo and redo images and retains original receipts. The cooperation demo has a different schema and stays on its own codec. Only a subsequent save writes the migration.

## Shared proof

Use `tests/editor/trace-input.json` and the ordered `trace` in `tests/editor/trace.ts` in every host. The async generator `playTrace(input, locale)` is the framework-free reference. It emits project and view digests, plan, visible IDs, accessible names, sequence, changes, camera and write count. Focus follows the owner of the output port through folding. The reference surface is 1440 × 900 CSS pixels. Convert the trace's world points with the actual host transform before replaying a drag. `tests/editor/trace.test.ts` checks the run in both languages.

The offline page in `tests/browser/editor-bench.html` is for captures only. Run `node tests/browser/editor-bench.mjs <output-directory>` from the canvas package with installed Chromium, Inter and the generated theme CSS. `CHROME` and `INTER_FONT` can point to existing files.
