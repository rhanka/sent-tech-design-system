# Reading Room

Open `/components/ontology-graph` from the Ontology Explorer or ForceGraph docs. This is a read-only demonstration of a [VOWL 2](https://doi.org/10.1007/978-3-319-13704-9_21) subset. All declarations belong to a synthetic vocabulary. The page uses the Explorer graph slot and leaves its public view choices unchanged.

## Try the graph

- Start at Book and follow Volume. Return restores Book in the same circle.
- Select **holds**. The endpoint context is Library. The property card gives the domain and range separately. They describe a signature and make no assertion about a particular book.
- Select each string rectangle to compare the two uses of the same datatype. With datatypes hidden, both terminals disappear. Hiding disjointness removes one additional path. Neither switch changes a declaration.
- Use Read for full-size text, scroll to explore and Fit for an overview. Use arrow keys for spatial navigation or Page Up and Page Down for record order. Press Space or Enter to select. Ctrl or Command + K opens class search. The index also lists the four properties and four class axioms.

## Verify a change

Build Diagram Core and Diagram Canvas before the docs. The server load uses the pinned `@sentropic/graph/processing` entry once and prepares both languages. A missing route, obscured label or folded incident row fails preparation. The client changes visibility, scale and selection on the prepared scene.

From the repository root, run `node apps/docs/scripts/ontology-graph.mjs <docs-origin> <evidence-directory>` against a built docs preview with the Sent Tech theme. Use an absolute directory outside the repository for captures. The script uses one Chromium page at a time. It checks both palettes against the resolved Chromium 148 digest, exercises navigation and compares rendered text bounds with the prepared shapes.
