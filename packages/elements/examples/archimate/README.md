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
- The two notification occurrences in 39 project one catalogue item to distinct scene entries. Their shared identity and selection belong to the example. Focus receives a separate entity ID per occurrence.
- The reviewed sheet adapter is available to placed-sheet callers. The pilot grids already specify every row and column. They use the shared routing safeguards and keep automatic ordering and row compaction off.
