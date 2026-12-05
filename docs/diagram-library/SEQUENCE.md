# Sequence diagrams (`sequence@1`) — worked example

Type 3 of the Archify family. A sequence diagram is a **time-space matrix**: one
vertical lifeline per participant, one horizontal row per message. It is not a
card scene, so it never routes connectors and never packs shelves — the
geometry is a pure, deterministic function of the document.

## Contract

| Piece | Where |
| --- | --- |
| Profile | `sequence@1` (`@sentropic/diagram-core`, `profiles/sequence.ts`) |
| Geometry | `sequenceGeometry` (`@sentropic/diagram-canvas`, `layout/sequence.ts`) |
| Layout | `layoutSequence`, dispatched by `layoutMeasured` and `layoutScene` |
| SVG | `renderSequenceSvg` — zero DOM, strict-CSP and `file://` safe |
| Table fallback | `renderSequenceTable` — chronological `# \| From \| To \| Kind \| Message \| Fragment` |
| Hosts | `DiagramSceneFigure` (Svelte and Vue), `renderSceneSvg`, Focus dossiers |

**Entities**

- `participant` — `name` (required), `kind` (`actor | service | store | external`, optional),
  `order` (`quantity(index)`, optional: the left-to-right column index), `subtitle` (optional).
- `fragment` — `kind` (`alt | loop | opt | par`, required), `label` (required), `branchLabel` (optional).

**Relations**

- `message` — roles `from` and `to` (each exactly one `participant`), attributes
  `label` (required), `kind` (`sync | async | return | self`, required),
  `step` (`quantity(index)`, required — the authored time axis), `activate` (boolean, optional),
  `fragment` (reference to a `fragment` entity, optional).

The time axis is **authored, never inferred** from relation order, so inserting a
message elsewhere never reorders the drawing. Relation ids are content-derived:
`relation:<from>.<to>` for the first message of an ordered pair, then `.2`, `.3`
by ordinal among messages of that same pair — never a positional counter, so
comment anchors and streaming diffs stay stable.

Frames are plain entities, not containers: a fragment is a titled rectangle and
carries no membership list. Membership lives on the message (`fragment`), once.

## Neutral example

Three lifelines, one synchronous call that activates the receiver, one
synchronous call into a store and its `return`, then the `return` to the client,
with the two store messages inside an `alt` frame.

```json
{
  "documentId": "document:order-intake",
  "schemaVersion": { "major": 1, "minor": 1 },
  "revision": 0,
  "profileRefs": ["sequence@1"],
  "typeDefinitions": {},
  "ports": {},
  "resources": {},
  "extensions": [],
  "entities": {
    "entity:client": {
      "id": "entity:client", "profile": "sequence@1", "type": "participant",
      "attributes": {
        "name": { "kind": "text", "value": "Client" },
        "order": { "kind": "quantity", "value": 0, "unit": "index" }
      }
    },
    "entity:gateway": {
      "id": "entity:gateway", "profile": "sequence@1", "type": "participant",
      "attributes": {
        "name": { "kind": "text", "value": "Gateway" },
        "kind": { "kind": "enum", "value": "service" },
        "order": { "kind": "quantity", "value": 1, "unit": "index" }
      }
    },
    "entity:store": {
      "id": "entity:store", "profile": "sequence@1", "type": "participant",
      "attributes": {
        "name": { "kind": "text", "value": "Store" },
        "kind": { "kind": "enum", "value": "store" },
        "order": { "kind": "quantity", "value": 2, "unit": "index" }
      }
    },
    "entity:stock": {
      "id": "entity:stock", "profile": "sequence@1", "type": "fragment",
      "attributes": {
        "kind": { "kind": "enum", "value": "alt" },
        "label": { "kind": "text", "value": "stock available" }
      }
    }
  },
  "relations": {
    "relation:client.gateway": {
      "id": "relation:client.gateway", "profile": "sequence@1", "type": "message",
      "endpoints": [
        { "role": "from", "target": "entity:client" },
        { "role": "to", "target": "entity:gateway" }
      ],
      "attributes": {
        "label": { "kind": "text", "value": "POST /orders" },
        "kind": { "kind": "enum", "value": "sync" },
        "step": { "kind": "quantity", "value": 0, "unit": "index" },
        "activate": { "kind": "boolean", "value": true }
      }
    },
    "relation:gateway.store": {
      "id": "relation:gateway.store", "profile": "sequence@1", "type": "message",
      "endpoints": [
        { "role": "from", "target": "entity:gateway" },
        { "role": "to", "target": "entity:store" }
      ],
      "attributes": {
        "label": { "kind": "text", "value": "reserve stock" },
        "kind": { "kind": "enum", "value": "sync" },
        "step": { "kind": "quantity", "value": 1, "unit": "index" },
        "fragment": { "kind": "reference", "value": "entity:stock" }
      }
    },
    "relation:store.gateway": {
      "id": "relation:store.gateway", "profile": "sequence@1", "type": "message",
      "endpoints": [
        { "role": "from", "target": "entity:store" },
        { "role": "to", "target": "entity:gateway" }
      ],
      "attributes": {
        "label": { "kind": "text", "value": "reserved" },
        "kind": { "kind": "enum", "value": "return" },
        "step": { "kind": "quantity", "value": 2, "unit": "index" },
        "fragment": { "kind": "reference", "value": "entity:stock" }
      }
    },
    "relation:gateway.client": {
      "id": "relation:gateway.client", "profile": "sequence@1", "type": "message",
      "endpoints": [
        { "role": "from", "target": "entity:gateway" },
        { "role": "to", "target": "entity:client" }
      ],
      "attributes": {
        "label": { "kind": "text", "value": "202 Accepted" },
        "kind": { "kind": "enum", "value": "return" },
        "step": { "kind": "quantity", "value": 3, "unit": "index" }
      }
    }
  }
}
```

