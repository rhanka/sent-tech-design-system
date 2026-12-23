#!/usr/bin/env node
// The single recapitulative check (`ci-summary`) required on main.
//
// `evaluate()` is the pure decision: check runs + workflow runs + manifest +
// changed files -> pass or fail, with reasons. An unfinished check is a failure
// there. `waitForVerdict()` only repeats it until the verdict can no longer
// improve, or until the time budget ends.
//
// Why workflow runs are read next to check runs: a job waiting on `needs` has no
// check run yet. The verify shards do not exist until `diagram first paint`
// ends, so a list of check runs can be all green while 29 jobs are still to
// come. Only the status of the workflow run says that nothing more will appear.

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const MINUTE = 60_000;
export const POLL_INTERVAL_MS = MINUTE;
// How long an expected workflow may stay invisible before it is called missing.
export const MISSING_GRACE_MS = 5 * MINUTE;
const MAX_CONSECUTIVE_API_ERRORS = 5;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The subset of GitHub path filters the workflows use. Anything else is refused
// rather than misread.
export function pathGlobToRegExp(glob) {
  if (/[?+[\]!\\]/.test(glob)) throw new Error(`ci-summary: unsupported path glob "${glob}" (only * and **)`);
  const source = glob
    .split("**")
    .map((part) => part.split("*").map(escapeRegExp).join("[^/]*"))
    .join(".*");
  return new RegExp(`^${source}$`);
}

export function checkNameMatches(pattern, name) {
  return new RegExp(`^${pattern.split("*").map(escapeRegExp).join(".*")}$`, "s").test(name);
}

const escapeAnnotation = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

const workflowFile = (run) => run.path.split("@")[0].split("/").pop();

// One check run per check suite and name: the newest, so a re-run replaces the
// previous attempt but never the same check of another run on the same commit.
export function latestCheckRuns(checkRuns) {
  const latest = new Map();
  for (const check of checkRuns) {
    const key = JSON.stringify([check.check_suite?.id, check.name]);
    if (!latest.has(key) || check.id > latest.get(key).id) latest.set(key, check);
  }
  return [...latest.values()];
}

/**
 * @param {object} input
 * @param {"pull_request"|"push"} input.event
 * @param {string} [input.branch] pushed branch; keeps tag pushes of the same commit out
 * @param {string[]} input.changedFiles
 * @param {object} input.manifest parsed .github/expected-checks.json
 * @param {object[]} input.workflowRuns GitHub API workflow runs of the head commit
 * @param {object[]} input.checkRuns GitHub API check runs of the head commit, every attempt
 */
export function evaluate({ event, branch, changedFiles, manifest, workflowRuns, checkRuns }) {
  const result = { failed: [], pending: [], missing: [], notLaunched: [], passed: [] };

  // The latest run of a workflow replaces the earlier ones of the same commit
  // (labels, reopened pull request), as it does for a required check.
  const latest = new Map();
  for (const run of workflowRuns) {
    if (run.event !== event) continue;
    if (event === "push" && branch && run.head_branch !== branch) continue;
    const file = workflowFile(run);
    if (Object.hasOwn(manifest.excluded, file)) continue;
    if (!latest.has(file) || run.run_number > latest.get(file).run_number) latest.set(file, run);
  }

  for (const [file, entry] of Object.entries(manifest.workflows)) {
    if (latest.has(file)) continue;
    const patterns = entry.paths?.map(pathGlobToRegExp);
    const expected =
      entry.events.includes(event) &&
      (!patterns || changedFiles.some((changed) => patterns.some((pattern) => pattern.test(changed))));
    if (expected) result.missing.push(`${file}: expected for these changes, but no run exists`);
    else result.notLaunched.push(file);
  }

  const currentChecks = latestCheckRuns(checkRuns);
  // Every run present is evaluated, declared in the manifest or not.
  for (const [file, run] of latest) {
    const entry = manifest.workflows[file] ?? { checks: [] };
    const checks = currentChecks.filter((check) => check.check_suite?.id === run.check_suite_id);
    const finished = run.status === "completed";
    let explained = false;

    for (const check of checks) {
      const label = `${file}: ${check.name}`;
      if (check.status !== "completed") {
        result.pending.push(`${label} (${check.status})`);
        explained = true;
      } else if (check.conclusion === "success") {
        result.passed.push(label);
      } else if (
        check.conclusion === "skipped" &&
        entry.maySkip?.some((pattern) => checkNameMatches(pattern, check.name))
      ) {
        result.passed.push(`${label} (skipped)`);
      } else if (finished || Date.parse(check.completed_at) >= Date.parse(run.run_started_at)) {
        result.failed.push(`${label} (${check.conclusion})`);
        explained = true;
      }
      // Otherwise: a failure left by the previous attempt of a run being re-run.
    }

    if (!finished) {
      result.pending.push(`${file}: workflow run (${run.status})`);
      continue;
    }
    if (run.conclusion !== "success" && !explained) {
      result.failed.push(`${file}: workflow run (${run.conclusion})`);
    }
    for (const pattern of entry.checks) {
      if (!checks.some((check) => checkNameMatches(pattern, check.name))) {
        result.missing.push(`${file}: check "${pattern}" is absent from a finished run`);
      }
    }
  }

  const pass = !result.failed.length && !result.pending.length && !result.missing.length;
  return { pass, ...result };
}

