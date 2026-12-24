import { describe, expect, it } from "vitest";

import {
  FrameAgent,
  ReviewFrameHost,
  admitWatchEntries,
  encodeAnchor,
  type HostPort,
  type InboundHostPort,
} from "../src/index.js";
import { geometryWaits, handlePageShow } from "../src/frame-agent.js";

const ORIGIN = "https://pages-uuid.pages.sent-tech.ca";
const RELEASE = "edition-2026-12-01";

function elementKey(sel = "#cle-pages", aid: string | null = "cle-pages", v = RELEASE): string {
  return encodeAnchor({ t: "element", sel, ...(aid === null ? {} : { aid }), v });
}

function textKey(): string {
  return encodeAnchor({ t: "text", q: { exact: "First passage" }, v: RELEASE });
}

function regionKey(): string {
  return encodeAnchor({ t: "region", rect: { x: 0, y: 0, width: 0.5, height: 0.5 }, v: RELEASE });
}

function fakePort(): InboundHostPort & { posted: string[]; closed: boolean } {
  const port = {
    posted: [] as string[],
    closed: false,
    onmessage: null as ((event: { data: unknown }) => void) | null,
    postMessage(data: string): void {
      port.posted.push(data);
    },
    close(): void {
      port.closed = true;
    },
  };
  return port;
}

function agentPort(): { posted: string[]; closed: boolean } & HostPort {
  const port = {
    posted: [] as string[],
    closed: false,
    postMessage(data: string): void {
      port.posted.push(data);
    },
    close(): void {
      port.closed = true;
    },
  };
  return port;
}

describe("parent-side version guard (REVIEW-wonder P1)", () => {
  it("accepts current-edition anchors and downgrades stale aid blocks", () => {
    const admission = admitWatchEntries(
      [
        { handle: 0, sectionKey: elementKey() },
        { handle: 1, sectionKey: elementKey("#other", "other", "edition-2026-11-01") },
      ],
      RELEASE,
    );
    expect(admission.accepted.map((entry) => entry.handle)).toEqual([0, 1]);
    expect(admission.dropped).toEqual([]);
  });

  it("never resolves sel-only locators positionally across editions", () => {
    const admission = admitWatchEntries(
      [{ handle: 0, sectionKey: elementKey("#cle-pages", null, "edition-2026-11-01") }],
      RELEASE,
    );
    expect(admission.accepted).toEqual([]);
    expect(admission.dropped).toEqual([{ handle: 0, reason: "unattached-edition" }]);
  });

  it("keeps legacy and invalid anchors list-only in the shell", () => {
    const admission = admitWatchEntries(
      [
        { handle: 0, sectionKey: textKey() },
        { handle: 1, sectionKey: regionKey() },
        { handle: 2, sectionKey: "not-a-key" },
      ],
      RELEASE,
    );
    expect(admission.accepted).toEqual([]);
    expect(admission.dropped).toEqual([
      { handle: 0, reason: "deferred-anchor" },
      { handle: 1, reason: "deferred-anchor" },
      { handle: 2, reason: "invalid-anchor" },
    ]);
  });
});

