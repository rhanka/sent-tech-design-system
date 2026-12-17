/**
 * The five-port browser parity gate: run every port's mount witness in both
 * modes, then compare the five chevrons side by side.
 *
 * `dev-mount.mjs` (the four compiled ports) and
 * `packages/components-svelte/tests/packaging/dev-mount.mjs` each answer for
 * one port. Neither can answer the question the review asked — *do the five
 * ports render the same chevron, with the same computed stroke* — because that
 * is a comparison, and a comparison needs all five measurements in one place.
 * This runner produces them:
 *
 *   react, preact, svelte, vue, angular   ×   vite, esbuild   = 10 witnesses
 *
 * Each witness writes its report as JSON (`--json`), this module reads the
 * chevron row out of each, and `compareChevronTable` holds them to
 * `chevron-parity.mjs`: identical box, path and stroke everywhere; the token
 * stroke 3px where the package's own `Icon` draws the chevron (Vue, Angular)
 * and 2.25px where lucide's own component does (React, Preact, Svelte). A port
 * that pins `stroke-width` on the SVG (Angular did, before #449: an explicit
 * `[strokeWidth]="2.25"` marks the icon `data-st-icon-stroke="prop"` and opts
 * it out of the token) fails here, and so does a mode that disagrees with the
 * other mode of the same port.
 *
 * Usage:
 *   node scripts/consumer-witness/parity.mjs                     # the ten runs
 *   node scripts/consumer-witness/parity.mjs --ports react,vue   # a shard's own
 *   node scripts/consumer-witness/parity.mjs --modes vite
 *   node scripts/consumer-witness/parity.mjs --workspaces "<matrix list>" --github-output "$GITHUB_OUTPUT"
 *
 * Browser: `ST_CDP_ENDPOINT` to attach to a running Chromium, `CHROME_BIN` to
 * launch one per witness. Exit 0 when every run passes and the table agrees, 1
 * otherwise.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CHEVRON, CHEVRON_PORTS, THEME_STROKE, UNTHEMED_STROKE } from "./chevron-parity.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..", "..");

/** The five ports, in the order the reports list them. */
export const PORTS = ["react", "preact", "svelte", "vue", "angular"];
export const MODES = ["vite", "esbuild"];

/** The workspace that ships each port — how CI knows which shard owns a port. */
export const WORKSPACES = {
  "@sentropic/design-system-react": "react",
  "@sentropic/design-system-preact": "preact",
  "@sentropic/design-system-svelte": "svelte",
  "@sentropic/design-system-vue": "vue",
  "@sentropic/design-system-angular": "angular"
};

/** The ports a shard's comma-separated workspace list owns. */
export function portsOfWorkspaces(list) {
  const seen = new Set();
  for (const entry of String(list ?? "").split(",")) {
    const port = WORKSPACES[entry.trim()];
    if (port) seen.add(port);
  }
  return PORTS.filter((port) => seen.has(port));
}

/** The witness script that speaks for a port, and the arguments it needs. */
export function witnessFor(port, repoRoot = REPO_ROOT) {
  if (port === "svelte") {
    return {
      script: path.join(repoRoot, "packages", "components-svelte", "tests", "packaging", "dev-mount.mjs"),
      args: (mode, json) => ["--mode", mode, "--json", json]
    };
  }
  return {
    script: path.join(repoRoot, "scripts", "consumer-witness", "dev-mount.mjs"),
    args: (mode, json) => ["--framework", port, "--mode", mode, "--json", json]
  };
}

/** One entry per (port, mode): the run list, with the JSON each one writes. */
export function plan({ ports = PORTS, modes = MODES, repoRoot = REPO_ROOT, outDir } = {}) {
  if (!outDir) throw new Error("plan() needs an outDir");
  const runs = [];
  for (const port of ports) {
    if (!PORTS.includes(port)) throw new Error(`unknown port ${port}`);
    const witness = witnessFor(port, repoRoot);
    for (const mode of modes) {
      if (!MODES.includes(mode)) throw new Error(`unknown mode ${mode}`);
      const json = path.join(outDir, `${port}-${mode}.json`);
      runs.push({ port, mode, json, script: witness.script, args: [witness.script, ...witness.args(mode, json)] });
    }
  }
  return runs;
}

