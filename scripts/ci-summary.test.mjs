import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkNameMatches, evaluate, fetchAll, pathGlobToRegExp, readCommit, waitForVerdict } from "./ci-summary.mjs";

const manifest = JSON.parse(readFileSync(new URL("../.github/expected-checks.json", import.meta.url), "utf8"));
const workflowsDir = new URL("../.github/workflows/", import.meta.url);

// --- fixtures ----------------------------------------------------------------

const RAW_VERIFY = "verify (${{ matrix.task }} / shard ${{ matrix.shard }})";
const VERIFY_COMMONS = ["r7-contract", "diagram first paint", "elements browser suite", "licensing", "plan"];
const SHARDS = ["check", "test", "pack-smoke"].flatMap((task) => [1, 2].map((n) => `verify (${task} / shard ${n})`));
const STARTED = "2026-12-23T01:00:00Z";
const DONE = "2026-12-23T01:10:00Z";

// `spec` maps a workflow file to its checks; a check is a name (success) or
// [name, conclusion], where a null conclusion means "queued".
let ids = 0;
function commit(spec, { event = "pull_request", branch = "feature" } = {}) {
  const workflowRuns = [];
  const checkRuns = [];
  for (const [file, value] of Object.entries(spec)) {
    const { checks, ...override } = Array.isArray(value) ? { checks: value } : value;
    const suite = (ids += 1);
    const list = checks.map((check) => (Array.isArray(check) ? check : [check, "success"]));
    const unfinished = list.some(([, conclusion]) => conclusion === null);
    const red = list.some(([, conclusion]) => !["success", "skipped", null].includes(conclusion));
    workflowRuns.push({
      path: `.github/workflows/${file}`,
      event,
      head_branch: branch,
      run_number: suite,
      check_suite_id: suite,
      run_started_at: STARTED,
      status: unfinished ? "in_progress" : "completed",
      conclusion: unfinished ? null : red ? "failure" : "success",
      ...override,
    });
    for (const [name, conclusion] of list) {
      checkRuns.push({
        id: (ids += 1),
        name,
        check_suite: { id: suite },
        status: conclusion === null ? "queued" : "completed",
        conclusion,
        completed_at: conclusion === null ? null : DONE,
      });
    }
  }
  return { workflowRuns, checkRuns };
}

const feature = (override = {}) => ({
  "diagram-anatomy.yml": ["anatomy"],
  "no-coauthor-trailer.yml": ["scan-commits"],
  "verify.yml": [...VERIFY_COMMONS, ...SHARDS],
  "vue-vapor.yml": ["vue-matrix"],
  ...override,
});
const withShard = (name, conclusion) => [
  ...VERIFY_COMMONS,
  ...SHARDS.map((shard) => (shard === name ? [shard, conclusion] : shard)),
];
const decide = (spec, { changedFiles = ["packages/graph-x/src/a.ts"], event = "pull_request", ...options } = {}) =>
  evaluate({ event, changedFiles, manifest, ...commit(spec, { event, ...options }) });

// --- decision ------------------------------------------------------------------

test("all expected checks green: pass", () => {
  const verdict = decide(feature());
  assert.equal(verdict.pass, true);
  assert.equal(verdict.passed.length, 7 + SHARDS.length + 1);
});

for (const conclusion of ["failure", "cancelled", "timed_out", "startup_failure", "action_required", "neutral", "stale"]) {
  test(`one ${conclusion} shard: fail, with its name`, () => {
    const verdict = decide(feature({ "verify.yml": withShard("verify (test / shard 2)", conclusion) }));
    assert.equal(verdict.pass, false);
    assert.deepEqual(verdict.failed, [`verify.yml: verify (test / shard 2) (${conclusion})`]);
  });
}

test("one check still queued: fail, not finished", () => {
  const verdict = decide(feature({ "verify.yml": withShard("verify (test / shard 2)", null) }));
  assert.equal(verdict.pass, false);
  assert.deepEqual(verdict.failed, []);
  assert.ok(verdict.pending.includes("verify.yml: verify (test / shard 2) (queued)"));
});

