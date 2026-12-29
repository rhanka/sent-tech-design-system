# Editing a retained DiagramView

Svelte, React, Preact, Vue and Angular expose the same optional `DiagramViewProps.editing` on their `/diagram-view` entries. An application that only reads a diagram omits this capability. Load the usual reader stylesheet, `@sentropic/diagram-canvas/views/host.css`. The panel and its styles load on Edit.

## Source and authority

1. Keep the authoritative `EditorProjectV1` or `EditorProjectV2` in the parent. Use `sourceForView(project, activeViewId)` from `@sentropic/diagram-canvas/views/host` as the scene. Memoize it for that snapshot. It retains the exact document, occurrence map, placement, presentation and folds. A graph, raw XML, BPMN file, projected copy or bare document can still be read. None grants edit access.
2. Supply `enabled`, `binding` and a lazy `load`. The binding carries `project`, `projectId`, `documentId`, `activeViewId`, `profile`, `packVersion`, `actor`, `storage`, `coverage`, `allowedActions` and optionally `baseDigest` from the accepted head. Keep these values immutable. The two accepted combinations use the architecture layout.

| Document profile | Notation | Required pack version |
| --- | --- | --- |
| `generic@2` | Atlas | `r7-pack/1` |
| `archimate@2` | ArchiMate | `archimate-pack/1` |

3. Pass the scene and capability to DiagramView. The reader checks `editingFor(props)` before offering Edit, without reading storage or calling the loader. Only explicit activation loads the controller and the framework's tool panel. The same header button cancels a pending load.

```ts
import { sourceForView, type DiagramViewProps } from "@sentropic/diagram-canvas/views/host";
import type { ViewEditingCapability } from "@sentropic/diagram-canvas/editor/controller";

const editing: ViewEditingCapability = {
  enabled: true, binding,
  load: async profile => (await import("@sentropic/diagram-canvas/editor/controller")).bundle(profile),
};
const props: DiagramViewProps = {
  scene: sourceForView(binding.project, binding.activeViewId),
  prefix: "library-", locale: "fr", editing,
  onSnapshot, onDone, onEditorError,
};
```

The shared host owns the mount and source generation. Its `isCurrent()` becomes false on revocation, replacement or unmount, even during a pending load. `bundle(profile).openTools` passes the stage as an opaque slot to `attach`, along with the reader's viewport, collapsed occurrence IDs and transient summary. Attachment installs no DOM, styles, listeners or workers. A load failure leaves the reader mounted and reports a localized message in the page and through `onEditorError`.

## Using the tools

For a view with editing enabled, include the design system's Icon, IconButton, Tooltip, Input, Select and Button styles. The reader uses the full width. From 1024 px, Edit opens a sticky 20 rem panel over the right edge of the drawing without moving the camera. Fold the panel to reach cards underneath. On smaller screens the edit modes and history sit above the drawing and the fields fold below it. Fit shows the entire drawing, using page scrolling for tall views. At 100% the reader uses the notation’s maximum display scale. You can pan the zoomed drawing inside the stage.

The framed controls have localized names and tooltips. They measure 36 px on desktop and 44 px on touch screens. With no selection, the Selection list stays in the tab order and becomes visible on focus. Enter on a card focuses its name. Use the field's adjacent button to rename it or apply a new type.

Changing `locale` updates the interface and diagnostics in place. Keep the same project, actor, view and storage when doing so. The controller preserves the draft, unsubmitted fields, selection and history. Authored labels stay in their original language.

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
| Move | Shift and arrows call `nudge(id, key)` for one shared step of 16 world units regardless of zoom. For a drag call `beginMove(ids, pointerId, point)`, `previewMove(pointerId, point)` and `finishMove(pointerId, point)`. A preview returns a temporary reader scene. Keep the committed camera through preview and discard the preview on release. |
| Fold | Space or the reader toggle calls `fold(nextCollapsedIds)`. Use `foldAll(true)` and `foldAll(false)` for the whole view. On a flat view, `summary` indicates a named summary with counts. Keep Expand all accessible. |
| History | Ctrl/Cmd+Z calls `undo()`. Add Shift for `redo()`. Use the snapshot's `canUndo` and `canRedo`. |

Leave text inputs alone. Enter starts a label field. Escape, lost capture, pointer cancellation and a second finger call `cancelGesture()`. Release capture in the host and let the reader handle pan and zoom. Call `focus(plan, selected)` after a fold to find the visible ancestor. Supply optional synchronous `claim(ids)`, `release(ids)` and `presence(id)` hooks for host coordination. A false claim refuses the transaction.

## One plan and one camera