describe("ReviewFrameHost handshake", () => {
  it("requires exact origin, source and challenge before bind", () => {
    const frameWindow = {};
    const host = new ReviewFrameHost({ targetOrigin: ORIGIN, release: RELEASE, frameWindow });
    const hello = host.beginHandshake();
    expect(hello.protocol).toBe("stp.review/1");
    expect(hello.release).toBe(RELEASE);

    const ready = { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce };
    expect(host.handleWindowEvent({ source: {}, origin: ORIGIN, data: ready, portCount: 0 }).outcome).toBe("ignored");
    expect(host.handleWindowEvent({ source: frameWindow, origin: "https://evil.example", data: ready, portCount: 0 }).outcome).toBe("ignored");
    expect(
      host.handleWindowEvent({
        source: frameWindow,
        origin: ORIGIN,
        data: { ...ready, nonce: "AAAAAAAAAAAAAAAAAAAAAA" },
        portCount: 0,
      }).outcome,
    ).toBe("ignored");
    expect(host.handleWindowEvent({ source: frameWindow, origin: ORIGIN, data: ready, portCount: 1 }).outcome).toBe("ignored");
    expect(host.getPhase()).toBe("handshake");

    const outcome = host.handleWindowEvent({ source: frameWindow, origin: ORIGIN, data: ready, portCount: 0 });
    expect(outcome.outcome).toBe("send-bind");
    expect(host.getPhase()).toBe("port-open");
  });

  it("retries once after 3 s, then fails closed", () => {
    let now = 0;
    const frameWindow = {};
    const closed: string[] = [];
    const host = new ReviewFrameHost({
      targetOrigin: ORIGIN,
      release: RELEASE,
      frameWindow,
      now: () => now,
      onClose: (reason) => closed.push(reason),
    });
    const first = host.beginHandshake();
    expect(host.handshakeDue()).toBe("wait");
    now += 3001;
    expect(host.handshakeDue()).toBe("retry");
    const second = host.retryHandshake();
    expect(second).not.toBe(null);
    expect(second?.nonce).not.toBe(first.nonce);
    expect(host.handshakeDue()).toBe("wait");
    now += 3001;
    expect(host.handshakeDue()).toBe("failed");
    host.noteHandshakeFailed();
    expect(host.getPhase()).toBe("closed");
    expect(closed).toEqual(["handshake-timeout"]);
  });

  it("refuses a non-HTTPS target origin at construction", () => {
    expect(() => new ReviewFrameHost({ targetOrigin: "http://localhost:3000", release: RELEASE, frameWindow: {} })).toThrow();
  });
});

function bindHost(now: () => number = Date.now): {
  host: ReviewFrameHost;
  frameWindow: object;
  port: InboundHostPort & { posted: string[]; closed: boolean };
  nonce: string;
} {
  const frameWindow = {};
  const picked: unknown[] = [];
  const host = new ReviewFrameHost({
    targetOrigin: ORIGIN,
    release: RELEASE,
    frameWindow,
    now,
    onPick: (message) => picked.push(message),
  });
  (host as unknown as { pickedLog: unknown[] }).pickedLog = picked;
  const hello = host.beginHandshake();
  const outcome = host.handleWindowEvent({
    source: frameWindow,
    origin: ORIGIN,
    data: { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce },
    portCount: 0,
  });
  expect(outcome.outcome).toBe("send-bind");
  const port = fakePort();
  host.attachPort(port, 1);
  host.handlePortText(JSON.stringify({ type: "ack", nonce: hello.nonce }));
  expect(host.getPhase()).toBe("bound");
  host.setViewport({ width: 800, height: 600 });
  return { host, frameWindow, port, nonce: hello.nonce };
}