/**
 * Verify that a witness JSON report actually speaks for the `(port, mode)` this
 * run requested: a driver accidentally running Vite twice (or swapping two
 * ports' reports) must fail here instead of inheriting `run.port` / `run.mode`.
 */
export function validateReportIdentity(run, report) {
  const problems = [];
  const label = `${run.port}/${run.mode}`;
  if (!report || typeof report !== "object") {
    problems.push(`${label}: missing or unreadable report`);
    return problems;
  }
  if (report.mode !== run.mode) {
    problems.push(
      `${label}: report identity mismatch — expected mode ${JSON.stringify(run.mode)}, got ${JSON.stringify(report.mode ?? null)}`
    );
  }
  const reportedPort = report.chevron?.port ?? null;
  if (reportedPort !== run.port) {
    problems.push(
      `${label}: report identity mismatch — expected chevron.port ${JSON.stringify(run.port)}, got ${JSON.stringify(reportedPort)}`
    );
  }
  return problems;
}

/**
 * The comparison. `rows` are `{ port, mode, chevron }`, where `chevron` is the
 * `chevronRow()` the witness measured — or the raw pins, which are read here.
 */
export function compareChevronTable(rows, { ports = null, modes = null } = {}) {
  const problems = [];
  const expectedPorts = ports ?? [...new Set(rows.map((row) => row.port))];
  const expectedModes = modes ?? MODES;
  const normalised = rows.map((row) => ({ port: row.port, mode: row.mode, chevron: chevronOf(row), report: row.report ?? null }));

  // 1. every (port, mode) ran exactly once: a missing run is not a pass.
  for (const port of expectedPorts) {
    for (const mode of expectedModes) {
      const matching = normalised.filter((row) => row.port === port && row.mode === mode);
      if (matching.length === 0) problems.push(`missing run: ${port}/${mode} produced no measurement`);
      if (matching.length > 1) problems.push(`duplicate run: ${port}/${mode} produced ${matching.length} measurements`);
    }
  }
  for (const row of normalised) {
    if (!PORTS.includes(row.port)) problems.push(`unknown port in the table: ${row.port}`);
    if (!CHEVRON_PORTS[row.port]) problems.push(`no chevron expectation declared for ${row.port}`);
    if (row.report) {
      problems.push(...validateReportIdentity(row, row.report));
    } else if (row.chevron?.port !== undefined && row.chevron.port !== row.port) {
      problems.push(
        `${row.port}/${row.mode}: report identity mismatch — expected chevron.port ${JSON.stringify(row.port)}, got ${JSON.stringify(row.chevron.port)}`
      );
    }
  }

  // 2. the render is one fact: identical box, path and stroke in every port and
  //    both modes. This is what makes the five ports the same control.
  for (const field of ["box", "path", "stroke"]) {
    const values = [...new Set(normalised.map((row) => row.chevron?.[field] ?? null))];
    if (values.length > 1) {
      const detail = normalised.map((row) => `${row.port}/${row.mode}=${JSON.stringify(row.chevron?.[field] ?? null)}`).join(", ");
      problems.push(`chevron ${field} diverges across the ports: ${detail}`);
    } else if (values[0] !== CHEVRON[field]) {
      problems.push(`chevron ${field}: every port reported ${JSON.stringify(values[0])}, expected ${JSON.stringify(CHEVRON[field])}`);
    }
  }

  // 3. the two modes of one port must agree: a dev server and a production
  //    bundle that compute different strokes mean a build step changed the
  //    visuals.
  for (const port of expectedPorts) {
    const perMode = normalised.filter((row) => row.port === port);
    if (perMode.length < 2) continue;
    for (const field of ["box", "path", "stroke", "tokenStroke"]) {
      const values = [...new Set(perMode.map((row) => row.chevron?.[field] ?? null))];
      if (values.length > 1) {
        const detail = perMode.map((row) => `${row.mode}=${JSON.stringify(row.chevron?.[field] ?? null)}`).join(", ");
        problems.push(`${port}: the two modes disagree on the chevron ${field}: ${detail}`);
      }
    }
  }

  // 4. the themed stroke, per port: 3px where the package's own Icon draws the
  //    chevron, 2.25px where lucide's component does. This is the assertion the
  //    Angular port failed before #449.
  for (const row of normalised) {
    const expectation = CHEVRON_PORTS[row.port];
    if (!expectation) continue;
    const measured = row.chevron?.tokenStroke ?? null;
    const expected = expectation.themed ? THEME_STROKE : UNTHEMED_STROKE;
    if (measured !== expected) {
      problems.push(
        `${row.port}/${row.mode}: chevron token stroke is ${JSON.stringify(measured)}, expected ${expected} ` +
          `(${expectation.drawnBy} ${expectation.themed ? "follows" : "cannot follow"} --st-component-icon-strokeWidth)`
      );
    }
    if (row.chevron?.themed !== undefined && row.chevron.themed !== expectation.themed) {
      problems.push(
        `${row.port}/${row.mode}: the report says themed=${row.chevron.themed}, ` +
          `but chevron-parity.mjs declares ${expectation.themed} — the table and the witness disagree`
      );
    }
  }
  return problems;
}

