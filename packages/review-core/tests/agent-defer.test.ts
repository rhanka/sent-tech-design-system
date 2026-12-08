// Deferred self-start for the browser agent (0.2.2, kept in 0.3.0): the IIFE
// bundle is inlined in <head>, where the dossier root does not exist yet and
// document.readyState is still "loading". The entry must wait for
// DOMContentLoaded in that state, start immediately once the document is
// interactive/complete, and never start twice — including when a second
// inlined copy of the module evaluates in the same realm. The package has no
// jsdom setup for this entry (node environment), so window/document are faked
// just wide enough for the entry: starts are observed through the
// MutationObserver and the pick timer, which startReviewAgent creates exactly
// once per start, and the evaluation-time work is observed through the
// listeners registered on window/document before the start. Window listeners
// are dispatched for real (message, pageshow, pagehide) and every announcement
// through `parent.postMessage` is counted, so the bfcache and double-agent
// faults cannot pass silently.

import { afterEach, describe, expect, it, vi } from "vitest";

import { FRAME_PROTOCOL } from "../src/frame-protocol.js";

const ORIGIN = "https://pages-uuid.pages.sent-tech.ca";
const NONCE = "abcdefghijklmnopqrstuv";
const RELEASE = "edition-2026-12-01";

type Listener = (event: unknown) => void;

interface ListenerEntry {
  fn: Listener;
  once: boolean;
}

interface PostedMessage {
  data: unknown;
  targetOrigin: string;
}

interface FakeEnvironment {
  started(): { observers: number; intervals: number };
  dispatch(type: string): void;
  dispatchWindow(type: string, event: unknown): void;
  posted(): PostedMessage[];
  windowOptionsFor(type: string): unknown[];
  documentOptionsFor(type: string): unknown[];
}

const KEY_NAMES = ["window", "document", "MutationObserver"] as const;
// `Symbol.for` keys are realm-global by construction and must be dropped
// between cases, exactly as a fresh page would.
const REALM_KEY = Symbol.for("sentropic.reviewAgent.started");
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
  const winListeners = new Map<string, ListenerEntry[]>();
  const winOptions = new Map<string, unknown[]>();
  const posted: PostedMessage[] = [];

  const doc = {
    readyState,
    body: null,
    currentScript: null,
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

  const parent = {
    postMessage: (data: unknown, targetOrigin: string): void => {
      posted.push({ data, targetOrigin });
    },
  };

  const win = {
    document: doc,
    parent,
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
    addEventListener: (type: string, fn: Listener, options?: unknown): void => {
      const list = winListeners.get(type) ?? [];
      list.push({
        fn,
        once:
          typeof options === "object" &&
          options !== null &&
          (options as { once?: boolean }).once === true,
      });
      winListeners.set(type, list);
      const seen = winOptions.get(type) ?? [];
      seen.push(options);
      winOptions.set(type, seen);
    },
    removeEventListener: (type: string, fn: Listener): void => {
      const list = winListeners.get(type) ?? [];
      winListeners.set(
        type,
        list.filter((entry) => entry.fn !== fn),
      );
    },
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
    dispatchWindow: (type: string, event: unknown): void => {
      const list = [...(winListeners.get(type) ?? [])];
      for (const entry of list) {
        entry.fn(event);
        if (entry.once) {
          win.removeEventListener(type, entry.fn);
        }
      }
    },
    posted: (): PostedMessage[] => [...posted],
    windowOptionsFor: (type: string): unknown[] => winOptions.get(type) ?? [],
    documentOptionsFor: (type: string): unknown[] => docOptions.get(type) ?? [],
  };
}

function challengeEvent(parent: unknown, challenge: string, origin = ORIGIN, portCount = 0): Record<string, unknown> {
  return {
    source: parent,
    origin,
    data: { protocol: FRAME_PROTOCOL, kind: "challenge", challenge },
    ports: Array.from({ length: portCount }, () => ({})),
  };
}