describe("ReviewFrameHost budgets and flood handling", () => {
  it("enforces per-message, duplicate and per-revision budgets on watch", () => {
    const { host } = bindHost();
    const nine = Array.from({ length: 9 }, (_, i) => ({ handle: i, sectionKey: elementKey() }));
    expect(host.sendWatch({ revision: 0, part: 0, final: true, entries: nine }).ok).toBe(false);
    expect(
      host.sendWatch({ revision: 0, part: 0, final: true, entries: [0, 0].map((h) => ({ handle: h, sectionKey: elementKey() })) }).ok,
    ).toBe(false);

    // Each committed revision replaces the active set: filling one revision
    // to the 128 cap still leaves the next revision free to reuse handles.
    for (let batch = 0; batch < 16; batch += 1) {
      const entries = Array.from({ length: 8 }, (_, i) => ({ handle: batch * 8 + i, sectionKey: elementKey(`#h-${batch * 8 + i}`, `h-${batch * 8 + i}`) }));
      expect(host.sendWatch({ revision: batch, part: 0, final: true, entries }).ok).toBe(true);
    }
    expect(host.sendWatch({ revision: 16, part: 0, final: true, entries: [{ handle: 1000, sectionKey: elementKey() }] }).ok).toBe(true);
    expect(host.reveal(9999)).toEqual({ ok: false, reason: "unknown-handle" });
  });

  it("replaces the active handle set on each committed revision", () => {
    const { host } = bindHost();
    expect(host.sendWatch({ revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }, { handle: 1, sectionKey: elementKey("#other", "other") }] }).ok).toBe(true);
    expect(host.reveal(0)).toEqual({ ok: true });
    expect(host.reveal(1)).toEqual({ ok: true });
    // New revision reuses handle 1, drops handle 0, adds handle 2.
    expect(host.sendWatch({ revision: 1, part: 0, final: true, entries: [{ handle: 1, sectionKey: elementKey("#other", "other") }, { handle: 2, sectionKey: elementKey("#third", "third") }] }).ok).toBe(true);
    expect(host.reveal(0)).toEqual({ ok: false, reason: "unknown-handle" });
    expect(host.reveal(1)).toEqual({ ok: true });
    expect(host.reveal(2)).toEqual({ ok: true });
    // Replaying or rewinding a revision is refused.
    expect(host.sendWatch({ revision: 1, part: 0, final: true, entries: [{ handle: 1, sectionKey: elementKey() }] })).toEqual({ ok: false, reason: "stale-revision" });
    expect(host.sendWatch({ revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }] })).toEqual({ ok: false, reason: "stale-revision" });
  });

  it("sends cross-edition aid anchors and refuses sel-only stale keys", () => {
    const { host } = bindHost();
    // DESIGN §45: a stale `aid` key stays sendable (exact `aid` to block
    // level), so `admitWatchEntries` output always passes `sendWatch`.
    const staleAid = elementKey("#cle-pages", "cle-pages", "edition-2026-11-01");
    const admission = admitWatchEntries([{ handle: 0, sectionKey: staleAid }], RELEASE);
    expect(admission.accepted.map((entry) => entry.handle)).toEqual([0]);
    expect(admission.dropped).toEqual([]);
    expect(host.sendWatch({ revision: 0, part: 0, final: true, entries: admission.accepted }).ok).toBe(true);
    expect(host.reveal(0)).toEqual({ ok: true });
    // A cross-edition `sel`-only key is unattached: dropped by admission,
    // refused by `sendWatch`, and it never fails the admitted chunk.
    const selOnlyStale = elementKey("#cle-pages", null, "edition-2026-11-01");
    const selAdmission = admitWatchEntries([{ handle: 1, sectionKey: selOnlyStale }], RELEASE);
    expect(selAdmission.accepted).toEqual([]);
    expect(selAdmission.dropped).toEqual([{ handle: 1, reason: "unattached-edition" }]);
    expect(host.sendWatch({ revision: 1, part: 0, final: true, entries: [{ handle: 1, sectionKey: selOnlyStale }] })).toEqual({ ok: false, reason: "bad-edition" });
    expect(host.sendWatch({ revision: 1, part: 0, final: true, entries: [{ handle: 0, sectionKey: textKey() }] })).toEqual({ ok: false, reason: "bad-entry" });
    expect(host.sendWatch({ revision: 1, part: 0, final: true, entries: [{ handle: 0, sectionKey: "not-a-key" }] })).toEqual({ ok: false, reason: "bad-entry" });
    expect(host.getPhase()).toBe("bound");
  });

  it("rejects unexpected transferred ports on the bound port", () => {
    const { host } = bindHost();
    expect(host.sendWatch({ revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }] }).ok).toBe(true);
    host.handlePortText(JSON.stringify({ type: "geometry", revision: 0, seq: 0, entries: [{ handle: 0, state: "missing" }] }), 1);
    expect(host.getPhase()).toBe("closed");
  });

  it("discards stale sequences without closing", () => {
    let now = 0;
    const { host } = bindHost(() => now);
    host.sendWatch({ revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }] });
    const geometry = (seq: number): string =>
      JSON.stringify({ type: "geometry", revision: 0, seq, entries: [{ handle: 0, state: "missing" }] });
    host.handlePortText(geometry(0));
    now += 100;
    host.handlePortText(geometry(1));
    now += 100;
    host.handlePortText(geometry(1));
    expect(host.getStats().geometryAccepted).toBe(2);
    expect(host.getStats().discarded).toBe(1);
    expect(host.getPhase()).toBe("bound");
  });

  it("closes a flooding port", () => {
    const now = 0;
    const closed: string[] = [];
    const frameWindow = {};
    const host = new ReviewFrameHost({
      targetOrigin: ORIGIN,
      release: RELEASE,
      frameWindow,
      now: () => now,
      onClose: (reason, detail) => closed.push(`${reason}:${detail}`),
    });
    const hello = host.beginHandshake();
    host.handleWindowEvent({
      source: frameWindow,
      origin: ORIGIN,
      data: { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce },
      portCount: 0,
    });
    const port = fakePort();
    host.attachPort(port, 1);
    host.handlePortText(JSON.stringify({ type: "ack", nonce: hello.nonce }));
    host.sendWatch({ revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }] });

    // Five fresh messages at a frozen clock exhaust the burst of 4: flood.
    const geometry = (seq: number): string =>
      JSON.stringify({ type: "geometry", revision: 0, seq, entries: [{ handle: 0, state: "missing" }] });
    for (let seq = 0; seq < 5; seq += 1) host.handlePortText(geometry(seq));
    expect(host.getStats().geometryAccepted).toBe(4);
    expect(host.getPhase()).toBe("closed");
    expect(port.closed).toBe(true);
    expect(closed[0]?.startsWith("flood")).toBe(true);
  });

  it("closes on oversized or malformed port payloads", () => {
    const { host, port } = bindHost();
    host.handlePortText("x".repeat(32 * 1024 + 1));
    expect(host.getPhase()).toBe("closed");
    expect(port.closed).toBe(true);
  });
});

