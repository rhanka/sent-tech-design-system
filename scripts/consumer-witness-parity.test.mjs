/**
 * The five-port browser parity table — the comparison half of the consumer
 * witnesses.
 *
 * `scripts/consumer-witness/parity.mjs` runs each port's mount witness in both
 * modes (a Vite dev server and an esbuild production bundle) and compares the
 * five chevrons. Two things can go wrong with such a gate and both are invisible
 * in a green run, so both are pinned here:
 *
 * 1. **a port silently stops being covered** — the plan is checked to hold every
 *    port in every mode, each pointing at a witness script that exists;
 * 2. **the comparison is too permissive** — the fixtures are the real failures
 *    this table exists to catch: Angular before #449 (an explicit
 *    `[strokeWidth]="2.25"` marked the chevron `data-st-icon-stroke="prop"`, so
 *    the stroke token could not reach it and the themed stroke stayed 2.25px
 *    where Vue's went to 3px), a build step that changes the stroke between the
 *    two modes, and a port whose glyph is a different path.
 *
 * Runs under `node --test scripts/*.test.mjs`, the repository guard step, so it
 * needs no browser: it checks the comparison, and CI runs the witnesses.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { CHEVRON } from "./consumer-witness/chevron-parity.mjs";
import {
  MODES,
  PORTS,
  REPO_ROOT,
  compareChevronTable,
  formatTable,
  plan,
  portsOfWorkspaces,
  validateReportIdentity,
  witnessFor,
  witnessRun
} from "./consumer-witness/parity.mjs";

/**
 * The table as measured on this branch, all ten runs, in the runners's order.
 * Kept as literals on purpose: a test that read a live report would pass on a
 * machine where the witnesses never ran.
 */
const MEASURED = [
  { port: "react", mode: "vite", chevron: row("react", false, "2.25px") },
  { port: "react", mode: "esbuild", chevron: row("react", false, "2.25px") },
  { port: "preact", mode: "vite", chevron: row("preact", false, "2.25px") },
  { port: "preact", mode: "esbuild", chevron: row("preact", false, "2.25px") },
  { port: "svelte", mode: "vite", chevron: row("svelte", false, "2.25px") },
  { port: "svelte", mode: "esbuild", chevron: row("svelte", false, "2.25px") },
  { port: "vue", mode: "vite", chevron: row("vue", true, "3px") },
  { port: "vue", mode: "esbuild", chevron: row("vue", true, "3px") },
  { port: "angular", mode: "vite", chevron: row("angular", true, "3px") },
  { port: "angular", mode: "esbuild", chevron: row("angular", true, "3px") }
];

function row(port, themed, tokenStroke, overrides = {}) {
  return {
    port,
    box: CHEVRON.box,
    path: CHEVRON.path,
    stroke: CHEVRON.stroke,
    tokenStroke,
    themed,
    ...overrides
  };
}

test("the plan runs every port in both modes, against a witness that exists", () => {
  const runs = plan({ outDir: "/tmp/parity-out" });
  assert.deepEqual(
    runs.map((run) => `${run.port}/${run.mode}`),
    PORTS.flatMap((port) => MODES.map((mode) => `${port}/${mode}`)),
    "the plan must hold one run per (port, mode)"
  );
  assert.equal(runs.length, PORTS.length * MODES.length);
  for (const run of runs) {
    assert.ok(existsSync(run.script), `${run.port}: witness script missing at ${run.script}`);
    const documented = witnessFor(run.port, REPO_ROOT).args(run.mode, run.json);
    assert.deepEqual(run.args, [run.script, ...documented]);
    assert.ok(
      run.args.includes(run.mode) && run.args.includes(run.json),
      `${run.port}/${run.mode}: the witness is not asked for this mode and this report`
    );
    assert.equal(
      new Set(runs.map((entry) => entry.json)).size,
      runs.length,
      "every run needs its own report file, or the second run would overwrite the first"
    );
  }
});

