# @sentropic/diagram-codecs

Static string codecs over one resolved diagram scene: a draw.io export and
the scene SVG. Pure-string, DOM-free — no DOM, no renderer, no framework,
one dependency (`@sentropic/diagram-canvas`, pinned exact).

```ts
import { toDrawio, toSvg } from "@sentropic/diagram-codecs";

// `scene` is the `resolveScene` output for one view state.
const drawio = toDrawio(scene, { metadata: "<opaque carrier payload>" });
const svg = toSvg(sceneInput); // re-export of `renderSceneSvg`
```

## `toDrawio(scene, options)`

Builds a draw.io `<mxfile>` document from the `resolveScene` output:

- **Shapes** — rounded rects. Cards carry the tint of their resolved
  category reference (a fixed pastel palette; an unnamed category hashes
  stably into it), zones use a neutral frame fill.
- **Containment** — an expanded zone becomes a draw.io container: its
  children are parented inside it with geometry relative to the container,
  so the nesting edits like nesting. A folded zone is one atomic box.
- **Edges** — connected between the ids they touch (source and target are
  kept), with their intermediate waypoints. Stroke style, dashes and
  arrowheads follow the DE-2 connector registry words the scene edges
  carry: `solid | dashed | dotted`, `arrow | none`, plus the emphasis
  colour/width axis. Dashes emit `dashPattern` from the registry dash
  array; `arrow` emits a filled triangle; `none` emits `endArrow=none`.
- **Metadata** — `options.metadata` is an optional opaque string written
  verbatim alongside the diagram in the `<mxfile>` (a
  `DiagramCodecsMetadata` CDATA block). Callers that embed a carrier
  payload own both its format and its round-trip check; the export never
  reads or interprets it.

The export is **static**: the geometry of the single view state passed in.
There is no live folding, no relayout, no edge regrouping — open it in
draw.io and edit the shapes; the fold state does not come back. Output is
byte-stable for the same scene object (no timestamps, no random ids).

## `toSvg`

`toSvg` is a re-export of `renderSceneSvg` from
`@sentropic/diagram-canvas/diagram-render`: the identical function, the
identical bytes, under the codecs name.

## Office / LibreOffice vector export

`toOfficeSvg(scene, options)` writes an **SVG 1.1 file that Microsoft Office
and LibreOffice both accept as editable shapes**, not a `.pptx`. Office
resolves none of the `var(--token, fallback)` colours and handles `<marker>`
arrowheads poorly, so this export resolves every colour to a concrete value
and draws every arrowhead as an explicit filled `<path>`. The output has no
`<style>`, no `var()`, no `foreignObject`, no `mask`/`filter`/`clipPath` and no
`url(#…)` reference.

```ts
import { canonicalSceneJson, fromOfficeSvg, toOfficeSvg } from "@sentropic/diagram-codecs";

const { svg, baseline } = toOfficeSvg(scene, {
  documentDigest: canonicalSceneJson(scene), // sha256 of the canonical document
  revision: 7,
  page: "16:9",            // "fit" (default) | "16:9" | "16:10" | "4:3"
  tokens: themeTokens,     // optional: resolves var() from the live theme
  fontFamily: "Inter, Arial, sans-serif",
});
```

Every painted element is one `<g>` in visual z-order carrying
`id="engram-…"`, `data-engram-kind` (`zone`, `card`, `folded-card`,
`legend-swatch`, `legend-text`, `edge`, `edge-poly`, `edge-label`) and a
`<title>`/`<desc>` pair naming the engram id — the object name and
description both products keep on import. A `<metadata id="sentropic-engram">`
block holds a JSON manifest: `{ schema: "sentropic.diagram-vector/1", profile,
documentDigest, revision, elements: [{ id, kind, bbox }] }`.

### Insert in Microsoft Office

PowerPoint, Word, Excel 365: **Insert > Pictures > This Device**, pick the
`.svg`, then right-click the picture and choose **Convert to Shape**. The
drawing becomes native shapes: text stays text, each element is separately
selectable, and the object name and alt text are the engram id. Office 2016
and older have no SVG import; there the file must be converted to EMF first
(see the note at the end of this section).

### Open in LibreOffice

Draw, Impress and Writer import the file as a picture. **Format > Break** (or
right-click > **Break**) splits it into editable shapes. LibreOffice keeps the
picture whole inside the document it saves: the `.odg` stores our SVG byte for
byte, so the manifest and every engram id survive a save there.

### What survives each path

| Path | Shapes editable | Engram ids | Manifest |
| --- | --- | --- | --- |
| Our file, untouched | — | yes (`<g id>`, `<title>`) | yes |
| LibreOffice, saved as `.odg` | after Break | yes (our bytes are stored inside) | yes |
| LibreOffice, re-exported to SVG | yes | no — the picture is flattened to paths | no |
| Office, Convert to Shape | yes | object name and alt text | no |

`fromOfficeSvg(source, baseline)` reads any of those files back and returns a
change list against the baseline the export produced: `renamed`, `moved`
(box before and after), `deleted`, `added` (a shape with no engram id), or
`unverified` when the manifest is gone and the ids cannot be proven. It
matches by engram id first, then by the group id, then by a unique
description, which is what a product leaves when it renames every group by
index. Python is not involved and no DOM is needed: the reader is a small
tolerant XML scanner.

EMF is out of scope here (lot 2), and only needed for Office versions older
than 2016, which cannot import SVG.

## What is not covered yet

Edge labels are not carried into the draw.io document; only shape text is
(the scene's edge labels stay on the SVG, Svelte and Vue targets). ERD
cardinality markers (extra marker geometry on `erd@1` edges) are not
drawn; those edges are emitted without a registry arrowhead, mirroring
`renderSceneSvg`, which also paints no `marker-end` for them.

## Publication

Published through `.github/workflows/diagram-codecs-publish.yml` on tags
`diagram-codecs-v<version>` (CI only; release order in `docs/release.md`:
diagram-core → diagram-canvas → svelte → diagram-codecs). The first
publish bootstraps with the owner's temporary `NPM_TOKEN` (npm only allows
declaring a trusted publisher on a package that already exists), then the
trusted publisher is declared and an OIDC validation publish follows; the
bootstrap step and its `DECLARED_TOKEN_BOOTSTRAPS` entry are removed after
that.