describe("ReviewFrameHost picked consumption", () => {
  it("consumes one canonical pick per armed id and edition", () => {
    const { host } = bindHost();
    expect(host.arm("pick-1", RELEASE)).toEqual({ ok: true });
    expect(host.arm("pick-2", RELEASE)).toEqual({ ok: false, reason: "already-armed" });
    const sectionKey = elementKey();
    host.handlePortText(
      JSON.stringify({ type: "picked", pickId: "pick-1", sectionKey, rect: { x: 1, y: 2, width: 10, height: 10 } }),
    );
    expect(host.getStats().picksAccepted).toBe(1);
    // Replaying the same pick id is rejected: one capture consumes the arm.
    host.handlePortText(
      JSON.stringify({ type: "picked", pickId: "pick-1", sectionKey, rect: { x: 1, y: 2, width: 10, height: 10 } }),
    );
    expect(host.getStats().picksRejected).toBe(1);
  });

  it("rejects stale editions, legacy anchors and non-canonical keys", () => {
    const { host } = bindHost();
    expect(host.arm("pick-1", RELEASE)).toEqual({ ok: true });
    const stale = elementKey("#cle-pages", "cle-pages", "edition-2026-11-01");
    host.handlePortText(JSON.stringify({ type: "picked", pickId: "pick-1", sectionKey: stale, rect: { x: 1, y: 2, width: 10, height: 10 } }));
    const legacy = textKey();
    host.handlePortText(JSON.stringify({ type: "picked", pickId: "pick-1", sectionKey: legacy, rect: { x: 1, y: 2, width: 10, height: 10 } }));
    // Reordered JSON decodes but never round-trips the canonical encoding.
    const reordered = `a1:${Buffer.from(JSON.stringify({ v: RELEASE, t: "element", sel: "#cle-pages", aid: "cle-pages" })).toString("base64url")}`;
    host.handlePortText(JSON.stringify({ type: "picked", pickId: "pick-1", sectionKey: reordered, rect: { x: 1, y: 2, width: 10, height: 10 } }));
    host.handlePortText(
      JSON.stringify({ type: "picked", pickId: "unknown-pick", sectionKey: elementKey(), rect: { x: 1, y: 2, width: 10, height: 10 } }),
    );
    expect(host.getStats().picksAccepted).toBe(0);
    expect(host.getStats().picksRejected).toBe(4);
    expect(host.getPhase()).toBe("bound");
  });

  it("bounds picked rects to the frame viewport like geometry", () => {
    const picked: { rect: { x: number; y: number; width: number; height: number } }[] = [];
    const frameWindow = {};
    const host = new ReviewFrameHost({
      targetOrigin: ORIGIN,
      release: RELEASE,
      frameWindow,
      onPick: (message) => picked.push(message as { rect: { x: number; y: number; width: number; height: number } }),
    });
    const hello = host.beginHandshake();
    host.handleWindowEvent({ source: frameWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce }, portCount: 0 });
    const port = fakePort();
    host.attachPort(port, 1);
    host.handlePortText(JSON.stringify({ type: "ack", nonce: hello.nonce }));
    host.setViewport({ width: 800, height: 600 });
    expect(host.arm("pick-vp", RELEASE)).toEqual({ ok: true });
    // Fully outside the viewport is rejected.
    host.handlePortText(JSON.stringify({ type: "picked", pickId: "pick-vp", sectionKey: elementKey(), rect: { x: 5000, y: 5000, width: 10, height: 10 } }));
    expect(host.getStats().picksRejected).toBe(1);
    expect(picked.length).toBe(0);
    // Partial overlap is clipped to the viewport before delivery.
    host.handlePortText(JSON.stringify({ type: "picked", pickId: "pick-vp", sectionKey: elementKey(), rect: { x: 790, y: 590, width: 20, height: 20 } }));
    expect(host.getStats().picksAccepted).toBe(1);
    expect(picked[0]?.rect).toEqual({ x: 790, y: 590, width: 10, height: 10 });
  });

  it("releases the arm on child-side disarm (Escape/timeout)", () => {
    const { host } = bindHost();
    expect(host.arm("pick-1", RELEASE)).toEqual({ ok: true });
    expect(host.arm("pick-2", RELEASE)).toEqual({ ok: false, reason: "already-armed" });
    host.handlePortText(JSON.stringify({ type: "disarmed", pickId: "pick-1", reason: "escape" }));
    expect(host.arm("pick-2", RELEASE)).toEqual({ ok: true });
    // A stale disarm never clears a newer arm.
    host.handlePortText(JSON.stringify({ type: "disarmed", pickId: "pick-1", reason: "timeout" }));
    expect(host.arm("pick-3", RELEASE)).toEqual({ ok: false, reason: "already-armed" });
    host.handlePortText(JSON.stringify({ type: "disarmed", pickId: "pick-2", reason: "timeout" }));
    expect(host.arm("pick-3", RELEASE)).toEqual({ ok: true });
  });
});

