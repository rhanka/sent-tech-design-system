# Remote and Pages offline preview

The preview uses this worktree's Svelte components, the adjacent `../header-mobile/packages/chat-ui/src` checkout, and the existing dependencies of the design system checkout. The fixture host keeps all service actions local. The outer review controls switch the product and viewport.

Run from the root of the `site-bar` worktree. The output directory is `../../ds-lane/maquette`. It contains `bar/inter-latin-wght-normal.woff2`, its `Inter-LICENSE.txt`, and the `captures` directory. The reference images are in the adjacent `header-design` directory.

```sh
export TMPDIR="$PWD/../../ds-lane/maquette/.browser"
rtk mkdir -p "$TMPDIR"
rtk nice -n 10 node tools/site-bar/build.mjs
rtk nice -n 10 node tools/site-bar/play.mjs
rtk nice -n 10 node tools/site-bar/capture.mjs
rtk nice -n 10 node tools/site-bar/compare.mjs
```

The build writes `remote.next.html` beside the playable file. After checking the candidate, rename it locally.

```sh
rtk mv -f ../../ds-lane/maquette/remote.next.html ../../ds-lane/maquette/remote.html
rtk nice -n 10 node tools/site-bar/play.mjs final
rtk nice -n 10 node tools/site-bar/capture.mjs final
rtk nice -n 10 node tools/site-bar/compare.mjs
```

`play.mjs` opens the document offline from disk in Chromium. It exercises touch, pointer and keyboard controls at 390 × 844 and 1440 × 900 in light and dark modes. It records the scenarios in `captures/gestures.json`. The product viewport excludes the external review controls.

`capture.mjs` measures the header, tree and messages and saves `captures/measures.json`. Inspect the screenshots and both same-scale reference comparisons in `captures/` after each run.
