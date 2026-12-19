# Equipment loan pilot

The same French catalogue supplies the motivation and strategy views (2–13), two stream projections (22, 23), journey map (38), detailed journey (39), blueprint (40) and nested inventory process (58). The numbers refer to the [Visual Paradigm article](https://blog.visual-paradigm.com/fr/archimate-examples/). The scenarios, descriptions and scenes are original. Entry 1 is navigation, not a diagram. In 8 the generic EA element is the lending portal. The five questions in the margin of 10 are reader annotations, not semantic nodes.

With Core, Canvas, Elements and its Focus kit built in the worktree, run the preview from the workspace root. It uses the installed Elements exports and one sequential Chromium session.

```sh
RAYON_NUM_THREADS=2 nice -n 19 timeout 600 node packages/elements/examples/archimate/preview.mjs ./loan-preview
```

Open `index.html` for the comparisons, local column navigation, text tables and captures. Open `focus.html` for the offline kit with the same validated scenes and derived views. The local manifest describes the replay inputs. It is not a publication receipt.

## Authoring

- Use `stageShape: "chevron"` on individual value-stream stages in the document's diagram-presentation v2 entity map. Other stream cards keep their default silhouette. A stream containing stages retains its typed parent shape.
- For comparisons set `keepStageColumns: true` on that presentation and use stage-columns grids in ds-layout-hints v2. A child grid with `stage_columns: "inherit"` follows its parent's tracks. Use local tracks for independent groups, as in 23: each group fits its own cards and gutters rather than inheriting padding from neighbouring stages. A host must offer local overflow and a text equivalent. The comparison does both.
- Set a semantic association's target to the transfer's relation ID. The route is derived from its current shaft. A blocked attachment produces a route diagnostic.
- A typed container centres its title and places the fold button on the left. Tabbed groupings keep the button on the right. Set `align: "left"` or `foldSide: "right"` on an element to override these choices independently.
- In a grid with preserved columns, set `joinNext: true` on a grouping to meet its right neighbour halfway across the gutter, as in 10. Set `groupingEdge: "left"` or `"right"` on an outer card to make it flush with its grouping. Ordinary cards retain their padding.
- A typed parent uses `groupingContainment`. Only the actual Grouping concept carries a dashed frame and tab.
- Retain the diagram-presentation extension for replay. A stored ViewDocument alone omits stageShape. Focus re-derives it from the scene.
- A relation's presentation label follows its routed shaft. For a Grouping, bandLayer selects a themed lane, columnCount adds separators and layerLegend draws the business and application key.
- Repeated Notification and Portail placements in 39 have distinct scene IDs. Focus uses shared concept keys to highlight each pair. The comparison also highlights both Notifications.
- The pilot uses fixed grids to specify the available cells. The separate sheet adapter belongs to #457. Independent principles of equal size are ordered by the mean horizontal position of their goals.
- The preview writes each phone opening, a 390-all capture of its scrollable surface and one 390-cN capture for each column stop in both themes.

### Reading size

The shared ArchiMate card uses an 18-unit type label, a 26-unit name and a 28-unit icon box. Dense views 5 and 23 set `archimateCardAspect: "4:3"` alongside `keepStageColumns` for taller cards. Other views use 16:9. At desktop fit the comparison reader reflows long names around the same vertical centre and scales the type to keep the r7 text sizes at 1440 px. Phone reading size uses the unmodified narrow export.

## Relationship labels

Set `label` and optionally `labelPlacement` in the `relations` map of `sentropic:diagram-presentation` v2, keyed by relation or occurrence. For example, view 39 uses:

```json
{
  "relations": {
    "relation:loanDesk.borrower": { "label": "serving" },
    "relation:member.borrower": { "label": "assignment", "labelPlacement": "offset" }
  }
}
```

- `on-link` (default): the r7 pill interrupts a straight stretch of shaft, preferring its centre. The outline matches the link stroke.
- `beside`: place the pill next to the shaft, starting 10 scene units away.
- `offset`: leave at least 40 units between shaft and pill. This lets the longer assignment caption clear Camille and Emprunteur without changing their spacing.

Placement runs after routing; removing captions does not move boxes or links. The solver checks cards, frames, other labels, shafts and arrowheads. If no inline interval fits, it tries beside the link. Side placement searches both sides, slides towards the ends and tries greater distances before falling back to the margin. These are placement policies, not pixel coordinates.

## Reading the comparison

Use **Libellés des liens** to hide or restore the relationship pills. Their placement uses the final routes, including the branches to transfer midpoints. The scene label layer supplies the outline and text in the static SVG and the live readers.

View 23 shows its 25 capabilities once. **Taille de lecture** switches to the scrollable sheet. On phones, **Colonne** takes the reader to each stop.

The targeted test in `tests/archimate-vp.test.ts` checks all 18 projections at 1440 and 390. It checks segment lengths before the painter rounds bends and trims arrowheads. It also checks the positions of labels against cards, frames, shafts and arrowheads.
