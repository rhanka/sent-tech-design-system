// CLI argument parsing for the L1c bench runner. No workstation paths here:
// every path is either caller-supplied (--out, --browser, --assets,
// --fixture-manifest, --kit-dir) or resolved relative to this module.

const SHIPPED_ENGINES = ["preact"];
const ENGINE_PROFILE = { preact: "preact-htm.v1" };
const MODES = ["control", "production", "both", "worker"];

function fail(message) {
  throw new Error(`bench:compile-kit: ${message}`);
}

export function takeValue(argv, name) {
  const prefix = `--${name}=`;
  const joined = argv.find((arg) => arg.startsWith(prefix));
  if (joined !== undefined) return joined.slice(prefix.length);
  const flag = `--${name}`;
  const at = argv.indexOf(flag);
  if (at >= 0 && at + 1 < argv.length && !argv[at + 1].startsWith("--")) return argv[at + 1];
  return undefined;
}

export function parseArgs(argv) {
  const enginesRaw = takeValue(argv, "engine");
  const engines = enginesRaw === undefined
    ? [...SHIPPED_ENGINES]
    : enginesRaw.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
  if (engines.length === 0) fail("--engine needs at least one engine");
  for (const engine of engines) {
    if (!SHIPPED_ENGINES.includes(engine)) {
      fail(`engine "${engine}" is not shipped (shipped: ${SHIPPED_ENGINES.join(", ")})`);
    }
  }
  const mode = takeValue(argv, "mode") ?? "both";
  if (!MODES.includes(mode)) fail(`--mode must be one of ${MODES.join(", ")} (got "${mode}")`);
  const out = takeValue(argv, "out");
  if (out === undefined || out.length === 0) fail("--out <results-dir> is required");
  const baseKitDir = takeValue(argv, "base-kit-dir");
  const comparesBase = baseKitDir !== undefined && (mode === "production" || mode === "both");
  const defaultRuns = comparesBase ? 8 : 3;
  const runsRaw = takeValue(argv, "runs");
  const runs = runsRaw === undefined ? defaultRuns : Number.parseInt(runsRaw, 10);
  if (!Number.isInteger(runs) || runs < 1) fail("--runs must be a positive integer");
  const known = ["--engine", "--mode", "--out", "--browser", "--assets", "--fixture-manifest", "--kit-dir", "--base-kit-dir", "--runs"];
  const unknown = argv.find((arg) => {
    if (!arg.startsWith("--")) return false;
    const name = arg.slice(2).split("=", 1)[0];
    return !known.includes(`--${name}`);
  });
  if (unknown !== undefined) fail(`unknown flag "${unknown}"`);
  return {
    assets: takeValue(argv, "assets"),
    baseKitDir,
    browser: takeValue(argv, "browser"),
    engines,
    fixtureManifest: takeValue(argv, "fixture-manifest"),
    kitDir: takeValue(argv, "kit-dir"),
    mode,
    out,
    runs,
  };
}

export function profileFor(engine) {
  const profile = ENGINE_PROFILE[engine];
  if (profile === undefined) fail(`engine "${engine}" is not shipped`);
  return profile;
}

export { SHIPPED_ENGINES };
