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

import { encodeAnchor } from "../src/anchor-codec.js";
import { FRAME_PROTOCOL } from "../src/frame-protocol.js";
import { isValidNonce, validateWindowMessage } from "../src/frame-validators.js";

const ORIGIN = "https://pages-uuid.pages.sent-tech.ca";
const OTHER_ORIGIN = "https://evil.example";
const NONCE = "abcdefghijklmnopqrstuv";
const RELEASE = "edition-2026-12-01";
const TOKEN = `v1.${"A".repeat(43)}`;
const OTHER_TOKEN = `v1.${"B".repeat(43)}`;
const META_NAME = "sentropic-reader-document";
const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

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
  dispatch(type: string, event?: unknown): void;
  dispatchWindow(type: string, event: unknown): void;
  posted(): PostedMessage[];
  windowOptionsFor(type: string): unknown[];
  documentOptionsFor(type: string): unknown[];
}

const KEY_NAMES = ["window", "document", "MutationObserver", "ResizeObserver"] as const;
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

/**
 * `readerMeta` stands for the element immediately preceding the agent's own
 * script: its attributes are read live, so a test can change them after the
 * evaluation and prove the token is never re-read. `null` means the script
 * has no current-script element at all (the pre-0.3.0 harness shape).
 */
function installFakeGlobals(
  readyState: string,
  readerMeta: Record<string, string> | null = null,
): FakeEnvironment {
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
    currentScript:
      readerMeta === null
        ? null
        : {
            previousElementSibling: {
              namespaceURI: XHTML_NAMESPACE,
              localName: "meta",
              getAttribute: (name: string): string | null => readerMeta[name] ?? null,
            },
          },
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
    dispatch: (type: string, event: unknown = {}): void => {
      const list = [...(docListeners.get(type) ?? [])];
      for (const entry of list) {
        entry.fn(event);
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

function parentWindow(): unknown {
  return (globalThis as unknown as { window: { parent: unknown } }).window.parent;
}

interface FakePort {
  posted: string[];
  onmessage: ((event: { data: unknown; ports: unknown[] }) => void) | null;
  postMessage(data: string): void;
  close(): void;
}

function fakePort(): FakePort {
  const port: FakePort = {
    posted: [],
    onmessage: null,
    postMessage(data: string): void {
      port.posted.push(data);
    },
    close(): void {},
  };
  return port;
}

function bindEvent(parent: unknown, port: FakePort, origin = ORIGIN): Record<string, unknown> {
  return {
    source: parent,
    origin,
    data: { protocol: FRAME_PROTOCOL, kind: "bind", nonce: NONCE },
    ports: [port],
  };
}

function challengeEvent(parent: unknown, challenge: string, origin = ORIGIN, portCount = 0): Record<string, unknown> {
  return {
    source: parent,
    origin,
    data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge },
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
  vi.restoreAllMocks();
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

describe("browser agent layout signals", () => {
  type Scope = Record<string, unknown> & { window: Record<string, unknown>; document: Record<string, unknown> };
  const scope = globalThis as unknown as Scope;

  /** An agent bound to a shell, whose frames and clock the test drives. */
  async function boundAgent() {
    const fake = installFakeGlobals("complete");
    const clock = { now: 1_000 };
    vi.spyOn(Date, "now").mockImplementation(() => clock.now);
    const frames: (() => void)[] = [];
    scope.window["requestAnimationFrame"] = (run: () => void): number => frames.push(run);
    const filters: string[][] = [];
    scope["MutationObserver"] = class {
      observe(_target: unknown, options: { attributeFilter: string[] }): void { filters.push(options.attributeFilter); }
      disconnect(): void {}
    };
    const sizes = { observed: [] as unknown[], notify: (): void => {}, disconnected: 0 };
    scope["ResizeObserver"] = class {
      constructor(notify: () => void) { sizes.notify = notify; }
      observe(target: unknown): void { sizes.observed.push(target); }
      disconnect(): void { sizes.disconnected += 1; }
    };
    const html = { name: "html" };
    scope.document["documentElement"] = html;
    vi.resetModules();
    await import("../src/agent.js");
    const port = fakePort();
    fake.dispatchWindow("message", helloEvent(parentWindow()));
    fake.dispatchWindow("message", bindEvent(parentWindow(), port));
    const frame = (): void => { for (const run of frames.splice(0)) run(); };
    const watch = (revision: number): void => port.onmessage?.({
      data: JSON.stringify({
        type: "watch", revision, part: 0, final: true,
        entries: [{ handle: revision, sectionKey: encodeAnchor({ t: "element", sel: ":scope", aid: "block", v: RELEASE }) }],
      }),
      ports: [],
    });
    const revisions = (): number[] => port.posted.map((text) => JSON.parse(text) as { type: string; revision: number })
      .filter((message) => message.type === "geometry").map((message) => message.revision);
    frame();
    return { fake, clock, frames, frame, watch, revisions, filters, sizes, html };
  }

  it("asks for frames until a refused position has left, then stops", async () => {
    const { clock, frames, frame, watch, revisions } = await boundAgent();
    for (const revision of [0, 1]) watch(revision);
    expect(revisions()).toEqual([0]);
    // The budget comes back after 50 ms: no scroll and no resize will ask again.
    for (let count = 0; count < 3; count += 1) {
      clock.now += 16;
      expect(frames).toHaveLength(1);
      frame();
    }
    expect(revisions()).toEqual([0]);
    clock.now += 2;
    frame();
    expect(revisions()).toEqual([0, 1]);
    expect(frames).toHaveLength(0);
  });

  it("measures again when a figure fills the frame, an animation ends or the document changes size", async () => {
    const { fake, frames, frame, filters, sizes, html } = await boundAgent();
    expect(filters[0]).toContain("data-fullscreen");
    expect(sizes.observed).toEqual([html]);
    const events = ["fullscreenchange", "transitionend", "animationend"];
    for (const signal of [...events.map((type) => () => fake.dispatch(type)), () => sizes.notify()]) {
      expect(frames).toHaveLength(0);
      signal();
      expect(frames).toHaveLength(1);
      frame();
    }
    fake.dispatchWindow("pagehide", { persisted: false });
    expect(sizes.disconnected).toBe(1);
    for (const type of events) fake.dispatch(type);
    expect(frames).toHaveLength(0);
  });
});

describe("browser agent early buffer (ruling 4)", () => {
  it("drains the latest valid CHALLENGE with the initial READY first", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", challengeEvent(parent, "first-value"));
    fake.dispatchWindow("message", challengeEvent(parent, "second-value"));
    // Nothing leaves before the deferred init.
    expect(fake.posted()).toEqual([]);
    fake.dispatch("DOMContentLoaded");
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    // Initial before elicited (T3/T10 two-READY invariant), both to the
    // challenge origin, never "*". P2-1: both READYs pass the package's
    // own validator — the nonce is the minted pre-`hello` placeholder
    // (open point), never an empty one — and only the elicited one
    // carries the challenge.
    const initial = posted[0]?.data as { nonce?: unknown; challenge?: unknown };
    const elicited = posted[1]?.data as { nonce?: unknown; challenge?: unknown };
    expect(initial).toMatchObject({ protocol: FRAME_PROTOCOL, kind: "ready" });
    expect(initial).not.toHaveProperty("challenge");
    expect(validateWindowMessage(initial).ok).toBe(true);
    expect(isValidNonce(initial.nonce)).toBe(true);
    expect(initial.nonce).not.toBe(NONCE);
    expect(elicited).toMatchObject({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      challenge: "second-value",
    });
    expect(validateWindowMessage(elicited).ok).toBe(true);
    expect(isValidNonce(elicited.nonce)).toBe(true);
    // One minted placeholder per agent: both READYs agree.
    expect(elicited.nonce).toBe(initial.nonce);
    expect(posted[1]?.targetOrigin).toBe(ORIGIN);
    for (const entry of posted) expect(entry.targetOrigin).not.toBe("*");
    // The superseded value is never announced.
    expect(JSON.stringify(posted)).not.toContain("first-value");
  });

  it("leaves the slot untouched for invalid or port-carrying messages", async () => {
    const fake = installFakeGlobals("loading");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", challengeEvent(parent, "kept-value"));
    // Invalid shape, plain HTTP, wrong source, transferred port, extra field
    // and non-challenge kinds: none overwrites the slot.
    fake.dispatchWindow("message", challengeEvent(parent, ""));
    fake.dispatchWindow("message", challengeEvent(parent, "http-value", "http://localhost:3000"));
    fake.dispatchWindow("message", challengeEvent(parent, "port-value", ORIGIN, 1));
    fake.dispatchWindow("message", {
      source: parent,
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: "extra-field", nonce: NONCE },
      ports: [],
    });
    fake.dispatchWindow("message", {
      source: {},
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: "other-source" },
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
    const parent = parentWindow();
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
    const parent = parentWindow();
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
    const parent = parentWindow();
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
    const parent = parentWindow();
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
    const parent = parentWindow();
    fake.dispatchWindow("message", helloEvent(parent));
    expect(fake.posted()).toHaveLength(1);
    fake.dispatchWindow("pagehide", { persisted: false });
    // No resurrection: further messages and pageshows post nothing.
    fake.dispatchWindow("pageshow", { persisted: true });
    fake.dispatchWindow("message", challengeEvent(parent, "after-dispose"));
    expect(fake.posted()).toHaveLength(1);
  });
});

// P2 (public token surface): the reader token never travels through an
// option, a handle field or the agent class. It is captured once at
// evaluation into the entry's module scope and attached, by the entry alone,
// to the challenge-elicited READY — so its placement is asserted here, on
// the very path the shipped bundle runs.
describe("browser agent reader token (§2, §3)", () => {
  const readerMeta = (content: string, name = META_NAME): Record<string, string> => ({ name, content });

  it("attaches the captured token to challenge-elicited READYs only", async () => {
    const fake = installFakeGlobals("interactive", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", helloEvent(parent));
    // Initial READY: exactly the 0.2.2 schema.
    expect(fake.posted()).toEqual([
      { data: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE }, targetOrigin: ORIGIN },
    ]);
    // First challenge, a same-value re-send, then a rotation: each answer
    // carries the echo and the same captured token, to the bound origin.
    fake.dispatchWindow("message", challengeEvent(parent, "first-value"));
    fake.dispatchWindow("message", challengeEvent(parent, "first-value"));
    fake.dispatchWindow("message", challengeEvent(parent, "rotated-value"));
    expect(fake.posted().slice(1)).toEqual(
      ["first-value", "first-value", "rotated-value"].map((challenge) => ({
        data: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, challenge, docToken: TOKEN },
        targetOrigin: ORIGIN,
      })),
    );
    // Restoration announcement: unbound, neither field.
    fake.dispatchWindow("pageshow", { persisted: true });
    expect(fake.posted()[4]).toEqual({
      data: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE },
      targetOrigin: ORIGIN,
    });
    // The next CHALLENGE re-binds with the same captured token.
    fake.dispatchWindow("message", challengeEvent(parent, "resumed-value"));
    const posted = fake.posted();
    expect(posted).toHaveLength(6);
    expect(posted[5]).toEqual({
      data: {
        protocol: FRAME_PROTOCOL,
        kind: "ready",
        nonce: NONCE,
        challenge: "resumed-value",
        docToken: TOKEN,
      },
      targetOrigin: ORIGIN,
    });
    // The token rides exactly the four elicited READYs, never "*".
    const carriers = posted.filter((entry) => JSON.stringify(entry.data).includes(TOKEN));
    expect(carriers).toHaveLength(4);
    for (const entry of carriers) {
      expect(entry.targetOrigin).toBe(ORIGIN);
      expect(entry.data).toHaveProperty("challenge");
    }
  });

  it("answers a pre-hello CHALLENGE with the token to its validated origin only", async () => {
    const fake = installFakeGlobals("interactive", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    fake.dispatchWindow("message", challengeEvent(parentWindow(), "pre-hello-value"));
    const posted = fake.posted();
    expect(posted).toHaveLength(1);
    // P2-1: the elicited READY carries the echo and the token, and passes
    // the package's own validator — the pre-`hello` nonce is the minted
    // placeholder (open point), never an empty one.
    const ready = posted[0]?.data as {
      nonce?: unknown;
      challenge?: unknown;
      docToken?: unknown;
    };
    expect(ready).toMatchObject({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      challenge: "pre-hello-value",
      docToken: TOKEN,
    });
    expect(validateWindowMessage(ready).ok).toBe(true);
    expect(isValidNonce(ready.nonce)).toBe(true);
    expect(posted[0]?.targetOrigin).toBe(ORIGIN);
  });

  it("drains the early CHALLENGE with the token on the elicited READY, not the initial one", async () => {
    const fake = installFakeGlobals("loading", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    fake.dispatchWindow("message", challengeEvent(parentWindow(), "early-value"));
    expect(fake.posted()).toEqual([]);
    fake.dispatch("DOMContentLoaded");
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    // The initial READY is exactly the 0.2.2 schema: minted nonce, no
    // challenge, no token. The elicited READY adds the challenge and the
    // token. Both pass the shared validator (P2-1 oracle).
    const initial = posted[0]?.data as { nonce?: unknown; challenge?: unknown; docToken?: unknown };
    const elicited = posted[1]?.data as { nonce?: unknown; challenge?: unknown; docToken?: unknown };
    expect(initial).toMatchObject({ protocol: FRAME_PROTOCOL, kind: "ready" });
    expect(initial).not.toHaveProperty("challenge");
    expect(initial).not.toHaveProperty("docToken");
    expect(validateWindowMessage(initial).ok).toBe(true);
    expect(isValidNonce(initial.nonce)).toBe(true);
    expect(elicited).toMatchObject({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      challenge: "early-value",
      docToken: TOKEN,
    });
    expect(validateWindowMessage(elicited).ok).toBe(true);
    expect(isValidNonce(elicited.nonce)).toBe(true);
    expect(elicited.nonce).toBe(initial.nonce);
    expect(posted[1]?.targetOrigin).toBe(ORIGIN);
  });

  it("keeps the held challenge on the READY answering hello, without the token", async () => {
    // P1-1 on the shipped path: CHALLENGE, then `hello` — the second READY
    // stays bound (the held challenge rides it, §4.3) so it can never
    // de-establish the generation, but being `hello`-elicited and not
    // challenge-elicited it stays token-less (§3, fail-closed open
    // point): it clears the banner and completes the handshake, never
    // establishes or lifts anything on its own.
    const fake = installFakeGlobals("interactive", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", challengeEvent(parent, "held-value"));
    const bound = fake.posted()[0]?.data as { challenge?: unknown; docToken?: unknown };
    expect(bound).toMatchObject({ kind: "ready", challenge: "held-value", docToken: TOKEN });
    expect(validateWindowMessage(bound).ok).toBe(true);
    fake.dispatchWindow("message", helloEvent(parent));
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    const answer = posted[1]?.data as Record<string, unknown>;
    expect(answer).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: NONCE,
      challenge: "held-value",
    });
    expect(answer).not.toHaveProperty("docToken");
    expect(validateWindowMessage(answer).ok).toBe(true);
    expect(posted[1]?.targetOrigin).toBe(ORIGIN);
    // The handshake completes on that bound answer: the port binds and the
    // ack keeps the challenge continuity.
    const port = fakePort();
    fake.dispatchWindow("message", bindEvent(parent, port));
    expect(port.onmessage).not.toBe(null);
    expect(JSON.parse(port.posted[0] ?? "{}") as Record<string, unknown>).toEqual({
      type: "ack",
      nonce: NONCE,
      challenge: "held-value",
    });
  });

  it.each([
    ["no current script", null],
    ["a wrong meta name", readerMeta(TOKEN, "description")],
    ["a v2 token", readerMeta(`v2.${"A".repeat(43)}`)],
    ["a malformed token", readerMeta("v1.short")],
  ])("degrades to token-less with %s", async (_label, meta) => {
    const fake = installFakeGlobals("interactive", meta);
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", helloEvent(parent));
    fake.dispatchWindow("message", challengeEvent(parent, "some-value"));
    expect(fake.posted()[1]).toEqual({
      data: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: NONCE, challenge: "some-value" },
      targetOrigin: ORIGIN,
    });
    expect(JSON.stringify(fake.posted())).not.toContain("docToken");
  });

  it("never re-reads the token after evaluation", async () => {
    // Captured once: a later change of the adjacent meta is not picked up.
    const captured = readerMeta(TOKEN);
    const first = installFakeGlobals("interactive", captured);
    vi.resetModules();
    await import("../src/agent.js");
    captured["content"] = OTHER_TOKEN;
    first.dispatchWindow("message", challengeEvent(parentWindow(), "value-one"));
    // P2-3: the first token-bearing READY passes the package's own
    // validator — the minted pre-`hello` nonce included — like every later
    // one, not only the bare-eye token check.
    const firstReady = first.posted()[0]?.data as {
      nonce?: unknown;
      challenge?: unknown;
      docToken?: unknown;
    };
    expect(firstReady.docToken).toBe(TOKEN);
    expect(validateWindowMessage(firstReady).ok).toBe(true);
    expect(isValidNonce(firstReady.nonce)).toBe(true);
    expect(JSON.stringify(first.posted())).not.toContain(OTHER_TOKEN);

    // Nothing captured: a token spliced in afterwards stays ordinary content.
    vi.resetModules();
    delete (globalThis as Record<string, unknown>)[REALM_KEY as unknown as string];
    const missing = readerMeta("not-a-token");
    const second = installFakeGlobals("interactive", missing);
    await import("../src/agent.js");
    missing["content"] = TOKEN;
    second.dispatchWindow("message", challengeEvent(parentWindow(), "value-two"));
    expect(second.posted()).toHaveLength(1);
    const bare = second.posted()[0]?.data as { nonce?: unknown; challenge?: unknown };
    expect(bare).toMatchObject({ protocol: FRAME_PROTOCOL, kind: "ready", challenge: "value-two" });
    expect(validateWindowMessage(bare).ok).toBe(true);
    expect(isValidNonce(bare.nonce)).toBe(true);
    expect(JSON.stringify(second.posted())).not.toContain("docToken");
  });

  it("never puts the token on a port message", async () => {
    const fake = installFakeGlobals("interactive", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", helloEvent(parent));
    fake.dispatchWindow("message", challengeEvent(parent, "held-value"));
    const port = fakePort();
    fake.dispatchWindow("message", bindEvent(parent, port));
    expect(port.onmessage).not.toBe(null);
    port.onmessage?.({
      data: JSON.stringify({ type: "arm", pickId: "pick-1", version: RELEASE }),
      ports: [],
    });
    fake.dispatch("keydown", { key: "Escape" });
    const sent = port.posted.map((text) => JSON.parse(text) as Record<string, unknown>);
    // Positive control: the port did carry stamped messages.
    expect(sent).toEqual([
      { type: "ack", nonce: NONCE, challenge: "held-value" },
      { type: "disarmed", pickId: "pick-1", reason: "escape", challenge: "held-value" },
    ]);
    expect(port.posted.join("")).not.toContain(TOKEN);
    expect(port.posted.join("")).not.toContain("docToken");
  });

  it("announces a pre-hello restoration through the entry's own posting path (P2-3)", async () => {
    // The controller-level twin drives `handlePageShow` directly; this one
    // goes through the entry's `pageshow` listener and its postReady — the
    // path the shipped bundle runs — with a captured token, so the
    // announcement proves token-less on the real exit.
    const fake = installFakeGlobals("interactive", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", challengeEvent(parent, "pre-hello-value"));
    expect(fake.posted()).toHaveLength(1);
    const elicited = fake.posted()[0]?.data as { nonce?: unknown };
    fake.dispatchWindow("pageshow", { persisted: true });
    const posted = fake.posted();
    expect(posted).toHaveLength(2);
    // Unbound by construction: no challenge and no token — even though one
    // was captured and still matches — validator-clean, and stamped with
    // the same minted placeholder nonce as the elicited READY.
    const announcement = posted[1]?.data as {
      nonce?: unknown;
      challenge?: unknown;
      docToken?: unknown;
    };
    expect(announcement).toMatchObject({ protocol: FRAME_PROTOCOL, kind: "ready" });
    expect(announcement).not.toHaveProperty("challenge");
    expect(announcement).not.toHaveProperty("docToken");
    expect(validateWindowMessage(announcement).ok).toBe(true);
    expect(isValidNonce(announcement.nonce)).toBe(true);
    expect(announcement.nonce).toBe(elicited.nonce);
    // OP-4: the announcement goes to the challenge origin, never "*".
    expect(posted[1]?.targetOrigin).toBe(ORIGIN);
    expect(posted[1]?.targetOrigin).not.toBe("*");
    // The anchored silence holds until the next CHALLENGE re-binds, and
    // that answer carries the token again.
    fake.dispatchWindow("message", challengeEvent(parent, "resumed-value"));
    const resumed = fake.posted();
    expect(resumed).toHaveLength(3);
    expect(resumed[2]?.data).toEqual({
      protocol: FRAME_PROTOCOL,
      kind: "ready",
      nonce: elicited.nonce,
      challenge: "resumed-value",
      docToken: TOKEN,
    });
  });

  it("never re-binds the shell origin on a repeated hello from another origin (P1-2)", async () => {
    // Entry-level negative twin of the controller regression: a `hello`
    // from a second HTTPS origin while the first is bound must be dropped
    // whole — no READY, no re-bind, no challenge leak across origins.
    const fake = installFakeGlobals("interactive");
    vi.resetModules();
    await import("../src/agent.js");
    const parent = parentWindow();
    fake.dispatchWindow("message", helloEvent(parent));
    fake.dispatchWindow("message", challengeEvent(parent, "held-value"));
    expect(fake.posted()).toHaveLength(2);
    fake.dispatchWindow("message", helloEvent(parent, OTHER_ORIGIN));
    expect(fake.posted()).toHaveLength(2);
    fake.dispatchWindow("message", challengeEvent(parent, "leak-value", OTHER_ORIGIN));
    expect(fake.posted()).toHaveLength(2);
    // The bound origin still gets every answer.
    fake.dispatchWindow("message", challengeEvent(parent, "bound-value"));
    const posted = fake.posted();
    expect(posted).toHaveLength(3);
    expect((posted[2]?.data as { challenge?: string }).challenge).toBe("bound-value");
    expect(posted[2]?.targetOrigin).toBe(ORIGIN);
    expect(posted[2]?.targetOrigin).not.toBe("*");
  });

  it("accepts the ratified { type: 'challenge' } envelope and echoes it as `challenge` (OP-1, OP-4)", async () => {
    const fake = installFakeGlobals("interactive", readerMeta(TOKEN));
    vi.resetModules();
    await import("../src/agent.js");
    fake.dispatchWindow("message", challengeEvent(parentWindow(), "opaque-value"));
    const posted = fake.posted();
    expect(posted).toHaveLength(1);
    const ready = posted[0]?.data as Record<string, unknown>;
    // Same field name for the echo in READY (OP-1), token alongside it,
    // and the validated pre-hello origin as the only target (OP-4).
    expect(ready["challenge"]).toBe("opaque-value");
    expect(ready["docToken"]).toBe(TOKEN);
    expect(validateWindowMessage(ready).ok).toBe(true);
    expect(posted[0]?.targetOrigin).toBe(ORIGIN);
    for (const entry of posted) expect(entry.targetOrigin).not.toBe("*");
    // The r3 `{ kind: 'challenge' }` envelope is refused on the shipped
    // path: nothing is stored, nothing answered.
    fake.dispatchWindow("message", {
      source: parentWindow(),
      origin: ORIGIN,
      data: { protocol: FRAME_PROTOCOL, kind: "challenge", challenge: "old-shape" },
      ports: [],
    });
    expect(fake.posted()).toHaveLength(1);
  });
});