test("every visible check green but the workflow not finished (shards not created yet): fail", () => {
  const verdict = decide(feature({ "verify.yml": { checks: VERIFY_COMMONS, status: "in_progress", conclusion: null } }));
  assert.equal(verdict.pass, false);
  assert.deepEqual(verdict.pending, ["verify.yml: workflow run (in_progress)"]);
});

test("path-filtered workflows absent, paths untouched: pass", () => {
  const verdict = decide(
    { "diagram-anatomy.yml": ["anatomy"], "no-coauthor-trailer.yml": ["scan-commits"] },
    { changedFiles: [".track/events.jsonl"] },
  );
  assert.equal(verdict.pass, true);
  assert.ok(verdict.notLaunched.includes("verify.yml"));
  assert.ok(verdict.notLaunched.includes("compile-bench.yml"));
});

test("a workflow absent although its paths changed: fail", () => {
  const verdict = decide(feature(), { changedFiles: ["packages/compile-kit/src/index.ts"] });
  assert.equal(verdict.pass, false);
  assert.deepEqual(verdict.missing, ["compile-bench.yml: expected for these changes, but no run exists"]);
});

test("an always-launched workflow absent: fail", () => {
  const spec = feature();
  delete spec["no-coauthor-trailer.yml"];
  assert.match(decide(spec).missing[0], /^no-coauthor-trailer\.yml/);
});

test("an expected check absent from a finished run: fail", () => {
  const verdict = decide(feature({ "verify.yml": [...VERIFY_COMMONS.filter((name) => name !== "licensing"), ...SHARDS] }));
  assert.deepEqual(verdict.missing, ['verify.yml: check "licensing" is absent from a finished run']);
});

const dependabot = (commons) => ({
  "diagram-anatomy.yml": ["anatomy"],
  "no-coauthor-trailer.yml": ["scan-commits"],
  "verify.yml": [...commons, [RAW_VERIFY, "skipped"]],
});
const dependabotChange = { changedFiles: [".github/workflows/docs.yml"] };

test("dependabot-shaped set, commons green and matrix skipped: pass", () => {
  assert.equal(decide(dependabot(VERIFY_COMMONS), dependabotChange).pass, true);
});

test("dependabot-shaped set as measured on #533 (matrix skipped because its needs failed): fail", () => {
  const commons = VERIFY_COMMONS.map((name) => (/paint|elements|licensing/.test(name) ? [name, "failure"] : name));
  const verdict = decide(dependabot(commons), dependabotChange);
  assert.equal(verdict.pass, false);
  assert.equal(verdict.failed.length, 3);
});

test("a skipped check is refused unless the manifest allows it", () => {
  const verdict = decide(feature({ "vue-vapor.yml": [["vue-matrix", "skipped"]] }));
  assert.deepEqual(verdict.failed, ["vue-vapor.yml: vue-matrix (skipped)"]);
});

test("a finished run without a green conclusion fails even when no check explains it", () => {
  const verdict = decide(feature({ "vue-vapor.yml": { checks: [], status: "completed", conclusion: "startup_failure" } }));
  assert.ok(verdict.failed.includes("vue-vapor.yml: workflow run (startup_failure)"));
});

test("a workflow unknown to the manifest is evaluated when it runs, an excluded one is not", () => {
  assert.equal(decide(feature({ "brand-new.yml": [["new check", "failure"]] })).pass, false);
  assert.equal(decide(feature({ "ci-summary.yml": [["ci-summary", null]] })).pass, true);
});

test("the latest run of a workflow replaces the earlier ones", () => {
  const older = commit({ "diagram-anatomy.yml": [["anatomy", "failure"]] });
  const newer = commit(feature());
  const merge = (first, second) => ({
    workflowRuns: [...first.workflowRuns, ...second.workflowRuns],
    checkRuns: [...first.checkRuns, ...second.checkRuns],
  });
  const context = { event: "pull_request", changedFiles: ["packages/x/a.ts"], manifest };
  assert.equal(evaluate({ ...context, ...merge(older, newer) }).pass, true);
  const lateFailure = commit({ "diagram-anatomy.yml": [["anatomy", "failure"]] });
  assert.equal(evaluate({ ...context, ...merge(newer, lateFailure) }).pass, false);
});

