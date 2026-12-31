# @sentropic/design-system-review-core

Framework-neutral TypeScript core for artifact review mode (lots DS-1 and DS-2). Zero runtime dependencies.

- **Contract 1:1:** maps directly onto sentropic `packages/comments` (`Comment`, `CommentTarget`, `CommentState` `'open' | 'closed'`, `CommentProvenance`) without inventing wire fields.
- **Adapter seam:** hosts bind `CommentsAdapter` to cluster-mesh HTTP/MCP; `createFixtureCommentsAdapter` is an in-memory port-shaped fixture for tests and demos only (never a production store).
- **View helpers:** authorship fallback (`CollaborationActor` + sponsoring owner + live `runId`), thread grouping (deriving `anchor` from the first chronological row carrying `target.sectionKey`), filters (`all | open | resolved | mine`), unread rules, and `layoutPins`.
- **Anchors (DS-2):** compact `a1:` + base64url(UTF-8 JSON) codec in `sectionKey` with 2048-char cap (quote-context trimming first, then `exact` truncation with `pos` preserved), DOM capture (`createAnchor*`), and re-render-resilient `resolveAnchor`.
- **Cross-origin frame bridge (0.2.0, block-level only):** the browser agent as a separately loadable asset (`./agent`, self-contained `dist/agent.js` with no network requests of its own), the typed parent port controller (`ReviewFrameHost`), and the shared DOM resolver plus validators (`resolveBlockTarget`, `captureBlockAnchor`, `measureBlockRect`). The agent learns the expected parent origin and bound release from the handshake (`hello`/`ready`/`bind`/`ack` on `stp.review/1`), never from inline configuration. Port verbs are `watch`/`arm`/`cancel`/`reveal` and `geometry`/`picked`, within the agreed budgets (32 KiB per message, 8 watch keys or 64 geometry entries per message, 128 active keys, 30 geometry messages/s with a burst of 4, one outstanding handshake per frame with a 3 s timeout and one retry). The agent stays under the geometry budget (one message every 50 ms) because the shell counts messages on arrival and closes the session of a frame that sends more; the last position of a scroll or a resize always follows. A block behind a surface that covers the frame, such as a figure in full screen, is `hidden`, and the block that owns the surface takes its place. Library import performs no DOM or port setup (SSR-safe); no compile-kit dependency. The element codec is reused unchanged; fine `pos` selections, legacy quote locations and the author-packaged agent stay deferred.
- **Parent-side edition guard (DESIGN §45):** `sendWatch` decodes every key — a cross-edition anchor carrying a stable `aid` resolves by exact `aid` only, to block level (any finer position dropped), while a cross-edition `sel`-only key stays UNATTACHED (its thread stays listed, never resolved positionally); the child re-checks the same rule on commit, so one stale entry never fails the chunk. Same-edition anchors behave as before. Stable-id validation is codec-aligned (length-only, exact equality, never selector interpolation).
- **Watch revisions replace:** each committed revision replaces the active handle set — handles absent from the new revision retire and are no longer revealable, and a new revision may reuse handles.
- **TOFU parent origin (read before embedding):** the child learns the parent origin from the first valid HTTPS `hello` (trust-on-first-use, mandated by the no-inline-config brief). Pages must treat sole control of the frame as the pin for this trust: only a sole-controlled frame keeps the first `hello` honest.
- **Residual deception risk (read before embedding):** any script sharing the child realm sees the handshake, can race `ready`, steal the port and forge geometry or picks. The parent trusts anchors and rects for pin placement only, never content, bounds picks to the frame viewport like geometry, and a human composer confirmation stays the only integrity barrier before a row is created — no auto-submit path may ever be added. Child-side disarm (`disarmed` on Escape/timeout) releases the parent arm, and unexpected transferred ports on the bound port close the session, both sides.
- **Status:** public as `@sentropic/design-system-review-core`, published CI-only through `.github/workflows/review-core-publish.yml` on tags `review-core-v<version>` (publish before `svelte-v<version>`).

## Browser agent asset

`dist/agent.js` is a self-contained classic IIFE script (global
`StReviewAgent`), not an ESM module: loading it IS the start signal (the
child CSP forbids an inline starter, so the agent self-starts once on load).
Never `import` it — an import yields no named exports and a second start
would duplicate the agent. Serve the file from the content origin and load
it with a deferred external script carrying the response CSP nonce:

