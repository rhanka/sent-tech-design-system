#!/usr/bin/env bash
set -euo pipefail

export RAYON_NUM_THREADS=2 PLAYWRIGHT_WORKERS=1
mkdir -p "$PWD/tmp/r7-contract"
export TMPDIR="$PWD/tmp/r7-contract"
bin="$PWD/node_modules/.bin"

for pkg in diagram-core diagram-canvas diagram-codecs; do
  timeout 600 nice -n 19 "$bin/tsc" -p "packages/$pkg"
done

timeout 600 nice -n 19 "$bin/vitest" run --maxWorkers=2 --config packages/diagram-canvas/vitest.config.ts \
  r7Architecture.test.ts routeSpacing.test.ts connectorPath.test.ts firstPaintRegressions.test.ts \
  containerCompleteCards.test.ts fitToWindow.test.ts fixedRatioScroll.test.ts linkLegend.test.ts
# Keep unrelated unit work off the timing worker. The suite enforces its original budgets.
timeout 600 nice -n 19 "$bin/vitest" run --maxWorkers=2 --config packages/diagram-canvas/vitest.config.ts \
  --project cache-performance fold-click-perf.test.ts
timeout 600 nice -n 19 "$bin/vitest" run --maxWorkers=2 packages/elements/tests/r7-dossier-cards.test.ts
(
  cd packages/components-svelte
  timeout 600 nice -n 19 "$bin/vitest" run --maxWorkers=2 DiagramSceneFigure.connectors.test.ts
)
(
  cd packages/components-vue
  timeout 600 nice -n 19 "$bin/vitest" run --maxWorkers=2 DiagramSceneFigure.nonArchimateDom.test.ts diagram-connectors.test.ts
)
nice -n 19 timeout 600 node tools/r7-contract/regressions.mjs
nice -n 19 timeout 600 node tools/r7-contract/check.mjs