function helloEvent(parent: unknown, origin = ORIGIN): Record<string, unknown> {
  return {
    source: parent,
    origin,
    data: { protocol: FRAME_PROTOCOL, kind: "hello", nonce: NONCE, release: RELEASE },
    ports: [],
  };
}

afterEach(() => {
  vi.resetModules();
  const globals = globalThis as Record<string, unknown>;
  for (const key of KEY_NAMES) {
    globals[key] = savedGlobals[key];
  }
  delete globals[REALM_KEY as unknown as string];
});

describe("browser agent deferred self-start", () => {
  it("waits for DOMContentLoaded while the document is loading, then starts exactly once", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    expect(fake.started()).toEqual({ observers: 0, intervals: 0 });
    expect(fake.documentOptionsFor("DOMContentLoaded")).toEqual([{ once: true }]);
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

  it("registers the window message and pageshow listeners at evaluation, one each", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    // 0.3.0 §2.2: both listeners exist synchronously, before the deferred
    // init. The deferred init owns a second pair on the same events.
    expect(fake.windowOptionsFor("message")).toEqual([undefined]);
    expect(fake.windowOptionsFor("pageshow")).toEqual([undefined]);
    fake.dispatch("DOMContentLoaded");
    expect(fake.windowOptionsFor("message")).toHaveLength(2);
    expect(fake.windowOptionsFor("pageshow")).toHaveLength(2);
  });

  it("never starts a second agent when a second copy evaluates in the same realm", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    // Second inlined copy: fresh module instance, same realm.
    vi.resetModules();
    await import("../src/agent.js");
    expect((globalThis as Record<string, unknown>)[REALM_KEY as unknown as string]).toBe(true);
    // The duplicate copy registered no listener and started nothing.
    expect(fake.windowOptionsFor("message")).toEqual([undefined]);
    expect(fake.windowOptionsFor("pageshow")).toEqual([undefined]);
    fake.dispatch("DOMContentLoaded");
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
    expect(fake.windowOptionsFor("message")).toHaveLength(2);
    expect(fake.windowOptionsFor("pageshow")).toHaveLength(2);
  });
});