test("a shard's workspace list names the ports it owns", () => {
  assert.deepEqual(portsOfWorkspaces("@sentropic/design-system-vue,@sentropic/design-system-react"), ["react", "vue"]);
  assert.deepEqual(portsOfWorkspaces("@sentropic/design-system-svelte"), ["svelte"]);
  // Port order is the runner's, not the list's, so the table reads the same way.
  assert.deepEqual(
    portsOfWorkspaces("@sentropic/design-system-angular,@sentropic/design-system-preact"),
    ["preact", "angular"]
  );
  assert.deepEqual(portsOfWorkspaces("@sentropic/design-system-review-core,@sentropic/diagram-canvas"), []);
  assert.deepEqual(portsOfWorkspaces(""), []);
  assert.deepEqual(portsOfWorkspaces(undefined), []);
});

test("the measured table agrees: same box, path, stroke, and the themed stroke where the Icon draws", () => {
  assert.deepEqual(compareChevronTable(MEASURED), []);
  assert.match(formatTable(MEASURED), /angular\s+esbuild\s+18\s+m6 9 6 6 6-6\s+2\.25px\s+3px/);
});

test("Angular before #449 fails: the chevron opted out of the stroke token", () => {
  // `[strokeWidth]="2.25"` made Icon write `data-st-icon-stroke="prop"`, which
  // the `@layer st-icon` rule excludes — so the token's 3px never arrived and
  // the chevron computed 2.25px while Vue's computed 3px.
  const before = [
    { port: "vue", mode: "vite", chevron: row("vue", true, "3px") },
    { port: "angular", mode: "vite", chevron: row("angular", true, "2.25px") }
  ];
  const problems = compareChevronTable(before, { ports: ["vue", "angular"], modes: ["vite"] });
  assert.ok(
    problems.some((problem) => /angular\/vite: chevron token stroke is "2\.25px", expected 3px/.test(problem)),
    `expected the token-stroke divergence, got: ${JSON.stringify(problems, null, 2)}`
  );
});

test("a report that disagrees with the declared ownership fails", () => {
  const problems = compareChevronTable(
    [{ port: "angular", mode: "vite", chevron: row("angular", false, "3px") }],
    { ports: ["angular"], modes: ["vite"] }
  );
  assert.ok(
    problems.some((problem) => /the report says themed=false, but chevron-parity\.mjs declares true/.test(problem)),
    `expected the ownership disagreement, got: ${JSON.stringify(problems, null, 2)}`
  );
});

test("a build step that changes the stroke between the two modes fails", () => {
  const problems = compareChevronTable(
    [
      { port: "vue", mode: "vite", chevron: row("vue", true, "3px") },
      { port: "vue", mode: "esbuild", chevron: row("vue", true, "3px", { stroke: "2px" }) }
    ],
    { ports: ["vue"], modes: ["vite", "esbuild"] }
  );
  assert.ok(
    problems.some((problem) => /vue: the two modes disagree on the chevron stroke: vite="2\.25px", esbuild="2px"/.test(problem)),
    `expected the mode disagreement, got: ${JSON.stringify(problems, null, 2)}`
  );
});

test("a missing run is not a pass", () => {
  const partial = MEASURED.filter((entry) => !(entry.port === "svelte" && entry.mode === "esbuild"));
  const problems = compareChevronTable(partial, { ports: PORTS, modes: MODES });
  assert.ok(
    problems.some((problem) => /missing run: svelte\/esbuild produced no measurement/.test(problem)),
    `expected the missing run, got: ${JSON.stringify(problems, null, 2)}`
  );
});

test("a port whose glyph is a different path fails", () => {
  // The Accordion used to hand-write `<svg>` in the Angular port: same 18 box,
  // but `M6 9l6 6 6-6` (no space after the six) and a 1px stroke.
  const problems = compareChevronTable(
    [
      { port: "react", mode: "esbuild", chevron: row("react", false, "2.25px") },
      { port: "angular", mode: "esbuild", chevron: row("angular", true, "3px", { path: "M6 9l6 6 6-6" }) }
    ],
    { ports: ["react", "angular"], modes: ["esbuild"] }
  );
  assert.ok(
    problems.some((problem) => /chevron path diverges across the ports/.test(problem)),
    `expected the path divergence, got: ${JSON.stringify(problems, null, 2)}`
  );
});

