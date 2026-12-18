# Business Actor Co-operation

This original six-card ArchiMate drawing models a library loan exchange. It uses the optional
`@sentropic/diagram-canvas/editor` and `@sentropic/design-system-svelte/diagram-editor` entries.
The ordinary reader and static renderers have no dependency on the editor.

With dependencies already installed, build the diagram packages and create a local preview.

```sh
npm run build -w packages/diagram-core
npm run build -w packages/diagram-canvas
node examples/diagram-editor/build.mjs
```

Open `examples/diagram-editor/dist/index.html` in a browser with IndexedDB enabled.
An optional output directory can be passed to both scripts. With a matching Chromium available to
`playwright-core`, run the single-browser scenario and capture the steps.
The Verify workflow builds and runs this scenario in its diagram first paint job.

```sh
RAYON_NUM_THREADS=2 nice -n 19 timeout 600 node examples/diagram-editor/scenario.mjs
RAYON_NUM_THREADS=2 nice -n 19 timeout 600 npm run test -w packages/diagram-canvas -- --maxWorkers=2 tests/editor.test.ts
```

## Try the drawing

1. Move Library to X 80, Y 112 in Properties or drag it. Arrow keys nudge a focused card and Shift moves eight units.
   The pin belongs to this view. Unpin leaves the card where it is.
2. Select **Assign**, then Courier and Delivery partner. With Courier selected, press C and choose Delivery partner. The model list and card buttons both work.
   Dragging between highlighted docks also works. The centre of a card uses the default east or west side.
   The smaller marks are named visual ports. ArchiMate has no semantic ports.
3. Select **Ask Astra**. The local callback proposes a tidy layout. When the assignment is missing,
   the same request includes it. Review the moved cards and preserved pins, then reject or accept.
   **Auto-layout** asks for placement alone.
4. Reopen the same URL. Undo and redo operate on the entire accepted batch.

Open **Add** or press Insert to browse ArchiMate concepts. Search spans all layers.
Enter selects the first result. Choose AND or OR for Junction. The palette records the choice
locally for this editor session. Creation and placement are separate future actions.

Drag the background to pan. Fit keeps the ArchiMate reading floor, so use the model list to reach offscreen cards.
Snap controls are under **Snap** on small screens. Alt temporarily bypasses automatic attraction.
The Dispatch desk is a visual container. Drop a card's centre and pointer inside it to join or move out to leave.
Changing membership never creates a semantic relationship.

## Host contract

The Svelte component mounts the editor only with an injected `storage` writer. Without it, in server output
or during print, it displays the view and relationship table. The demo's initial HTML contains the original
drawing for script-blocked browsers. Only the enhanced host reads browser storage.

`openEditor(storage)` returns the trusted session. The writer compares the exact prior journal and
replaces it in one transaction. The demo uses one IndexedDB record for the single local author.
Its journal contains the current snapshot, up to 40 undo steps, redo history and the audit entries.
Each entry holds the receipt, operations, timestamp, geometry changes and resulting head.
`status(opId)` retrieves a receipt after a retry. Pending and rejected reviews stay in the session.
After a competing write, the host reloads the winning snapshot and requires a new review.

For another single-view ArchiMate project, pass `binding={{ project, profile: "archimate@2" }}`
to DiagramEditor at mount, or use `openEditor(storage, { project, profile: "archimate@2" })`.
Use a separate storage record per document and view. Remount when changing projects.
The host chooses the authoritative seed and its storage record. A v2 journal must have started
from that exact seed and must retain its entities, card identities and original relationships.
This applies on open and on conflict reload, and undo and redo retain the host model.
Use a fresh storage record when replacing the seed. Construct proposals with
`batch(snapshot.base, opId, ops, snapshot.project)` to use the bound IDs.

New projects use `constraints.schema = "ds:cooperation-constraints/2"` with a glue entry
for each drawn relationship and an empty `members` list when there is no desk.
Undrawn facts and resized cards are supported. The original fixture keeps its v1 journal,
receipt hashes and Dispatch desk. Multi-view transactions are outside this example.

Supply `ask(snapshot, opId)` to return a structured batch, or use `ready(port)` for an external
caller. The demo exposes this restricted port as `window.cooperation`. To request only layout, run
the following in the demo browser.

```js
const { base } = window.cooperation.read()
window.cooperation.propose({
  schema: "ds:diagram-edit/1",
  opId: crypto.randomUUID(),
  documentId: "document:loans",
  viewId: "view:cooperation",
  profile: "archimate@2",
  base,
  ops: [{ op: "layout", scope: "view", respectPins: true }]
})
```

The caller gets read and propose only. The trusted UI accepts the stored candidate by review ID,
base and digest or discards it. Reviews expire after five minutes. Supported operations are lock
tests, assignments and one final view or selection layout. The local fixture in `main.ts` makes
no network requests. A live Astra integration would supply the callback in its authenticated host.