```html
<script defer src="/assets/review-agent.js"></script>
```

The bundle may also be inlined in `<head>` (its bytes carry no `<script`,
`</script` or `<!--` sequence): while the document is still `loading`, the
agent defers its single start to `DOMContentLoaded`, so the review root
exists by then; once the document is `interactive` or `complete`, it starts
immediately. It never starts twice.

The `./agent` subpath resolves to that file through the `default`
condition (no `import` condition); `./agent.js` is the same asset path.
`dist/agent.d.ts` only describes the `StReviewAgent` global shape for
reference.

## Selection engine (`./selection`)

`@sentropic/design-system-review-core/selection` (0.4.0) exposes the portable selection engine shared with Pages without adding runtime dependencies or side effects on import:

- **Portable `pin:1:` anchors:** `ReviewAnchor`, `Covered`, `ElementRef`, `Point`, `encodePin`, `readPin`, `validAnchor`, and `elementRef` for block, text, rectangle, and lasso annotations.
- **Host port, projection, and labels:** `selectionPort` (`SelectionPort`, `Tool`, `Pick`, `Item`, `Box`), `geometrySource` (`CommentLayerFrameSource`, `FrameSourceGeometry`, `FrameSourceGeometryListener`), `locate` (`Location`), `tableIndex`, `resolveItem`, `toggleElement`, and localized `describe`, `describeItem`, `hoverLabel`, `roleLabel`, and `limitedLabel`.
- **Frame entry:** `./selection/frame.js` runs inside the framed document. It listens as soon as it loads, so a host bundles it for the frame (the export resolves under the `browser` condition only), and never imports it in its own page.
- **Outline follow-up:** `refreshedNear` moves the boxes of a fresh pick with the frame on scroll and resize.
- **Child-frame primitives:** `survey`, `capture` (keeping focus-document controls interactive while armed), `measurement`, `brief`, and prototype-bound DOM helpers (`attach`, `detach`, `consume`, `method`, `rectOf`, `stringify`, `setTimeout`, `clearTimeout`) for a host-wrapped frame script.

## Mounting the Svelte review layer

Import `CommentLayer` and `ReviewModeToggle` from `@sentropic/design-system-svelte`. The same entry exports `ThreadPanel`, `OrphanList`, `CommentThread`, `CommentPin`, `CommentComposer`, `CommentAuthorship`, and their prop types. `CommentLayerProps` and `CommentLayerCreatePayload` describe the host binding.

- Give `CommentLayer` the live artifact `rootEl`, `mode`, `target` (`kind` and `id`), `artifactVersion`, flat `comments`, and `currentUser`. The root contains the document header and blocks, each with its stable `data-anchor-id`. Supply the current document digest as `artifactVersion`. When the host has an adapter, mount the layer in the same DOM tree as the artifact.
- Bind `onCreate` to `adapter.create`, adding the host's workspace ID as `tenant`. On reply, send the same target and thread `sectionKey` with `threadId`. Use `threadId` for state and assignment, with `open` and `closed` for state and `null` for unassign. Use row `id` for edits and deletes. Feed updated `ReviewComment[]` back into the layer.
- `ThreadPanel` uses a non-modal `<aside>` at 48 rem and above, and a modal bottom `Drawer` below 48 rem. `CommentAuthorship` exposes the agent and sponsor icons through one named image role.
- Install exact `@sentropic/design-system-review-core@0.1.1` directly for B5. Until the Svelte pin moves, alias only the exact core package specifier to the export resolved from the host, deduplicate the core, and bundle the component and core through `ssr.noExternal` in Vite SSR. The isolated package test under `scripts/fixtures/review-consumer` shows this resolution with the published Svelte tarball.

The test fixture uses the ten `CommentStore` verbs. `create` and `reply` project onto `add`, `list` onto `listByTarget`, `threadSummaries` onto `listThreadSummaries`, and `remove` onto `delete`. `edit`, `setState`, and `assign` keep their corresponding verbs. `get`, `listThread`, and `editThread` are store helpers. `subscribe` and `onCommentCreated` belong to the host adapter. The default fixture omits `reanchor`.