/** Read a chevron row out of whatever the witness wrote. */
function chevronOf(row) {
  if (row.chevron) return row.chevron;
  const pins = row.pins ?? {};
  return {
    port: row.port,
    box: pins.chevronBox ?? null,
    path: pins.chevronPath ?? null,
    stroke: pins.chevronStroke ?? null,
    tokenStroke: pins.chevronTokenStroke ?? null
  };
}

/** The table, as it is printed and as the report quotes it. */
export function formatTable(rows) {
  const header = ["port", "mode", "box", "path", "stroke", "themed stroke"];
  const body = rows.map((row) => {
    const chevron = chevronOf(row);
    return [
      row.port,
      row.mode,
      String(chevron.box ?? "-"),
      String(chevron.path ?? "-"),
      String(chevron.stroke ?? "-"),
      String(chevron.tokenStroke ?? "-")
    ];
  });
  const widths = header.map((cell, index) => Math.max(cell.length, ...body.map((line) => line[index].length)));
  const render = (line) => line.map((cell, index) => cell.padEnd(widths[index])).join("  ");
  return [render(header), widths.map((width) => "-".repeat(width)).join("  "), ...body.map(render)].join("\n");
}

/* ------------------------------------------------------------------ runner */

function parseArgs(argv) {
  const args = new Map();
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const body = token.slice(2);
    // `--name=value` as well as `--name value`: CI writes the first form
    // (`--workspaces="..."`, `--github-output "$GITHUB_OUTPUT"`), and a runner
    // that only understood the second silently ran all ten witnesses instead of
    // resolving the shard's ports (measured: 23 bogus failures).
    const separator = body.indexOf("=");
    if (separator >= 0) {
      args.set(body.slice(0, separator), body.slice(separator + 1));
      continue;
    }
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      args.set(body, true);
    } else {
      args.set(body, next);
      index += 1;
    }
  }
  return args;
}

function runWitness(run, { timeoutMs = 300_000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, run.args, { cwd: REPO_ROOT, env: process.env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, ms: Date.now() - started });
    });
  });
}