test("a run being re-run is pending, not failed by its previous attempt", () => {
  const verdict = decide(
    feature({
      "verify.yml": {
        checks: withShard("verify (test / shard 2)", "failure"),
        status: "in_progress",
        conclusion: null,
        run_started_at: "2026-12-23T02:00:00Z",
      },
    }),
  );
  assert.deepEqual(verdict.failed, []);
  assert.equal(verdict.pass, false);
});

test("another run of the same workflow on the same commit does not hide the target checks", async () => {
  const target = commit(feature());
  const manual = commit({ "verify.yml": [...VERIFY_COMMONS, ...SHARDS] }, { event: "workflow_dispatch" });
  const all = [...manual.checkRuns, ...target.checkRuns];
  // Worst case for filter=latest: one check run per name for the whole commit.
  const perName = [...new Map([...all].sort((a, b) => a.id - b.id).map((check) => [check.name, check])).values()];
  const fetchImpl = async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("/actions/runs")) {
      return { ok: true, json: async () => ({ workflow_runs: [...manual.workflowRuns, ...target.workflowRuns] }) };
    }
    return { ok: true, json: async () => ({ check_runs: searchParams.get("filter") === "all" ? all : perName }) };
  };
  const context = { event: "pull_request", changedFiles: ["packages/x/a.ts"], manifest };
  const verdict = evaluate({ ...context, ...(await readCommit("https://api.test/repos/o/r", "abc", { token: "t", fetchImpl })) });
  assert.deepEqual(verdict.missing, []);
  assert.equal(verdict.pass, true);
  // The fixture does reproduce the false "missing" when the runs are dropped.
  assert.ok(evaluate({ ...context, workflowRuns: target.workflowRuns, checkRuns: perName }).missing.length > 0);
});

test("the newest attempt of a check replaces the earlier one of the same suite, in any order", () => {
  const { workflowRuns, checkRuns } = commit(feature());
  const context = { event: "pull_request", changedFiles: ["packages/x/a.ts"], manifest, workflowRuns };
  const anatomy = checkRuns.find((check) => check.name === "anatomy");
  const older = { ...anatomy, id: anatomy.id - 0.5, conclusion: "failure" };
  const newer = { ...anatomy, id: anatomy.id + 0.5, conclusion: "failure" };
  assert.equal(evaluate({ ...context, checkRuns: [older, ...checkRuns] }).pass, true);
  assert.equal(evaluate({ ...context, checkRuns: [...checkRuns, older] }).pass, true);
  assert.deepEqual(evaluate({ ...context, checkRuns: [newer, ...checkRuns] }).failed, ["diagram-anatomy.yml: anatomy (failure)"]);
});

test("push to main: pull-request-only workflows are not expected, tag and other-event runs are ignored", () => {
  const spec = { "no-coauthor-trailer.yml": ["scan-commits"] };
  const main = commit(spec, { event: "push", branch: "main" });
  const tag = commit({ "svelte-publish.yml": [["publish", "failure"]] }, { event: "push", branch: "svelte-v1.0.0" });
  const manual = commit({ "verify.yml": [["plan", "failure"]] }, { event: "workflow_dispatch", branch: "main" });
  const verdict = evaluate({
    event: "push",
    branch: "main",
    changedFiles: ["README.md"],
    manifest,
    workflowRuns: [main, tag, manual].flatMap((part) => part.workflowRuns),
    checkRuns: [main, tag, manual].flatMap((part) => part.checkRuns),
  });
  assert.equal(verdict.pass, true);
});

// --- waiting -------------------------------------------------------------------

function wait(snapshots, options = {}) {
  let clock = 0;
  let calls = 0;
  const snapshot = async () => {
    const next = snapshots[Math.min(calls, snapshots.length - 1)];
    calls += 1;
    if (next instanceof Error) throw next;
    return next;
  };
  return waitForVerdict({
    snapshot,
    context: { event: "pull_request", changedFiles: ["packages/x/a.ts"], manifest },
    timeoutMs: 90 * 60_000,
    now: () => clock,
    sleep: async (ms) => void (clock += ms),
    log() {},
    ...options,
  }).then((verdict) => ({ ...verdict, minutes: clock / 60_000 }));
}