describe("FrameAgent child side", () => {
  function helloAgent(now?: () => number): { agent: FrameAgent; parentWindow: object; port: ReturnType<typeof agentPort>; nonce: string } {
    const agent = new FrameAgent({ now });
    const parentWindow = {};
    const hello = { protocol: "stp.review/1", kind: "hello", nonce: "abcdefghijklmnopqrstuv", release: RELEASE };
    const outcome = agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: hello, portCount: 0 }, parentWindow);
    expect(outcome.outcome).toBe("post-ready");
    const port = agentPort();
    const bind = agent.handleWindowEvent(
      { source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "bind", nonce: "abcdefghijklmnopqrstuv" }, portCount: 1 },
      parentWindow,
    );
    expect(bind.outcome).toBe("accept-bind");
    expect(agent.bindPort(port, 1)).toEqual({ ok: true });
    expect(agent.getPhase()).toBe("bound");
    return { agent, parentWindow, port, nonce: "abcdefghijklmnopqrstuv" };
  }

  it("learns origin and release from the first valid hello only", () => {
    const agent = new FrameAgent();
    const parentWindow = {};
    const other = {};
    expect(agent.handleWindowEvent({ source: other, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "hello", nonce: "abcdefghijklmnopqrstuv", release: RELEASE }, portCount: 0 }, parentWindow).outcome).toBe("ignored");
    expect(agent.handleWindowEvent({ source: parentWindow, origin: "http://localhost:3000", data: { protocol: "stp.review/1", kind: "hello", nonce: "abcdefghijklmnopqrstuv", release: RELEASE }, portCount: 0 }, parentWindow).outcome).toBe("ignored");
    expect(agent.getPhase()).toBe("idle");
    const outcome = agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "hello", nonce: "abcdefghijklmnopqrstuv", release: RELEASE }, portCount: 0 }, parentWindow);
    expect(outcome.outcome).toBe("post-ready");
  });

  it("commits watch revisions atomically and reports missing targets", () => {
    const { agent, port } = helloAgent();
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 0, part: 0, final: false, entries: [{ handle: 0, sectionKey: elementKey() }] }), ctx);
    expect(agent.hasCommittedHandles()).toBe(false);
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 0, part: 1, final: true, entries: [{ handle: 1, sectionKey: elementKey() }] }), ctx);
    expect(agent.hasCommittedHandles()).toBe(true);
    const geometries = port.posted.map((text) => JSON.parse(text)).filter((m) => m.type === "geometry");
    expect(geometries.length).toBeGreaterThan(0);
    expect(geometries[0].entries).toEqual([
      { handle: 0, state: "missing" },
      { handle: 1, state: "missing" },
    ]);
    // A stale revision never replaces the committed watch.
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 0, part: 0, final: true, entries: [] }), { ...ctx });
    expect(agent.hasCommittedHandles()).toBe(true);
    // Oversized chunks are discarded, never committed.
    const big = Array.from({ length: 9 }, (_, i) => ({ handle: 10 + i, sectionKey: elementKey() }));
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 1, part: 0, final: true, entries: big }), ctx);
    expect(agent.getStats().discarded).toBeGreaterThan(0);
  });

  it("arms one capture at a time and expires it", () => {
    let now = 0;
    const agent = new FrameAgent({ now: () => now, pickTimeoutMs: 5000 });
    const parentWindow = {};
    agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "hello", nonce: "abcdefghijklmnopqrstuv", release: RELEASE }, portCount: 0 }, parentWindow);
    agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "bind", nonce: "abcdefghijklmnopqrstuv" }, portCount: 1 }, parentWindow);
    const port = agentPort();
    agent.bindPort(port, 1);
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "p1", version: RELEASE }), ctx);
    expect(agent.isArmed()).toBe(true);
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "p2", version: RELEASE }), ctx);
    expect(agent.getStats().discarded).toBe(1);
    now += 6000;
    expect(agent.pollPickTimeout()).toBe(true);
    expect(agent.isArmed()).toBe(false);
    // Child-side timeout is signalled so the parent can re-arm.
    expect(port.posted.map((text) => JSON.parse(text)).filter((m) => m.type === "disarmed")).toEqual([{ type: "disarmed", pickId: "p1", reason: "timeout" }]);
  });

  it("signals child-side Escape disarm so the parent can re-arm", () => {
    const { agent, port } = helloAgent();
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    agent.handlePortText(JSON.stringify({ type: "arm", pickId: "esc-1", version: RELEASE }), ctx);
    expect(agent.isArmed()).toBe(true);
    agent.cancelPick();
    expect(agent.isArmed()).toBe(false);
    expect(port.posted.map((text) => JSON.parse(text)).filter((m) => m.type === "disarmed")).toEqual([{ type: "disarmed", pickId: "esc-1", reason: "escape" }]);
  });

  it("commits cross-edition aid anchors and leaves sel-only stale unattached", () => {
    let now = 0;
    const { agent, port } = helloAgent(() => now);
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    // DESIGN §45: a stale `aid` key commits by exact `aid` to block level.
    const staleAid = elementKey("#cle-pages", "cle-pages", "edition-2026-11-01");
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: staleAid }] }), ctx);
    expect(agent.hasCommittedHandles()).toBe(true);
    now += 50;
    // A mixed chunk commits every valid entry; the sel-only stale key stays
    // unattached without failing the chunk.
    const selOnlyStale = elementKey("#cle-pages", null, "edition-2026-11-01");
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 1, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }, { handle: 1, sectionKey: staleAid }, { handle: 2, sectionKey: selOnlyStale }] }), ctx);
    expect(agent.hasCommittedHandles()).toBe(true);
    const geometries = port.posted.map((text) => JSON.parse(text)).filter((m) => m.type === "geometry" && m.revision === 1);
    expect(geometries.length).toBeGreaterThan(0);
    expect(geometries[geometries.length - 1].entries).toEqual([
      { handle: 0, state: "missing" },
      { handle: 1, state: "missing" },
    ]);
  });

  it("closes the session on unexpected transferred ports", () => {
    const { agent } = helloAgent();
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 0, part: 0, final: true, entries: [{ handle: 0, sectionKey: elementKey() }] }), ctx, 1);
    expect(agent.getStats().discarded).toBe(1);
    expect(agent.hasCommittedHandles()).toBe(false);
    expect(agent.getPhase()).toBe("disposed");
  });

  it("retries dropped geometry on the next frame after the bucket admits", () => {
    let now = 0;
    const agent = new FrameAgent({ now: () => now });
    const parentWindow = {};
    agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "hello", nonce: "abcdefghijklmnopqrstuv", release: RELEASE }, portCount: 0 }, parentWindow);
    agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "bind", nonce: "abcdefghijklmnopqrstuv" }, portCount: 1 }, parentWindow);
    const port = agentPort();
    agent.bindPort(port, 1);
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    // Four distinct revisions at a frozen clock: the first one leaves, the others wait.
    for (let revision = 0; revision < 4; revision += 1) {
      agent.handlePortText(JSON.stringify({ type: "watch", revision, part: 0, final: true, entries: [{ handle: revision, sectionKey: elementKey(`#h-${revision}`, `h-${revision}`) }] }), ctx);
    }
    const sentBefore = port.posted.filter((text) => JSON.parse(text).type === "geometry").length;
    expect(sentBefore).toBe(1);
    expect(geometryWaits(agent)).toBe(true);
    // A later revision at the same instant is rate-limited: nothing is sent and the update stays pending.
    agent.handlePortText(JSON.stringify({ type: "watch", revision: 4, part: 0, final: true, entries: [{ handle: 40, sectionKey: elementKey("#h-40", "h-40") }] }), ctx);
    const sentLimited = port.posted.filter((text) => JSON.parse(text).type === "geometry").length;
    expect(sentLimited).toBe(1);
    now += 49;
    expect(agent.flushGeometry(ctx)).toBe(false);
    // Once the budget is back the pending update is retried, not lost.
    now += 1;
    expect(agent.flushGeometry(ctx)).toBe(true);
    expect(geometryWaits(agent)).toBe(false);
    const sentAfter = port.posted.filter((text) => JSON.parse(text).type === "geometry").length;
    expect(sentAfter).toBe(2);
    const last = JSON.parse(port.posted.filter((text) => JSON.parse(text).type === "geometry").at(-1) as string);
    expect(last.entries).toEqual([{ handle: 40, state: "missing" }]);
  });

  it("measures again after the clock was set back", () => {
    let now = 5_000_000;
    const { agent, port } = helloAgent(() => now);
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    const watch = (revision: number) =>
      agent.handlePortText(JSON.stringify({ type: "watch", revision, part: 0, final: true, entries: [{ handle: revision, sectionKey: elementKey() }] }), ctx);
    watch(0);
    now -= 3_600_000;
    watch(1);
    expect(port.posted.filter((text) => JSON.parse(text).type === "geometry")).toHaveLength(2);
  });

  it("waits for no budget once it is silenced or disposed", () => {
    const { agent, port } = helloAgent();
    const ctx = { root: null, viewportWidth: 800, viewportHeight: 600 };
    const watch = (revision: number) =>
      agent.handlePortText(JSON.stringify({ type: "watch", revision, part: 0, final: true, entries: [{ handle: revision, sectionKey: elementKey() }] }), ctx);
    agent.markGeometryDirty();
    expect(geometryWaits(new FrameAgent())).toBe(false);
    expect(geometryWaits(agent)).toBe(true);
    handlePageShow(agent, true);
    expect(geometryWaits(agent)).toBe(false);
    watch(0);
    expect(port.posted.filter((text) => JSON.parse(text).type === "geometry")).toEqual([]);
    expect(geometryWaits(agent)).toBe(false);
    agent.dispose();
    expect(geometryWaits(agent)).toBe(false);
  });

  it("keeps the session of a shell that is busy while the page scrolls", () => {
    let now = 0;
    let top = 0;
    // Updates of more than 64 blocks take two messages.
    const blocks = Array.from({ length: 70 }, (_, index) => ({
      getAttribute: (name: string) => (name === "data-anchor-id" ? `b-${index}` : null),
      getBoundingClientRect: () => ({ x: 0, y: top + index, width: 100, height: 20 }),
    }));
    const root = { getAttribute: () => null, querySelectorAll: () => blocks, contains: () => true } as unknown as Element;
    const ctx = { root, viewportWidth: 800, viewportHeight: 600 };
    for (const { watched, busy } of [{ watched: 1, busy: 150 }, { watched: 70, busy: 100 }]) {
      const sent: { at: number; text: string }[] = [];
      const parentWindow = {};
      const agent = new FrameAgent({ now: () => now });
      const closed: string[] = [];
      let bottom = 0;
      const host = new ReviewFrameHost({
        targetOrigin: ORIGIN, release: RELEASE, frameWindow: parentWindow, now: () => now,
        onGeometry: ({ entries }) => { bottom = entries.at(-1)?.rect?.y ?? bottom; },
        onClose: (reason) => closed.push(reason),
      });
      const hello = host.beginHandshake();
      agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: hello, portCount: 0 }, parentWindow);
      agent.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "bind", nonce: hello.nonce }, portCount: 1 }, parentWindow);
      host.handleWindowEvent({ source: parentWindow, origin: ORIGIN, data: { protocol: "stp.review/1", kind: "ready", nonce: hello.nonce }, portCount: 0 });
      const port: InboundHostPort = { postMessage: (text) => agent.handlePortText(text, ctx), close: () => {}, onmessage: null };
      host.attachPort(port, 1);
      agent.bindPort({ postMessage: (text) => sent.push({ at: now, text }), close: () => {} }, 1);
      const deliver = () => { for (const { text } of sent.splice(0)) port.onmessage?.({ data: text, ports: [] } as unknown as MessageEvent); };
      deliver();
      host.setViewport({ width: 800, height: 600 });
      for (let part = 0; part * 8 < watched; part += 1) {
        const entries = Array.from({ length: Math.min(8, watched - part * 8) }, (_, index) => ({
          handle: part * 8 + index, sectionKey: elementKey(`#b-${part * 8 + index}`, `b-${part * 8 + index}`),
        }));
        expect(host.sendWatch({ revision: 0, part, final: (part + 1) * 8 >= watched, entries }).ok).toBe(true);
      }
      // Ten seconds at 60 frames a second; the shell stops for a moment every second.
      for (let frame = 0; frame < 600; frame += 1) {
        now += 1000 / 60;
        top = frame % 200;
        agent.markGeometryDirty();
        agent.flushGeometry(ctx);
        if (now % 1000 > busy) deliver();
      }
      for (let frame = 0; frame < 12 && geometryWaits(agent); frame += 1) {
        now += 1000 / 60;
        agent.flushGeometry(ctx);
      }
      deliver();
      expect(closed, `${watched} blocks`).toEqual([]);
      expect(bottom).toBe(top + watched - 1);
    }
  });

  it("keeps SSR-safe imports with no DOM or port setup", async () => {
    expect(typeof window).toBe("undefined");
    const agentModule = await import("../src/agent.js");
    expect(typeof agentModule.startReviewAgent).toBe("function");
    expect(typeof agentModule.findReviewRoot).toBe("function");
  });
});