/**
 * Repeats `evaluate` until it passes or can no longer pass.
 * `snapshot` resolves to { workflowRuns, checkRuns }.
 */
export async function waitForVerdict({
  snapshot,
  context,
  timeoutMs,
  intervalMs = POLL_INTERVAL_MS,
  graceMs = MISSING_GRACE_MS,
  now = Date.now,
  sleep = delay,
  log = console.log,
}) {
  const start = now();
  let verdict = null;
  let errors = 0;
  for (;;) {
    try {
      verdict = evaluate({ ...context, ...(await snapshot()) });
      errors = 0;
    } catch (error) {
      errors += 1;
      log(`GitHub API error ${errors}/${MAX_CONSECUTIVE_API_ERRORS}: ${error.message}`);
      if (errors >= MAX_CONSECUTIVE_API_ERRORS) throw error;
    }
    const elapsed = now() - start;
    if (verdict && errors === 0) {
      if (verdict.pass) return { ...verdict, reason: "every expected check succeeded" };
      if (verdict.failed.length) return { ...verdict, reason: "an expected check failed" };
      if (verdict.missing.length && elapsed >= graceMs) {
        return { ...verdict, reason: "an expected check was not launched" };
      }
      log(
        `${Math.round(elapsed / MINUTE)} min: ${verdict.passed.length} passed, ` +
          `${verdict.pending.length} not finished, ${verdict.missing.length} not visible yet`,
      );
    }
    if (elapsed + intervalMs > timeoutMs) {
      if (!verdict) throw new Error("ci-summary: no answer from the GitHub API within the time budget");
      return { ...verdict, pass: false, reason: `not finished after ${Math.round(timeoutMs / MINUTE)} min` };
    }
    await sleep(intervalMs);
  }
}

export async function fetchAll(url, key, { token, fetchImpl = fetch }) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const response = await fetchImpl(`${url}&per_page=100&page=${page}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} on ${key}`);
    const batch = (await response.json())[key];
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

// Runs first: the checks read after a run is seen finished are final.
// `filter=all`, because which runs `filter=latest` drops when several suites of a
// commit share a check name is GitHub's choice; `evaluate` keeps the latest itself.
export async function readCommit(api, sha, options) {
  return {
    workflowRuns: await fetchAll(`${api}/actions/runs?head_sha=${sha}`, "workflow_runs", options),
    checkRuns: await fetchAll(`${api}/commits/${sha}/check-runs?filter=all`, "check_runs", options),
  };
}

// `--no-renames` lists both sides of a move, so a file leaving a filtered folder
// still counts as a change to it.
function changedFilesOf(event, payload) {
  let range;
  if (event === "pull_request") range = [`${payload.pull_request.base.sha}...${payload.pull_request.head.sha}`];
  else if (/^0+$/.test(payload.before)) range = [`${payload.after}^`, payload.after];
  else range = [payload.before, payload.after];
  return execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", ...range, "--"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter(Boolean);
}

function report(verdict) {
  const sections = [
    ["Failed", verdict.failed],
    ["Not finished", verdict.pending],
    ["Missing", verdict.missing],
    ["Not launched (path filter or event)", verdict.notLaunched],
    ["Passed", verdict.passed],
  ].filter(([, items]) => items.length);
  const title = `ci-summary: ${verdict.pass ? "PASS" : "FAIL"} (${verdict.reason})`;

  console.log(title);
  for (const [name, items] of sections) console.log(`\n${name}:\n${items.map((item) => `  - ${item}`).join("\n")}`);
  if (!verdict.pass) {
    for (const item of [...verdict.failed, ...verdict.missing, ...verdict.pending]) {
      console.log(`::error title=ci-summary::${escapeAnnotation(item)}`);
    }
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const body = sections.map(([name, items]) => `### ${name}\n\n${items.map((item) => `- \`${item}\``).join("\n")}`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${title}\n\n${body.join("\n\n")}\n`);
  }
}

async function main(env = process.env) {
  const event = env.GITHUB_EVENT_NAME;
  if (event !== "pull_request" && event !== "push") throw new Error(`ci-summary: unsupported event "${event}"`);
  const timeoutMinutes = Number(env.CI_SUMMARY_TIMEOUT_MINUTES);
  if (!(timeoutMinutes >= 0)) throw new Error("ci-summary: CI_SUMMARY_TIMEOUT_MINUTES must be a number of minutes");

  const payload = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  const manifest = JSON.parse(readFileSync(new URL("../.github/expected-checks.json", import.meta.url), "utf8"));
  // Checks are attached to the head commit of the pull request, not to the
  // merge commit in GITHUB_SHA.
  const sha = event === "pull_request" ? payload.pull_request.head.sha : payload.after;
  const branch = event === "push" ? payload.ref.replace("refs/heads/", "") : undefined;
  const changedFiles = changedFilesOf(event, payload);
  console.log(`${event} ${sha}: ${changedFiles.length} changed file(s)`);

  const api = `${env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${env.GITHUB_REPOSITORY}`;
  const token = env.GITHUB_TOKEN;
  const verdict = await waitForVerdict({
    context: { event, branch, changedFiles, manifest },
    timeoutMs: timeoutMinutes * MINUTE,
    snapshot: () => readCommit(api, sha, { token }),
  });
  report(verdict);
  return verdict.pass ? 0 : 1;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(`::error title=ci-summary::${escapeAnnotation(error instanceof Error ? error.message : String(error))}`);
    process.exitCode = 1;
  }
}