## Painting rules

- **Strokes**: a call is solid, whether `sync` or `async`; only a `return` is
  dashed (`6 4`). There is no dotted family.
- **Two marker families**, mirroring the r7 connector registry: a filled head for
  `sync` and `self`, an open chevron for `async` and `return`.
- **Columns** come from the rank after sorting by `order`, then by entity id:
  two participants that share an `order` still get one column each.
- **Text is measured, then boxed**: a participant name wraps inside its header
  and the header grows with its line count (every header keeps its own height,
  messages start under the tallest); a message label wraps at the label width
  and its row grows with it. Nothing is truncated and nothing leaves the
  viewBox, including the label of a self message on the last lifeline.
- **Colours** are the semantic roles (`text-primary`, `surface-subtle`,
  `border-strong`, `border-subtle`), each with a literal fallback; there is no
  component token group. Font sizes and stroke width are literals: the layout
  sizes its boxes from them.
- **Activations** are narrow bars on the receiving lifeline, opened by
  `activate: true` on a message, painted under the strokes.
- **Frames** are rectangles drawn behind the messages, with a header band and
  the `KIND [label]` tag painted last; a long tag wraps inside the frame and the
  band grows with it. The rect spans the columns of its
  lifelines and bounds exactly the rows whose `fragment` reference names it:
  the row that opens a frame leaves room for the band, and the row after it
  starts below the frame.
- **Self messages** loop east of their own lifeline, wrap their label before the
  next one, end on a head pointing back
  at it, and never cross another row.
- **Zero crossings by construction**: every message is one horizontal segment on
  its own `y`, so no route can cross a lifeline at a message row.

## Widths: 16:9 and 9:16

The drawing width is the content width — participants, not the viewport. The
host scales the whole matrix into its column (`fit.width` is constant,
`fit.zoom` shrinks below `1` under 390 px), so the wide 16:9 column and the
narrow 9:16 column carry **the same lifelines, the same messages and the same
frames**, never a truncated variant. `fit.pans` stays `false`: a sequence is
read top to bottom, it is not panned sideways.

## Hosts

```svelte
<DiagramSceneFigure document={sequence} registry={m3ProfileRegistry} bindings={shippedExecutorBindings} />
```

```vue
<DiagramSceneFigure :document="sequence" :registry="m3ProfileRegistry" :bindings="shippedExecutorBindings" />
```

Both hosts detect `profileRefs[0] === "sequence@1"` and paint the self-contained
SVG instead of the card plane, in a layer sized from the geometry
(`sequenceSceneStyle`). The camera frames the whole drawing at reading size
(never enlarged, scaled down on a narrow column) and the figure takes the
drawing's height instead of the card-scene aspect ratio, and both expose the chronological table as a
visually hidden fallback for assistive technology. `renderSceneSvg` returns the
same bytes for offline exports, and Focus dossiers accept `sequence@1` in a
diagram section with no extension and no ports.

## Tests

- `packages/diagram-canvas/tests/presentation/sequence.test.ts` — geometry
  (column order and ties, monotonic rows, unique `y`, zero crossings), header
  and row growth for long text (a 200-character name included), frame bounds
  and header bands, the three strokes and two marker families, the camera
  bounds, determinism, and the 16:9 / 9:16 two-up rule. The approved references
  live in `tests/fixtures/sequence/`: the geometry, the unthemed SVG and its
  digest, and the SVG resolved against the light and the dark token sets.
  `SEQUENCE_APPROVE=1` rewrites them; read the diff before committing it.
- `packages/diagram-canvas/tests/browser/sequence-host.browser.test.mjs` —
  Chrome witness, run by the `diagram first paint` job: both hosts, at 1440 px
  and 390 px, show the whole drawing inside the figure frame.
- `packages/elements/tests/focus-sequence.test.ts` — Focus allowlist, extension
  refusal, matrix paint and wide/narrow variants.
- `DiagramSceneFigure.sequence.test.ts` (Svelte) and `sequence-parity.test.ts`
  (Vue) — host paint, layer size and table fallback.
