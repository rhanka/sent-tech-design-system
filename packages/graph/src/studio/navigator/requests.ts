import type { DataVersion } from "./contract.js";
import { StudioDataError, type StudioDataErrorCode } from "./errors.js";

export interface NavigatorClock {
  after(delayMs: number, callback: () => void): () => void;
}

export const systemClock: NavigatorClock = {
  after(delayMs, callback) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

export type RequestStatus = { loading: true } | { error: StudioDataErrorCode; retry?: () => void };
interface Running { controller: AbortController; clearTimer(): void }

/** One latest answer per place, even when a source ignores its signal. */
export function createRequests(clock: NavigatorClock, changed: () => void, versionChanged: () => void) {
  const active = new Map<string, Running>();
  const statuses = new Map<string, RequestStatus>();
  let destroyed = false;

  function cancel(slot: string) {
    const request = active.get(slot);
    active.delete(slot);
    statuses.delete(slot);
    request?.clearTimer();
    request?.controller.abort();
  }

  function clear() {
    for (const slot of active.keys()) cancel(slot);
    statuses.clear();
  }

  function run<T>(slot: string, ask: (signal: AbortSignal) => Promise<T>, accept: (value: T) => void) {
    if (destroyed) return;
    cancel(slot);
    const controller = new AbortController();
    const request: Running = { controller, clearTimer: () => {} };
    active.set(slot, request);
    request.clearTimer = clock.after(200, () => {
      if (active.get(slot) !== request) return;
      statuses.set(slot, { loading: true });
      changed();
    });

    void (async () => {
      let accepted = false;
      try {
        const result = await ask(controller.signal);
        if (active.get(slot) !== request) return;
        statuses.delete(slot);
        accepted = true;
        accept(result);
      } catch (error) {
        if (active.get(slot) !== request) return;
        statuses.delete(slot);
        if (error instanceof Error && error.name === "AbortError") return;
        const failure = error instanceof StudioDataError ? error : new StudioDataError("unavailable");
        if (failure.code === "version-changed") versionChanged();
        else statuses.set(slot, {
          error: failure.code, ...(failure.retry && { retry: () => run(slot, ask, accept) }),
        });
      } finally {
        if (active.get(slot) === request) {
          active.delete(slot);
          request.clearTimer();
          changed();
        } else if (accepted && !destroyed) {
          changed();
        }
      }
    })();
  }

  return {
    run, cancel, clear, statuses,
    busy: (slot: string) => active.has(slot),
    destroy() { destroyed = true; clear(); },
  };
}

export function createCache<T>(limit: number) {
  const entries = new Map<string, T>();
  let currentVersion: DataVersion | undefined;
  return {
    useVersion(version: DataVersion) {
      if (currentVersion !== version) entries.clear();
      currentVersion = version;
    },
    get(key: string) {
      const value = entries.get(key);
      if (value !== undefined) {
        entries.delete(key);
        entries.set(key, value);
      }
      return value;
    },
    peek: (key: string) => entries.get(key),
    set(key: string, value: T) {
      entries.delete(key);
      entries.set(key, value);
      if (entries.size > limit) entries.delete(entries.keys().next().value!);
    },
    clear() { entries.clear(); currentVersion = undefined; },
  };
}