describe("browser agent early buffer (ruling 4)", () => {
  it("drains the latest valid CHALLENGE with the initial READY first", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", challengeEvent(parent, "first-value"));
    fake.dispatchWindow("message", challengeEvent(parent, "second-value"));
    // Nothing leaves before the deferred init.
    expect(fake.posted()).toEqual([]);
    fake.dispatch("DOMContentLoaded");
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    // Initial before elicited (T3/T10 two-READY invariant), both to the
    // challenge origin, never "*".
    expect(posted[0]).toEqual({
      data: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: "" },
      targetOrigin: ORIGIN,
    });
    expect(posted[1]?.data).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: "",
      challenge: "second-value",
    });
    expect(posted[1]?.targetOrigin).toBe(ORIGIN);
    for (const entry of posted) expect(entry.targetOrigin).not.toBe("*");
    // The superseded value is never announced.
    expect(JSON.stringify(posted)).not.toContain("first-value");
  });

  it("leaves the slot untouched for invalid or port-carrying messages", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", challengeEvent(parent, "kept-value"));
    // Invalid shape, plain HTTP, wrong source, transferred port, extra field
    // and non-challenge kinds: none overwrites the slot.
    fake.dispatchWindow("message", challengeEvent(parent, ""));
    fake.dispatchWindow("message", challengeEvent(parent, "http-value", "http://localhost:3000"));
    fake.dispatchWindow("message", challengeEvent(parent, "port-value", ORIGIN, 1));
    fake.dispatchWindow("message", {
      source: parent,
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, kind: "challenge", challenge: "extra-field", nonce: NONCE },
      ports: [],
    });
    fake.dispatchWindow("message", {
      source: {},
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, kind: "challenge", challenge: "other-source" },
      ports: [],
    });
    fake.dispatchWindow("message", helloEvent(parent));
    fake.dispatch("DOMContentLoaded");
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    expect((posted[1]?.data as { challenge?: string }).challenge).toBe("kept-value");
    expect(JSON.stringify(posted)).not.toContain("http-value");
    expect(JSON.stringify(posted)).not.toContain("port-value");
    expect(JSON.stringify(posted)).not.toContain("other-source");
    expect(JSON.stringify(posted)).not.toContain("extra-field");
  });

  it("overwrites the slot for a later valid challenge from another HTTPS origin", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", challengeEvent(parent, "first-origin-value"));
    fake.dispatchWindow("message", challengeEvent(parent, "second-origin-value", "https://second.example"));
    fake.dispatch("DOMContentLoaded");
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    expect(posted[0]?.targetOrigin).toBe("https://second.example");
    expect((posted[1]?.data as { challenge?: string }).challenge).toBe("second-origin-value");
    expect(posted[1]?.targetOrigin).toBe("https://second.example");
    expect(JSON.stringify(posted)).not.toContain("first-origin-value");
  });

  it("clears the early buffer on a persisted pageshow before init", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", challengeEvent(parent, "cleared-value"));
    fake.dispatchWindow("pageshow", { persisted: true });
    fake.dispatch("DOMContentLoaded");
    // No initial, no elicited: the slot was cleared before the drain.
    expect(fake.posted()).toEqual([]);
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
  });

  it("answers the drained CHALLENGE from the same single agent (no orphan READY)", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", challengeEvent(parent, "single-agent-value"));
    fake.dispatch("DOMContentLoaded");
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    // Exactly one agent was created for the drain (observer + timer once).
    expect(fake.started()).toEqual({ observers: 1, intervals: 1 });
    expect((posted[1]?.data as { challenge?: string }).challenge).toBe("single-agent-value");
    // A post-init CHALLENGE is answered exactly once: no second listener
    // answering from an orphan agent.
    fake.dispatchWindow("message", challengeEvent(parent, "post-init-value"));
    const after = fake.posted();
    expect(after).toHaveLength(3);
    expect((after[2]?.data as { challenge?: string }).challenge).toBe("post-init-value");
    expect(after.filter((entry) => (entry.data as { challenge?: string }).challenge !== undefined)).toHaveLength(2);
  });
});

describe("browser agent bfcache restoration (P1)", () => {
  it("survives a persisted pagehide: pageshow announces once, re-CHALLENGE resumes", async () => {
    const fake = installFakeGlobals("interactive");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", helloEvent(parent));
    expect(fake.posted()).toHaveLength(1);
    // Persisted pagehide = bfcache entry: the agent must stay alive.
    fake.dispatchWindow("pagehide", { persisted: true });
    // The persisted pageshow announces exactly once, unbound.
    fake.dispatchWindow("pageshow", { persisted: true });
    const afterRestore = fake.posted();
    expect(afterRestore).toHaveLength(2);
    expect(afterRestore[1]?.data).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
    });
    expect(afterRestore[1]?.targetOrigin).toBe(ORIGIN);
    // A later CHALLENGE re-binds the same agent.
    fake.dispatchWindow("message", challengeEvent(parent, "resumed-value"));
    const afterResume = fake.posted();
    expect(afterResume).toHaveLength(3);
    expect((afterResume[2]?.data as { challenge?: string }).challenge).toBe("resumed-value");
    expect(afterResume[2]?.targetOrigin).toBe(ORIGIN);
  });

  it("disposes on a non-persisted pagehide and stays silent", async () => {
    const fake = installFakeGlobals("interactive");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = (globalThis as unknown as Record<string, { parent: unknown }>)["window"]
      .parent as unknown;
    fake.dispatchWindow("message", helloEvent(parent));
    expect(fake.posted()).toHaveLength(1);
    fake.dispatchWindow("pagehide", { persisted: false });
    // No resurrection: further messages and pageshows post nothing.
    fake.dispatchWindow("pageshow", { persisted: true });
    fake.dispatchWindow("message", challengeEvent(parent, "after-dispose"));
    expect(fake.posted()).toHaveLength(1);
  });
});
