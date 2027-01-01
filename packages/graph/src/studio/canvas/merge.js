// Merge preview animation (lot 11).
// Plays the candidate sliding into the canonical node over 520 ms using the
// scene morph/fade interpolation, rendering interpolated positions and style
// only — the payload is never mutated and no frame triggers a write. The
// promise resolves exactly once on completion, resolves immediately for
// reduced motion or unavailable geometry, and restores the original
// positions/style on failure or cancellation.
import { interpolateMergePositions } from "../../scene/morph.js";
import { interpolateMergeStyle } from "../../scene/fade.js";

export const MERGE_ANIMATION_DURATION_MS = 520;

function abortError() {
  const error = new Error("Merge preview aborted");
  error.name = "AbortError";
  return error;
}

function cubic(progress) {
  const t = Math.min(1, Math.max(0, progress));
  return 1 - (1 - t) ** 3;
}

/**
 * @param {object} ctx canvas context ({payload, renderer, easeMergeProgress, prefersReducedMotion, renderNow})
 * @param {object} [options] injectable frame clock for tests
 * @returns {(pair:{from:string,into:string}, signal?:AbortSignal)=>Promise<void>}
 */
export function createMergePlayer(ctx, options = {}) {
  const requestFrame = options.requestFrame
    ?? (typeof globalThis.requestAnimationFrame === "function"
      ? callback => globalThis.requestAnimationFrame(callback) : null);
  const cancelFrame = options.cancelFrame
    ?? (typeof globalThis.cancelAnimationFrame === "function"
      ? id => globalThis.cancelAnimationFrame(id) : () => {});
  const now = options.now ?? (() => globalThis.performance?.now?.() ?? Date.now());
  const reducedMotion = options.reducedMotion
    ?? (() => !!ctx.prefersReducedMotion?.());

  let frame = null;
  let active = null; // {cancel(error)}

  function restore() {
    try {
      const renderer = ctx.renderer;
      const payload = ctx.payload;
      if (renderer && payload?.renderGraph) {
        renderer.setPositions(payload.renderGraph.positions);
        renderer.setStyle(payload.style);
        ctx.renderNow?.();
      }
    } catch { /* restoration is best-effort on a tearing-down canvas */ }
  }

  function play(pair, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(abortError()); return; }
      const payload = ctx.payload;
      const renderer = ctx.renderer;
      const first = interpolateMergePositions(payload, pair, 0);
      if (!renderer || !payload || !first || !requestFrame || reducedMotion()) {
        resolve();
        return;
      }
      // A new preview supersedes any running one.
      active?.cancel(abortError());

      let settled = false;
      const ease = progress => ctx.easeMergeProgress?.(progress) ?? cubic(progress);
      const cleanup = () => {
        if (frame !== null) { cancelFrame(frame); frame = null; }
        if (signal && typeof signal.removeEventListener === "function") {
          signal.removeEventListener("abort", onAbort);
        }
        if (active?.cancel === cancel) active = null;
      };
      const succeed = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };
      const fail = error => {
        if (settled) return;
        settled = true;
        cleanup();
        restore();
        reject(error);
      };
      const cancel = error => fail(error instanceof Error ? error : abortError());
      const onAbort = () => cancel(abortError());
      active = { cancel };
      if (signal && typeof signal.addEventListener === "function") {
        signal.addEventListener("abort", onAbort, { once: true });
      }

      const renderAt = progress => {
        const eased = ease(progress);
        const positions = interpolateMergePositions(payload, pair, eased);
        if (!positions) throw new Error("Merge geometry unavailable");
        renderer.setPositions(positions);
        renderer.setStyle(interpolateMergeStyle(payload, pair, eased));
        ctx.renderNow?.();
      };
      const start = now();
      const tick = timestamp => {
        frame = null;
        if (settled) return;
        if (signal?.aborted) { cancel(abortError()); return; }
        try {
          const elapsed = Math.max(0, (timestamp ?? now()) - start);
          const progress = Math.min(1, elapsed / MERGE_ANIMATION_DURATION_MS);
          renderAt(progress);
          if (progress < 1) frame = requestFrame(tick);
          else succeed();
        } catch (error) {
          fail(error);
        }
      };
      try {
        renderAt(0);
        frame = requestFrame(tick);
      } catch (error) {
        fail(error);
      }
    });
  }

  play.cancel = () => {
    active?.cancel(abortError());
  };
  // Restore the payload positions/style after a COMPLETED tween whose host
  // submission then failed: succeed() leaves the last interpolated frame on
  // the renderer, and the identical cached scene never triggers a repaint.
  play.restore = () => restore();
  return play;
}

export function bindMerge(ctx) {
  const player = createMergePlayer(ctx);
  ctx.playMerge = player;
  ctx.cancelMerge = () => player.cancel();
  ctx.restoreMerge = () => player.restore();
  return player;
}
