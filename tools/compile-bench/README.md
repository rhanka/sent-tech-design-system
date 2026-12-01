# compile-bench runner (L1c)

Tracked benchmark harness for the browser compile kit. It replaces the
temporary L1a sampler and the single-origin page driver: fixtures resolve
relative to this runner, Playwright comes from the lockfile, Chromium comes
from the installed browser or `--browser`, and two distinct loopback
hostnames serve the explicit asset inventory and the L1b authenticated
route on ephemeral ports.

## Run

```sh
npm run bench:compile-kit -- --engine preact --out <results-dir>
```

- `--engine` defaults to all shipped engines (today: `preact`). Unshipped
  engines (`svelte`, `vue`) are refused with the shipped list.
- `--out` is required and caller-supplied. Raw control JSON lands beside
  the versioned production report, never mixed into it.
- `--mode control|production|both|worker` (default `both`). `worker`
  reproduces the retired L1a worker medians for the L1b sampler reuse.
- `--browser <path>` pins Chromium; otherwise the runner uses the
  Playwright registry install or the newest cached build.
- `--assets <dir>` serves extra tenant assets on origin A (inventory-logged).
- `--fixture-manifest <file>` replays tenant fixtures (paths resolved
  relative to the manifest) through the same worker plus mounted-frame path.
- `--kit-dir <dir>` points at the built kit (default: the checkout's
  `packages/compile-kit`). `--runs <n>` sets the fresh-context count.
- `--base-kit-dir <dir>` interleaves candidate/base worker runs per size in
  one browser session and co-writes `compile-kit-l1c-base.json`: the
  same-job ratio gate compares the co-written pair (`check.mjs --report …
  --base …`). Below 2 ms per operation the ratio carries no signal and the
  deterministic counters (zero compiler invocations, stable repeat digests,
  changed key on edit) decide instead.

Control mode verifies the immutable 30 November `RESULTS.json` by its
SHA-256 (`1fcbb0…dc48ae`), hash-checks the four pinned ESM vendor bundles
and replays the historical S/M/L medians. Wasm binaries are download-cost
rows only and are not re-executed. Production mode drives
`{v:1,id,op:"compile",request}` against the built kit and the actual frame:
S/M/L medians, two-origin delivery with denials, mounted signal interaction,
offline edit, refusal, disposal and latest-edit behavior.

`src/check.mjs --report <report> [--base <base>] [--kit-digests <digests>]`
is the acceptance gate (exit 1 on any miss): owner bounds on row medians,
required rows with raw spread, zero per-edit network, key change and repeat
stability, zero compiler invocations, distinct origins, frame plus
refusal/disposal checks, digest binding and optional same-job ratios
(candidate/base ≤ 1.20, hot/cold ≤ 1).

## Distribute

```sh
node tools/compile-bench/src/dist-artifact.mjs --out <dir>
```

Stages `compile-bench-runner-<rev>` (runner CLI, pinned controls, built kit
dist/fixtures/preview/scripts) plus `ARTIFACT.json` (revision, kit and pack
digests, playwright-core version and integrity from the root lockfile) and
packs it as a `.tgz`. Tenant jobs install that one dependency, point
`--kit-dir` at the staged kit and run with their own manifest and matching
kit. No DS checkout per view PR.
