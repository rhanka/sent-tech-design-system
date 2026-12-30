# @sentropic/graph

MIT graph rendering primitives for Engram and other known-position graph UIs.

The package is rendering-first: it accepts canonical node order, `Float32Array` positions, and `Uint32Array` indexed edges. Layout physics are deliberately a separate contract so a renderer can consume static coordinates, worker-driven frames, or future Barnes-Hut/WebGPU engines without owning repulsion or pin state.

## MVP Contract

- `buildRenderGraphBuffers(scene)` adapts high-level nodes and edges into stable typed buffers.
- `buildStyleBuffers(scene, graph)` compiles sizes, colors, node shapes, dash modes, widths, and curvatures into typed arrays aligned to the filtered graph.
- `setGraph`, `setPositions`, and `updatePositions(PositionFrame)` are the renderer hot path.
- `createGraphRenderer(canvas, { backend: "canvas2d" })` selects the rich Canvas2D backend for feature parity while WebGL catches up.
- `x/y` are y-down world coordinates. `fx/fy` may mark high-level pins but are not renderer state.
- Curved edge geometry is derived from positions and styling options, not from layout physics.

Benchmarks live in `bench/` and track typed-buffer compilation, styling compilation, and edge geometry throughput before npm releases. See `FEATURES.md` for the current scope and roadmap.

### Scene projections

`@sentropic/graph/scene` ports the MIT Studio graph adapter, class and community
folding, visibility, forest, time, presentation, picking and transition helpers
from revision `faea9376ce8ab48c0be1ceefcefd297f82516df1`. The corresponding
vectors live in `tests/scene`. Graph inputs are immutable snapshots. Replace
the snapshot on change so memoized indices stay valid. Pass `profile` with
`shapes`, `variants`, `dashes` and `hubTypes` to buildScene. Supply palette,
edgeColor, focusColor, low and high to buildGraphRendererPayload. Measurement
is injected into reconTwinPinOffset. The existing layout-client and worker
remain the asynchronous entry points.

### Experimental Studio review

`@sentropic/graph/studio` exposes provisional options for the reconciliation view.
`Candidate.grade` and `Candidate.observations` show evidence supplied by the host.
`Candidate.ambiguousGroup` groups ordered link alternatives for inspection.
The `review` capability submits verdicts for entity matches.

The `download` capability supplies the export scope, optional evolution data and
download bytes. `StudioDataset.comparisonSummary` carries inventory coverage and
findings for the Gaps panel. The `dataset.comparison` name is reserved for the
future cancellable comparison reader. `onInspectFinding` receives the selected
finding ID.

### Draft Studio Navigator data source

`@sentropic/graph/studio/navigator` exposes the draft `studio-data/0` contract
and `createLocalSource` for an in-memory snapshot. Cut the snapshot for the
intended audience before serializing it or handing it to the reader. A snapshot
contains both directions of a link under the same opaque link ID. Replace the
reader for a new snapshot and restart any pagination from its new version.