test("the runner resolves a witness per port, svelte from its own package", () => {
  assert.match(witnessFor("svelte").script, /packages\/components-svelte\/tests\/packaging\/dev-mount\.mjs$/);
  assert.deepEqual(witnessFor("svelte").args("vite", "/tmp/r.json"), ["--mode", "vite", "--json", "/tmp/r.json"]);
  for (const port of ["react", "preact", "vue", "angular"]) {
    assert.match(witnessFor(port).script, /scripts\/consumer-witness\/dev-mount\.mjs$/);
    assert.deepEqual(witnessFor(port).args("esbuild", "/tmp/r.json"), [
      "--framework",
      port,
      "--mode",
      "esbuild",
      "--json",
      "/tmp/r.json"
    ]);
  }
  assert.equal(path.isAbsolute(witnessFor("react").script), true);
});

test("a stale report under a reused --out is not read as this run's measurement", async () => {
  // The reproduction: a `--out` directory a previous run filled, a witness that
  // writes nothing at all, and the old JSON whose identity matches the run. The
  // table used to score that as a green row off a report the run never produced.
  const work = mkdtempSync(path.join(tmpdir(), "st-parity-stale-"));
  try {
    const [run] = plan({ ports: ["react"], modes: ["vite"], outDir: work });
    writeFileSync(run.json, JSON.stringify({ mode: "vite", chevron: row("react", false, "2.25px") }));
    assert.equal(existsSync(run.json), true);

    const { report, identityProblems, failed } = await witnessRun(run, {
      // A no-op witness: exits 0, writes no report.
      spawnWitness: async () => ({ code: 0, signal: null, stdout: "", stderr: "", ms: 1 })
    });

    assert.equal(existsSync(run.json), false, "the previous run's report must be removed before the witness spawns");
    assert.equal(report, null, "a witness that wrote no report has no measurement");
    assert.deepEqual(identityProblems, []);
    assert.equal(failed, true, "no report is a failed run, not a row the comparison can read");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a report whose mode or chevron.port disagrees with the requested run fails", () => {
  // Driver accidentally executed Vite twice: the esbuild slot holds a vite report.
  const duplicateVite = [
    { port: "react", mode: "vite", chevron: row("react", false, "2.25px"), report: { mode: "vite", chevron: row("react", false, "2.25px") } },
    { port: "react", mode: "esbuild", chevron: row("react", false, "2.25px"), report: { mode: "vite", chevron: row("react", false, "2.25px") } }
  ];
  const modeProblems = compareChevronTable(duplicateVite, { ports: ["react"], modes: ["vite", "esbuild"] });
  assert.ok(
    modeProblems.some((problem) => /expected mode "esbuild", got "vite"/.test(problem)),
    `expected report.mode mismatch, got: ${JSON.stringify(modeProblems, null, 2)}`
  );

  // Report came from a different port than requested.
  const wrongPort = [
    { port: "vue", mode: "vite", chevron: row("angular", true, "3px"), report: { mode: "vite", chevron: row("angular", true, "3px") } }
  ];
  const portProblems = compareChevronTable(wrongPort, { ports: ["vue"], modes: ["vite"] });
  assert.ok(
    portProblems.some((problem) => /expected chevron\.port "vue", got "angular"/.test(problem)),
    `expected report.chevron.port mismatch, got: ${JSON.stringify(portProblems, null, 2)}`
  );

  // Direct validateReportIdentity checks: valid passes, missing fields fail.
  assert.deepEqual(
    validateReportIdentity({ port: "svelte", mode: "esbuild" }, { mode: "esbuild", chevron: row("svelte", false, "2.25px") }),
    []
  );
  const missingFields = validateReportIdentity({ port: "svelte", mode: "esbuild" }, { chevron: {} });
  assert.equal(missingFields.length, 2, `expected both mode and chevron.port failures, got: ${JSON.stringify(missingFields)}`);
});
