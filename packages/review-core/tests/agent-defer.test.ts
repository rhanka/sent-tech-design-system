// Deferred self-start for the browser agent (0.2.2): the IIFE bundle is
// inlined in <head>, where the dossier root does not exist yet and
// document.readyState is still "loading". The entry must wait for
// DOMContentLoaded in that state, start immediately once the document is
// interactive/complete, and never start twice. The package has no jsdom
// setup for this entry (node environment), so window/document are faked
// just wide enough for startReviewAgent: starts are observed through the
// MutationObserver and the pick timer, which startReviewAgent creates
// exactly once per start.

import { afterEach, describe, expect, it, vi } from "vitest";

type Listener = (event: unknown) => void;

interface ListenerEntry {
  fn: Listener;
  once: boolean;
}

interface FakeEnvironment {
  started(): { observers: number; intervals: number };
  dispatch(type: string): void;
  optionsFor(type: string): unknown[];
}

const KEY_NAMES = ["window", "document", "MutationObserver"] as const;
const savedGlobals: Record<string, unknown> = {};
let saved = false;

function saveOriginals(): void {
  if (saved) return;
  saved = true;
  const globals = globalThis as Record<string, unknown>;
  for (const key of KEY_NAMES) {
    savedGlobals[key] = globals[key];
  }
}

function installFakeGlobals(readyState: string): FakeEnvironment {
  saveOriginals();
  let observers = 0;
  let intervals = 0;
  const docListeners = new Map<string, ListenerEntry[]>();
  const docOptions = new Map<string, unknown[]>();

  const doc = {
    readyState,
    body: null,
    fonts: undefined,
    querySelector: (): null => null,
    addEventListener: (type: string, fn: Listener, options?: unknown): void => {
      const list = docListeners.get(type) ?? [];
      list.push({
        fn,
        once:
          typeof options === "object" &&
          options !== null &&
          (options as { once?: boolean }).once === true,
      });
      docListeners.set(type, list);
      const seen = docOptions.get(type) ?? [];
      seen.push(options);
      docOptions.set(type, seen);
    },
    removeEventListener: (type: string, fn: Listener): void => {
      const list = docListeners.get(type) ?? [];
      docListeners.set(
        type,
        list.filter((entry) => entry.fn !== fn),
      );
    },
  };

  const win = {
    document: doc,
    parent: {},
    innerWidth: 1280,
    innerHeight: 800,
    visualViewport: undefined,
    requestAnimationFrame: (): number => 1,
    cancelAnimationFrame: (): void => undefined,
    setInterval: (): number => {
      intervals += 1;
      return 1;
    },
    clearInterval: (): void => undefined,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  };

  class FakeMutationObserver {
    observe(): void {}
    disconnect(): void {}
    takeRecords(): unknown[] {
      return [];
    }
  }

  const globals = globalThis as Record<string, unknown>;
  globals["window"] = win;
  globals["document"] = doc;
  globals["MutationObserver"] = class extends FakeMutationObserver {
    constructor() {
      super();
      observers += 1;
    }
  };

  return {
    started: (): { observers: number; intervals: number } => ({ observers, intervals }),
    dispatch: (type: string): void => {
      const list = [...(docListeners.get(type) ?? [])];
      for (const entry of list) {
        entry.fn({});
        if (entry.once) {
          doc.removeEventListener(type, entry.fn);
        }
      }
    },
    optionsFor: (type: string): unknown[] => docOptions.get(type) ?? [],
  };
}

afterEach(() => {
  vi.resetModules();
  const globals = globalThis as Record<string, unknown>;
  for (const key of KEY_NAMES) {
    globals[key] = savedGlobals[key];
  }
});

describe("browser agent deferred self-start", () => {
  it("waits for DOMContentLoaded while the document is loading, then starts exactly once", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    expect(fake.started()).toEqual({ observers: 0, intervals: 0 });
    expect(fake.optionsFor("DOMContentLoaded")).toEqual([{ once: true }]);
    fake.dispatch("DOMContentLoaded");
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
    // A second dispatch (or a duplicate firing) must never start twice.
    fake.dispatch("DOMContentLoaded");
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
  });

  it.each(["interactive", "complete"])("starts immediately, once, when readyState is %s", async (readyState) => {
    const fake = installFakeGlobals(readyState);
    vi.resetModules();
    await import("../src/agent.js");
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
    fake.dispatch("DOMContentLoaded");
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
  });
});
