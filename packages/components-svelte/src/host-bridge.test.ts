import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOST_NS, hostBridge, hostReady } from "./lib/host-bridge.js";

const state = { ns: "sentropic.host.v2", type: "host.state", pinned: true };

function frame(kind: "direct" | "nested" | "top" = "direct") {
  const actualParent = { postMessage: vi.fn() };
  let listener: ((event: MessageEvent) => void) | undefined;
  const mock = {
    parent: actualParent,
    top: kind === "direct" ? actualParent : {},
    setTimeout: vi.fn(setTimeout),
    clearTimeout,
    document: { documentElement: { dataset: { stHostPending: "" } } },
    addEventListener: vi.fn((_: string, fn: typeof listener) => { listener = fn; }),
    removeEventListener: vi.fn(() => { listener = undefined; }),
  };
  const win = mock as unknown as Window;
  if (kind === "top") Object.assign(mock, { parent: win, top: win });
  function send(data: unknown = state, options: Partial<MessageEvent> = {}) {
    listener?.({ data, isTrusted: true, ports: [], source: actualParent, ...options } as MessageEvent);
  }
  return { mock, win, actualParent, send };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("direct host protocol", () => {
  it("snapshots the two message literals and listens before sending", () => {
    const { win, mock, actualParent, send } = frame();
    const bridge = hostBridge(win);
    expect(mock.addEventListener).toHaveBeenCalledExactlyOnceWith("message", expect.any(Function));
    expect(mock.addEventListener.mock.invocationCallOrder[0]).toBeLessThan(actualParent.postMessage.mock.invocationCallOrder[0]);
    expect([actualParent.postMessage.mock.calls[0], state]).toMatchInlineSnapshot(`
      [
        [
          {
            "ns": "sentropic.host.v2",
            "type": "page.hello",
          },
          "*",
        ],
        {
          "ns": "sentropic.host.v2",
          "pinned": true,
          "type": "host.state",
        },
      ]
    `);
    send();
    expect(bridge.view()).toBe("collapsed");
  });

  it("only schedules the zero-delay task during a slow start", async () => {
    const { win, mock, actualParent, send } = frame();
    vi.stubGlobal("window", win);
    const ready = hostReady();
    expect(hostReady()).toBe(ready);
    expect(mock.setTimeout.mock.calls.map(([, delay]) => delay)).toEqual([0]);
    vi.setSystemTime(Date.now() + 300);
    send();
    await ready;
    vi.advanceTimersByTime(2000);
    expect(actualParent.postMessage).toHaveBeenCalledTimes(1);
    expect(hostBridge(win).view()).toBe("collapsed");
    expect(mock.document.documentElement.dataset).toEqual({});
  });

  it("reveals at 120 ms, retries three times and applies even a much later answer", async () => {
    const { win, actualParent, send } = frame();
    vi.stubGlobal("window", win);
    const bridge = hostBridge(win);
    const ready = hostReady();
    const subscriber = vi.fn();
    const stop = bridge.subscribe(subscriber);
    vi.advanceTimersByTime(119);
    expect(bridge.view()).toBe("pending");
    vi.advanceTimersByTime(1);
    await ready;
    expect(bridge.view()).toBe("full");
    vi.advanceTimersByTime(4880);
    expect(actualParent.postMessage).toHaveBeenCalledTimes(4);
    expect(bridge.view()).toBe("full");
    send();
    expect(subscriber.mock.calls).toEqual([["full", false], ["collapsed", true]]);
    stop();
    send({ ...state, pinned: false });
    expect(subscriber).toHaveBeenCalledTimes(2);
    expect(hostReady()).toBe(ready);
  });

  it("ignores wrong source, transferred ports, untrusted dispatches and inexact fields", () => {
    const { win, send } = frame();
    const bridge = hostBridge(win);
    send(state, { source: win });
    send(state, { ports: [{} as MessagePort] });
    send(state, { isTrusted: false });
    for (const data of [null, { ...state, extra: 1 }, { ...state, pinned: 1 },
      { ...state, ns: "wrong" }, { ...state, type: "page.hello" }, { ns: HOST_NS, type: "host.state" }]) send(data);
    expect(bridge.view()).toBe("pending");
    send(state);
    expect(bridge.view()).toBe("collapsed");
  });

  it("shares a bridge across copies and replaces a malformed slot", async () => {
    const { win, actualParent } = frame();
    Object.assign(win, { [Symbol.for(HOST_NS)]: { view: 42 } });
    const a = hostBridge(win);
    vi.resetModules();
    const copy = await import("./lib/host-bridge.js");
    expect(copy.hostBridge(win)).toBe(a);
    expect(actualParent.postMessage).toHaveBeenCalledTimes(1);
    expect(a.claim()).toBe(true);
    expect(copy.hostBridge(win).claim()).toBe(false);
    a.release();
    expect(copy.hostBridge(win).claim()).toBe(true);
  });

  it("falls back to a normal header when setup fails", async () => {
    const { mock, win, actualParent } = frame();
    actualParent.postMessage.mockImplementation(() => { throw new Error("unavailable"); });
    vi.stubGlobal("window", win);
    await hostReady();
    expect(hostBridge(win).view()).toBe("full");
    expect(mock.removeEventListener).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits for a shared bridge even if its ready getter fails", async () => {
    const { win } = frame();
    vi.stubGlobal("window", win);
    let view: "pending" | "full" = "pending";
    let notify: ((view: "pending" | "full") => void) | undefined;
    const unsubscribe = vi.fn();
    Object.assign(win, { [Symbol.for(HOST_NS)]: {
      get ready() { throw new Error("unavailable"); },
      view: () => view,
      claim: () => true,
      release() {},
      subscribe(fn: typeof notify) { notify = fn; return unsubscribe; },
    } });
    const resolved = vi.fn();
    const ready = hostReady().then(resolved);
    await Promise.resolve();
    expect(resolved).not.toHaveBeenCalled();
    view = "full";
    notify?.(view);
    await ready;
    expect(resolved).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("does nothing in SSR, at top level and in a nested frame", async () => {
    for (const kind of ["top", "nested"] as const) {
      const { win, mock, actualParent } = frame(kind);
      expect(hostBridge(win).view()).toBe("full");
      expect(actualParent.postMessage).not.toHaveBeenCalled();
      expect(mock.setTimeout).not.toHaveBeenCalled();
    }
    vi.stubGlobal("window", undefined);
    expect(hostBridge().view()).toBe("full");
    expect(hostReady()).toBe(hostReady());
    await hostReady();
  });
});
