export const HOST_NS = "sentropic.host.v2" as const;

export type HostView = "pending" | "full" | "collapsed";
type Subscriber = (view: HostView, late: boolean) => void;

interface HostBridge {
  view(): HostView;
  subscribe(fn: Subscriber): () => void;
  claim(): boolean;
  release(): void;
  ready?: Promise<void>;
  answered?(): boolean;
}

const slot = Symbol.for(HOST_NS);
const immediately = Promise.resolve();

function makeBridge(frame?: Window, parent?: Window) {
  let view: HostView = frame ? "pending" : "full";
  let answered = false;
  let claimed = false;
  let resolveReady = () => {};
  const ready = frame ? new Promise<void>((resolve) => { resolveReady = resolve; }) : immediately;
  const subscribers = new Set<Subscriber>();

  const bridge = {
    view: () => view,
    subscribe(fn: Subscriber) {
      subscribers.add(fn);
      return () => { subscribers.delete(fn); };
    },
    claim() {
      if (claimed) return false;
      claimed = true;
      return true;
    },
    release() {
      claimed = false;
      // Finish DOM cleanup before a waiting Header can fold.
      queueMicrotask(() => {
        if (!claimed) for (const fn of subscribers) fn(view, false);
      });
    },
    ready,
    answered: () => answered,
  };

  if (!frame || !parent) return bridge;

  const child = frame;
  const host = parent;
  const timers = new Set<number>();
  function update(next: HostView, late = false) {
    view = next;
    reveal(child);
    resolveReady();
    for (const fn of subscribers) fn(view, late);
  }

  function onMessage(event: MessageEvent) {
    if (!event.isTrusted || event.source !== host || event.ports.length !== 0) return;
    const data = event.data;
    if (!data || typeof data !== "object" || Object.keys(data).length !== 3 ||
        !Object.hasOwn(data, "ns") || !Object.hasOwn(data, "type") || !Object.hasOwn(data, "pinned") ||
        data.ns !== HOST_NS || data.type !== "host.state" || typeof data.pinned !== "boolean") return;

    const late = !answered && view === "full";
    answered = true;
    for (const timer of timers) child.clearTimeout(timer);
    timers.clear();
    update(data.pinned ? "collapsed" : "full", late);
  }

  function giveUp() {
    for (const timer of timers) child.clearTimeout(timer);
    timers.clear();
    child.removeEventListener("message", onMessage);
    update("full");
  }

  function hello() {
    host.postMessage({ ns: HOST_NS, type: "page.hello" }, "*");
  }

  function schedule(fn: () => void, delay: number) {
    const timer = child.setTimeout(() => {
      timers.delete(timer);
      try { fn(); } catch { giveUp(); }
    }, delay);
    timers.add(timer);
  }

  try {
    frame.addEventListener("message", onMessage);
    schedule(() => {
      if (answered) return;
      schedule(() => update("full"), 120);
      for (const delay of [150, 500, 1200]) schedule(hello, delay);
    }, 0);
    hello();
  } catch {
    giveUp();
  }
  return bridge;
}

const standalone = makeBridge();

function reveal(frame: Window) {
  const root = frame.document.documentElement;
  if (root) delete root.dataset.stHostPending;
}

export function hostBridge(frame: Window | undefined = typeof window === "undefined" ? undefined : window): HostBridge {
  if (!frame) return standalone;
  try {
    const scope = frame as Window & { [slot]?: HostBridge };
    const existing = scope[slot];
    if (existing && typeof existing.view === "function" && typeof existing.subscribe === "function" &&
        typeof existing.claim === "function" && typeof existing.release === "function") return existing;

    const parent = frame.parent;
    if (parent === frame || parent !== frame.top) return (scope[slot] = makeBridge());
    // Reserve the slot before starting the listener and timers so a failed write
    // cannot leave an unshared listener behind.
    scope[slot] = standalone;
    return (scope[slot] = makeBridge(frame, parent));
  } catch {
    try { reveal(frame); } catch { /* The pre-paint snippet has its own timeout. */ }
    return standalone;
  }
}

export function hostReady(): Promise<void> {
  const bridge = hostBridge();
  try {
    const ready = bridge.ready;
    if (ready instanceof Promise) return ready;
  } catch { /* A shared bridge can expose readiness through its view instead. */ }
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | undefined;
    function finish() {
      settled = true;
      resolve();
      try { unsubscribe?.(); } catch { /* The shared bridge owns its listeners. */ }
      unsubscribe = undefined;
    }
    try {
      if (bridge.view() !== "pending") return finish();
      unsubscribe = bridge.subscribe((view) => {
        if (view !== "pending") finish();
      });
      // A shared implementation may settle while subscribe is running.
      if (settled || bridge.view() !== "pending") finish();
    } catch {
      finish();
    }
  });
}