function readReport(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Run one witness and read the report it wrote.
 *
 * The report file is removed BEFORE the spawn. `--out` can name a directory a
 * previous run already filled (a local re-run, a retried job), and a stale JSON
 * whose identity happens to match this `(port, mode)` would otherwise be read as
 * this run's measurement: a witness that wrote nothing at all would score green
 * on a report it did not produce. Removing it first makes "the witness wrote no
 * report" a failure again, whatever `--out` held.
 */
export async function witnessRun(run, { spawnWitness = runWitness } = {}) {
  rmSync(run.json, { force: true });
  const result = await spawnWitness(run);
  const report = readReport(run.json);
  return {
    result,
    report,
    identityProblems: report ? validateReportIdentity(run, report) : [],
    failed: result.code !== 0 || !report
  };
}

async function main() {
  const args = parseArgs(process.argv);

  // The CI helper: map a shard's workspace list to the ports it owns, so the
  // gate runs only where a port is built and costs nothing elsewhere.
  if (args.has("workspaces")) {
    const ports = portsOfWorkspaces(args.get("workspaces"));
    for (const entry of `ports=${ports.join(",")}`.split("\n")) {
      if (args.has("github-output")) appendFileSync(String(args.get("github-output")), `${entry}\n`);
      else console.log(entry);
    }
    process.exitCode = 0;
    return;
  }

  const ports = args.has("ports") ? String(args.get("ports")).split(",").filter(Boolean) : PORTS;
  const modes = args.has("modes") ? String(args.get("modes")).split(",").filter(Boolean) : MODES;
  const outDir = args.has("out") ? String(args.get("out")) : mkdtempSync(path.join(tmpdir(), "st-parity-"));
  mkdirSync(outDir, { recursive: true });

  const runs = plan({ ports, modes, outDir });
  console.log(`consumer-witness parity: ${runs.length} run(s) — ${ports.join(", ")} × ${modes.join(", ")}`);
  console.log(`  browser: ${process.env.ST_CDP_ENDPOINT ? `attached to ${process.env.ST_CDP_ENDPOINT}` : `launched from ${process.env.CHROME_BIN ?? "(candidate paths)"}`}`);

  const rows = [];
  const problems = [];
  const startedAt = Date.now();
  for (const run of runs) {
    const label = `${run.port}/${run.mode}`;
    const { result, report, identityProblems, failed } = await witnessRun(run);
    for (const problem of identityProblems) problems.push(problem);
    if (report && identityProblems.length === 0) {
      rows.push({ port: run.port, mode: run.mode, chevron: report.chevron ?? null, report });
    }
    if (failed) {
      problems.push(`${label}: witness ${result.signal ? `killed by ${result.signal}` : `exited ${result.code}`} after ${result.ms} ms`);
      const tail = `${result.stdout}\n${result.stderr}`.trim().split("\n").slice(-40).join("\n");
      console.error(`FAIL ${label} (${result.ms} ms)\n${tail}\n`);
    } else {
      const findings = [...identityProblems, ...(report.problems ?? [])];
      for (const finding of report.problems ?? []) problems.push(`${label}: ${finding}`);
      console.log(`${findings.length === 0 ? "ok  " : "FAIL"} ${label.padEnd(16)} ${String(result.ms).padStart(6)} ms`);
      for (const finding of findings) console.error(`     ${finding}`);
    }
  }
  const elapsed = Date.now() - startedAt;

  const comparison = compareChevronTable(rows, { ports, modes });
  for (const problem of comparison) problems.push(`parity: ${problem}`);

  console.log(`\n${formatTable(rows)}\n`);
  if (problems.length > 0) {
    console.error(`consumer-witness parity failed (${problems.length} problem(s), ${elapsed} ms):`);
    for (const problem of problems) console.error(`  - ${problem}`);
  } else {
    console.log(`consumer-witness parity passed: ${runs.length} run(s) in ${elapsed} ms, the five ports agree on the chevron`);
  }
  console.log(`  reports: ${outDir}`);

  if (args.has("json")) {
    const file = String(args.get("json"));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify(
        {
          ports,
          modes,
          elapsedMs: elapsed,
          rows: rows.map((row) => ({ port: row.port, mode: row.mode, chevron: chevronOf(row) })),
          runs: runs.map((run) => ({ port: run.port, mode: run.mode, json: run.json })),
          problems
        },
        null,
        2
      )
    );
  }
  if (!args.has("out") && !args.has("keep")) rmSync(outDir, { recursive: true, force: true });
  process.exitCode = problems.length === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  await main();
}