Keep the current DiagramViewHost, scroll surface and reader shape tree. Use `viewportFor(frame.plan, metrics)` from the loaded controller module. Metrics include viewport width and height, scroll offsets, device pixel ratio and `svg`, the rendered SVG rectangle in CSS pixels relative to the unscrolled content. Update with `updateViewport` after resize, scroll, pan or zoom. Pass pointer coordinates relative to the visible viewport in CSS pixels. `toWorld` applies the inverse viewBox and scroll transform. Do not apply device pixel ratio to pointer positions.

A port part exposes its own `occurrence` for connections and `ownerOccurrence` for focus. A missing association row for member roles makes the choice unavailable with an `unsupported` reason. Drawing-only junctions can fall back to a point beyond the rightmost obstacle.

`parts(plan)` returns stable body, label, toggle, handle, port, shaft and head IDs with world bounds and CSS bounds. Bind handles in a separate top layer with 44 CSS pixel targets. Never append them to the exported root or print tree. `linksFor(plan, drawingId)` resolves a segment or aggregate to the original links. Open a chooser for multiple results before offering any command. Only the chosen occurrence may be submitted. Visual junctions, member segments and aggregates have no durable identity.

The adapter maintains the live scene. A parent may continue supplying the opening source or echo the exact `snapshot.project` via a new binding and `sourceForView`. The host forwards the echo to `controller.updateBinding` without resetting the camera. A different project, view, actor or storage replaces the session. Removing the capability revokes it. Done returns focus to Edit. Unmount, replacement and revocation release capture and remove overlays. `onDone` reports the exit reason once.

## Saving and recovery

A successful compare-and-swap always returns `saved`, including when permission ends during the write. A disposed mount receives no late notification. Saving an already clean snapshot is an acknowledgement of that snapshot only and does not check for a newer remote version.

A gesture returns `accepted` with one receipt, or `refused` or `conflict` with a localized `reason`. Announce that message. An accepted gesture updates the in-memory draft only. The snapshot contains its head, view heads, sequence, dirty state and most recent change with actor, affected IDs and before/after versions. The journal keeps 40 steps. Undo and redo restore its exact snapshots while the sequence advances. A new edit clears redo.

Call `await controller.save()` explicitly. Only `saved` confirms durability. A refused save or conflict retains the draft and history. Keep it available for retry or reconciliation before disposing. Storage supplies `load()` and atomic `compareAndSwap(expectedBytes, nextBytes)`. An absent record is `null`. Preserve the original bytes for comparison. The parent may read the winning project with `readJournal(raw, initialProject, packVersion)` from the lazy `/editor/core` entry. A stale authoritative project cannot attach over a different saved head.

Names and types stay pending for their selected item when selection or mode changes. The Add form also keeps its draft. Save applies pending edits to existing items before writing the journal. Create confirms the Add draft. Done asks whether to save, discard changes or keep editing. When a new card is pending, the confirmation explicitly offers Create card and save. Keep editing and Escape return to the form. Discard sends the previous clean snapshot back to parents that mirror the draft. It performs no write. The host keeps a successful save across repeated activations on the same source. For a new mount, supply the saved project.

The v2 project keeps the DiagramState document and views, placement locks and explicit bend presence. Settings hold the active and default choices, view version, summary and inactive layout snapshots. Editor journal v1 migrates its own undo and redo images and retains original receipts. The cooperation demo has a different schema and stays on its own codec. Only a subsequent save writes the migration.

## Shared proof

Use `tests/editor/trace-input.json` and the ordered `trace` in `tests/editor/trace.ts` in every host. The async generator `playTrace(input, locale)` is the framework-free reference. It emits project and view digests, plan, visible IDs, accessible names, sequence, changes, camera and write count. Focus follows the owner of the output port through folding. The reference surface is 1440 × 900 CSS pixels. Convert the trace's world points with the actual host transform before replaying a drag. `tests/editor/trace.test.ts` checks the run in both languages.

The five-host example uses the components, theme CSS and the compiled Angular entry. With those entries available, run the following from the workspace root for each of `svelte`, `react`, `preact`, `vue` and `angular`. The server renderers need `preact-render-to-string` and the matching `@angular/platform-server`. `SSR_MODULES` can point to an existing directory of those packages. `CHROME` and `INTER_FONT` can point to installed Chromium and Inter files.

```sh
node scripts/diagram-view/build.mjs <framework> <output-directory> editor
node scripts/diagram-view/browser.mjs <framework> <output-directory> editor
```

Run `node scripts/diagram-view/editor-parity.mjs <output-directory>` after all five runs at 1440, 1024, 390 and 320 px in both themes and languages. It compares the actual focus, selection, camera, drawing, fields, accessible names, journal and snapshots at each step. `node scripts/diagram-view/serve.mjs <output-directory> 4187` serves the local examples on loopback. The examples save in session storage for the current browser tab.