const green = commit(feature());
const running = commit(feature({ "verify.yml": withShard("verify (test / shard 2)", null) }));
const incomplete = commit({ ...feature(), "vue-vapor.yml": { checks: [], event: "workflow_dispatch" } });

test("waiting ends as soon as everything is green", async () => {
  const verdict = await wait([incomplete, running, running, green]);
  assert.equal(verdict.pass, true);
  assert.equal(verdict.minutes, 3);
});

test("waiting ends on the first failure", async () => {
  const red = commit(feature({ "verify.yml": [...withShard("verify (test / shard 2)", "failure"), ["late", null]] }));
  const verdict = await wait([running, red]);
  assert.equal(verdict.pass, false);
  assert.equal(verdict.minutes, 1);
});

test("a check never finishing fails when the budget ends, with its name", async () => {
  const verdict = await wait([running]);
  assert.equal(verdict.pass, false);
  assert.equal(verdict.minutes, 90);
  assert.match(verdict.reason, /not finished after 90 min/);
  assert.ok(verdict.pending.some((item) => item.includes("verify (test / shard 2)")));
});

test("an expected workflow never launched fails after the grace period", async () => {
  const verdict = await wait([incomplete]);
  assert.equal(verdict.pass, false);
  assert.equal(verdict.minutes, 5);
  assert.match(verdict.missing[0], /^vue-vapor\.yml/);
});

test("isolated API errors are retried, repeated ones fail", async () => {
  assert.equal((await wait([new Error("502"), new Error("502"), green])).pass, true);
  await assert.rejects(wait([new Error("403")]), /403/);
});

test("API lists are read to the last page", async () => {
  const sizes = [100, 100, 3];
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    return { ok: true, json: async () => ({ check_runs: Array(sizes[urls.length - 1]).fill({}) }) };
  };
  const items = await fetchAll("https://api.test/x?filter=all", "check_runs", { token: "t", fetchImpl });
  assert.equal(items.length, 203);
  assert.match(urls[2], /&per_page=100&page=3$/);
});

test("an error of the script itself is reported as one escaped annotation", () => {
  const script = fileURLToPath(new URL("./ci-summary.mjs", import.meta.url));
  const env = { ...process.env, GITHUB_EVENT_NAME: "50%\n::notice::injected" };
  const { status, stderr } = spawnSync(process.execPath, [script], { env, encoding: "utf8" });
  assert.equal(status, 1);
  assert.match(stderr, /^::error title=ci-summary::.*50%25%0A::notice::injected/m);
  assert.doesNotMatch(stderr, /^::notice::/m);
});

// --- globs -----------------------------------------------------------------------

test("path globs follow GitHub: * stops at a slash, ** does not", () => {
  assert.ok(pathGlobToRegExp("packages/**").test("packages/a/b.ts"));
  assert.ok(!pathGlobToRegExp("packages/**").test("apps/packages/a"));
  assert.ok(pathGlobToRegExp("package*.json").test("package-lock.json"));
  assert.ok(!pathGlobToRegExp("package*.json").test("packages/a/package.json"));
  assert.throws(() => pathGlobToRegExp("!docs/**"), /unsupported/);
});

test("the matrix pattern matches the shards and the unexpanded name", () => {
  for (const name of [RAW_VERIFY, "verify (pack-smoke / shard 10)"]) {
    assert.ok(checkNameMatches("verify (* / shard *)", name));
  }
  assert.ok(!checkNameMatches("verify (* / shard *)", "plan"));
});

// --- manifest and workflows agree --------------------------------------------------

