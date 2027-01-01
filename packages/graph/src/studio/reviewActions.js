// Patch lifecycle for the reconciliation queue (lot 09).
// New operations go only through the host `patch.run`; the legacy
// `review.decide` path stays in the controller untouched when patch is absent.
// A run captures its target rows up front, re-checks authority before every
// host call, never retries, and reports attempted / successful / failed /
// unattempted row IDs. Only `apply` successes mutate the local queue copy.

export function createReviewActions(deps) {
  let pending = null; // { controller, promise }
  let report = null;

  const patchNow = () => deps.getPatch();
  const available = () => typeof patchNow()?.run === "function";
  const enabled = () =>
    !deps.isDisposed() && !!patchNow()?.authorized && available() && !deps.isStale() && !pending;

  function abort() {
    pending?.controller.abort();
  }
  function reset() {
    abort();
    pending = null;
    report = null;
  }

  function run(stage, verdict, bulk = false) {
    if (pending) return pending.promise;
    const targets = deps.snapshotRows(!!bulk);
    const ids = targets.map(r => r.rowId);
    const blocked = () => {
      report = { attempted: [], successful: [], failed: [], unattempted: [...ids] };
      deps.publish();
      return Promise.resolve(report);
    };
    const patch = patchNow();
    if (deps.isDisposed() || !patch?.authorized || typeof patch.run !== "function") return blocked();
    if (deps.isStale()) return blocked();
    if (bulk && stage !== "apply") return blocked();
    if (!targets.length) return blocked();
    if (!["validate", "dry-run", "apply"].includes(stage) || !["accept", "reject"].includes(verdict)) return blocked();
    if (targets.some(r => !r.rowId || r.ambiguousGroup != null || !r.leftId || !r.rightId ||
      !deps.hasSide(r.leftId) || !deps.hasSide(r.rightId))) return blocked();

    const controller = new AbortController();
    const { signal } = controller;
    const patchRun = patch.run;
    // Register `pending` BEFORE the async body starts: a synchronous throw
    // from the merge player or `patch.run` would otherwise settle the body
    // (and clear pending) before the assignment below, then the assignment
    // would resurrect a dead pending entry forever (B6).
    let resolveRun;
    const promise = new Promise(resolve => { resolveRun = resolve; });
    pending = { controller, promise };
    deps.publish();
    (async () => {
      const attempted = [], successful = [], failed = [], unattempted = [];
      const messages = [], changes = [];
      const note = (rowId, error) => {
        const message = error instanceof Error ? error.message
          : typeof error === "string" ? error : null;
        if (message) messages.push({ rowId, message });
      };
      const buildReport = () => ({ attempted, successful, failed, unattempted,
        ...(messages.length ? { messages } : {}), ...(changes.length ? { changes } : {}) });
      let stopped = false;
      try {
      for (const row of targets) {
        if (stopped) { unattempted.push(row.rowId); continue; }
        const now = patchNow();
        if (deps.isDisposed() || signal.aborted || !now?.authorized || now.run !== patchRun || deps.isStale()) {
          stopped = true; unattempted.push(row.rowId); continue;
        }
        attempted.push(row.rowId);
        // Merge preview plays only for a single accept/apply, before the host call.
        let mergePlayerUsed = null;
        const restoreMerge = () => {
          try { mergePlayerUsed?.restore?.(); } catch { /* best-effort visual restore */ }
        };
        if (!bulk && stage === "apply" && verdict === "accept") {
          const player = deps.getPlayer();
          if (player) {
            mergePlayerUsed = player;
            try {
              await player({ from: row.leftId, into: row.rightId }, signal);
            } catch (error) {
              if (signal.aborted || deps.isDisposed()) {
                attempted.pop(); unattempted.push(row.rowId); stopped = true; continue;
              }
              failed.push(row.rowId); note(row.rowId, error); continue;
            }
            if (signal.aborted || deps.isDisposed()) {
              restoreMerge();
              attempted.pop(); unattempted.push(row.rowId); stopped = true; continue;
            }
          }
        }
        let result;
        try {
          result = await patchRun({ rowId: row.rowId, stage, verdict }, signal);
        } catch (error) {
          restoreMerge();
          if (signal.aborted || deps.isDisposed()) {
            attempted.pop(); unattempted.push(row.rowId); stopped = true;
          } else { failed.push(row.rowId); note(row.rowId, error); }
          continue;
        }
        if (typeof result?.message === "string" && result.message) {
          messages.push({ rowId: row.rowId, message: result.message });
        }
        if (Array.isArray(result?.changes) && result.changes.length) {
          changes.push({ rowId: row.rowId, changes: [...result.changes] });
        }
        if (result?.stale) {
          // valid:true + stale:true: the host wrote/accepted the row,
          // only the view is out of date. The row counts successful
          // (merge NOT undone, onApply below includes it); the batch
          // still stops and the rest stay unattempted. valid:false +
          // stale:true is a real failure: merge undone, row failed.
          if (result.valid === true) successful.push(row.rowId);
          else { restoreMerge(); failed.push(row.rowId); }
          deps.setStale(true);
          stopped = true;
          continue;
        }
        if (result?.valid === true) successful.push(row.rowId);
        else { restoreMerge(); failed.push(row.rowId); }
      }
      report = buildReport();
      if (stage === "apply" && successful.length) deps.onApply([...successful]);
      } catch {
        report = buildReport();
      } finally {
        if (pending?.promise === promise) pending = null;
        try { deps.publish(); } catch { /* a throwing listener must not strand the run */ }
        resolveRun(report);
      }
    })();
    return promise;
  }

  return {
    run, abort, reset,
    get enabled() { return enabled(); },
    get available() { return available(); },
    get pending() { return !!pending; },
    get report() { return report; },
  };
}
