# Remote and Pages offline preview

The preview uses this worktree's Svelte components, the adjacent `../header-mobile/packages/chat-ui/src` and `../header-mobile/packages/llm-mesh/src` sources, and the existing dependencies of the design system checkout. The fixture host keeps all service actions local. The outer review controls switch the product and viewport.

Run from the root of the `site-bar` worktree. The output directory is `../../ds-lane/maquette`. Inputs include `bar/inter-latin-wght-normal.woff2`, its `Inter-LICENSE.txt`, the three supplied images in `logos/{muse,agy,vibe}.svg`, and `remote-v1-1129.html`. The owner references are in this directory and the adjacent `header-design` directory. No service or installation is needed.

```sh
export TMPDIR="$PWD/../../ds-lane/maquette/.browser"
rtk mkdir -p "$TMPDIR"
rtk nice -n 10 node tools/site-bar/capture.mjs approved
rtk nice -n 10 node tools/site-bar/build.mjs
rtk nice -n 10 node tools/site-bar/play.mjs
rtk nice -n 10 node tools/site-bar/capture.mjs
rtk nice -n 10 node tools/site-bar/compare.mjs
```

The build writes `remote.next.html` beside the playable file. For an isolated request-card review, pass `cards` to the build and each check. That mode uses `remote-cartes.html` and keeps evidence under `captures-2/cartes/`. The build never replaces the playable file. After checking a candidate, rename it locally.

```sh
rtk mv -f ../../ds-lane/maquette/remote.next.html ../../ds-lane/maquette/remote.html
rtk nice -n 10 node tools/site-bar/play.mjs final
rtk nice -n 10 node tools/site-bar/capture.mjs final
rtk nice -n 10 node tools/site-bar/compare.mjs
```

`play.mjs` opens the document offline from disk in Chromium. It exercises touch, pointer and keyboard controls at 360 × 800, 390 × 844 and 1440 × 900 in light and dark modes. It checks every model and effort list against the source catalogue and records the scenarios in `captures-2/gestures.json`. The product viewport excludes the external review controls.

Run `play.mjs cards` and `capture.mjs cards` before `compare.mjs cards`. The comparison uses the existing `captures-2/remote-*.png` images from the earlier navigation review. To check the identical file after the handoff while retaining those images, use `play.mjs final cards` and `capture.mjs final cards`. The three-question example is in `conductor · ds` and the single question is in `conductor · sentbase`.

The full replay saves each completed size and theme to `gestures.json`. After an interruption, append `resume` to the same play command to continue with the first missing case. It checks the file path and SHA-256 first. A finished replay has six cases. Start a fresh run after changing the test script.

The catalogue has no publication dates. When it adds models, update the date order in `models.js` from the history of `packages/llm-mesh/src/catalog.ts`. The profile list and the reasoning options are read directly at build time.

`capture.mjs` measures the header, tree and messages and saves `captures-2/measures.json`. `compare.mjs` compares unchanged areas with the approved file, allowing two levels of antialiasing variation per channel. Inspect the screenshots, `pixels.json` and the same-scale reference comparisons in `captures-2/` after each run.