const unquote = (text) => text.trim().replace(/^(["'])(.*)\1$/, "$2");

// Text scan of the few shapes the workflows use (no YAML parser among the
// dependencies, see verify-workflow-invariants.test.mjs).
function readWorkflow(file) {
  const lines = readFileSync(new URL(file, workflowsDir), "utf8")
    .split("\n")
    .filter((line) => line.trim() && !/^\s*#/.test(line))
    .map((line) => line.replace(/\s+#.*$/, ""));
  const block = (source, header, indent) => {
    const at = source.findIndex((line) => line.startsWith(`${" ".repeat(indent)}${header}:`));
    if (at < 0) return null;
    const rest = source.slice(at + 1);
    const end = rest.findIndex((line) => line.search(/\S/) <= indent);
    return { inline: source[at].split(":").slice(1).join(":").trim(), body: end < 0 ? rest : rest.slice(0, end) };
  };
  const list = (found) => {
    if (!found) return undefined;
    if (found.inline) return found.inline.replace(/^\[|\]$/g, "").split(",").map(unquote);
    return found.body.map((line) => unquote(line.trim().slice(1)));
  };

  const on = block(lines, "on", 0);
  assert.equal(on.inline, "", `${file}: this guard reads the block form of \`on:\` only`);
  const events = {};
  for (const event of ["pull_request", "push"]) {
    const trigger = block(on.body, event, 2);
    if (!trigger || (event === "push" && block(trigger.body, "tags", 4))) continue;
    assert.ok(!block(trigger.body, "paths-ignore", 4), `${file}: paths-ignore is not supported by the manifest`);
    events[event] = { paths: list(block(trigger.body, "paths", 4)), branches: list(block(trigger.body, "branches", 4)) };
  }

  const jobLines = block(lines, "jobs", 0).body;
  const jobs = jobLines
    .map((line) => line.match(/^ {2}([\w-]+):$/)?.[1])
    .filter(Boolean)
    .map((id) => {
      const { body } = block(jobLines, id, 2);
      const name = unquote(block(body, "name", 4)?.inline ?? id).replace(/\$\{\{.*?\}\}/g, "*");
      return { name, conditional: block(body, "if", 4) !== null };
    });
  return { events, jobs };
}

const files = readdirSync(workflowsDir).filter((name) => /\.ya?ml$/.test(name));
const gated = files.filter((file) => Object.keys(readWorkflow(file).events).length > 0);

test("every workflow running on pull requests or main is declared or excluded with a reason", () => {
  assert.ok(gated.length >= 8, `expected the gated workflows, found ${gated.length}`);
  assert.deepEqual([...Object.keys(manifest.workflows), ...Object.keys(manifest.excluded)].sort(), [...gated].sort());
  for (const reason of Object.values(manifest.excluded)) assert.ok(reason.length > 20);
});

for (const [file, entry] of Object.entries(manifest.workflows)) {
  test(`manifest entry ${file} matches its workflow`, () => {
    const { events, jobs } = readWorkflow(file);
    assert.deepEqual(entry.events, Object.keys(events));
    for (const [event, { paths }] of Object.entries(events)) {
      assert.deepEqual(entry.paths, paths, `${event} paths`);
    }
    entry.paths?.forEach(pathGlobToRegExp);
    assert.deepEqual(entry.checks, jobs.map((job) => job.name).sort((a, b) => entry.checks.indexOf(a) - entry.checks.indexOf(b)));
    assert.deepEqual(entry.maySkip ?? [], jobs.filter((job) => job.conditional).map((job) => job.name));
  });
}

test("the summary is always launched, under a stable name, with no exception", () => {
  const { events, jobs } = readWorkflow("ci-summary.yml");
  assert.deepEqual(events, {
    pull_request: { paths: undefined, branches: undefined },
    push: { paths: undefined, branches: ["main"] },
  });
  assert.deepEqual(jobs, [{ name: "ci-summary", conditional: false }]);

  const text = readFileSync(new URL("ci-summary.yml", workflowsDir), "utf8");
  assert.doesNotMatch(text, /github\.actor|dependabot|continue-on-error/i);
  const budget = Number(text.match(/CI_SUMMARY_TIMEOUT_MINUTES: "(\d+)"/)[1]);
  assert.ok(Number(text.match(/timeout-minutes: (\d+)/)[1]) > budget, "the script must report before the job is killed");
});
