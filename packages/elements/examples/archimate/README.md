# Equipment loan pilot

The same French catalogue supplies the two stream projections (22, 23), journey map (38), detailed journey (39), blueprint (40) and nested inventory process (58). The numbers refer to the [Visual Paradigm article](https://blog.visual-paradigm.com/fr/archimate-examples/). The scenarios, descriptions and scenes are original.

With Core, Canvas, Elements and its Focus kit built in the worktree, run the preview from the workspace root. It uses the installed Elements exports and one sequential Chromium session.

```sh
RAYON_NUM_THREADS=2 nice -n 19 timeout 600 node packages/elements/examples/archimate/preview.mjs ./loan-preview
```

Open `index.html` for the comparisons, local column navigation, text tables and captures. Open `focus.html` for the offline kit with the same validated scenes and derived views. The local manifest describes the replay inputs. It is not a publication receipt.

## Authoring

- Use `stageShape: "chevron"` on individual value-stream stages in the document's diagram-presentation v2 entity map. Other stream cards keep their default silhouette. A stream containing stages retains its typed parent shape.
- For comparisons set `keepStageColumns: true` on that presentation and use stage-columns grids in ds-layout-hints v2. A child grid with `stage_columns: "inherit"` follows its parent's tracks. A host must offer local overflow and a text equivalent. The comparison does both.
- Set a semantic association's target to the transfer's relation ID. The route is derived from its current shaft. A blocked attachment produces a route diagnostic.
- A typed parent uses `groupingContainment`. Only the actual Grouping concept carries a dashed frame and tab.
- Retain the diagram-presentation extension for replay. A stored ViewDocument alone omits stageShape. Focus re-derives it from the scene.
- A relation's presentation label follows its routed shaft. For a Grouping, bandLayer selects a themed lane, columnCount adds separators and layerLegend draws the business and application key.
- Repeated Notification and Portail placements in 39 have distinct scene IDs. Focus uses shared concept keys to highlight each pair. The comparison also highlights both Notifications.
- The #457 sheet adapter is internal. The pilot grids specify every cell and preserve the authored order.
- The preview writes each phone opening, a 390-all capture of its scrollable surface and one 390-cN capture for each column stop in both themes.

## Reading the comparison

Use **Libellés des liens** to hide or restore the relationship pills. Their placement uses the final routes, including the branches to transfer midpoints. The scene label layer supplies the outline and text in the static SVG and the live readers.

On desktop, view 23 keeps the complete sheet above two enlarged rows. The rows use the same SVG and split the capabilities in the gap before Retrait. **Taille de lecture** switches to the scrollable sheet. On phones, **Colonne** takes the reader to each stop.

The targeted test in `tests/archimate-vp.test.ts` checks all six projections at 1440 and 390. It checks segment lengths before the painter rounds bends and trims arrowheads. It also checks the positions of labels against cards, frames, shafts and arrowheads.
