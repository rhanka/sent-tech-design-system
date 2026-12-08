// Separately loadable browser agent for the review frame bridge.
//
// Pages inlines the built bundle (`dist/agent.js`) in <head> (or injects it
// as a deferred external script with a response CSP nonce). The bundle is
// self-contained, makes no network requests of its own, and takes no
// inline configuration: the expected parent origin and bound release arrive
// through the handshake. Inlined into <head>, the agent starts once on
// DOMContentLoaded, while the document is still loading.
//
// This module has no side effects on import, so the library entry stays
// SSR-safe. In a real window the agent self-starts on load, because an
// inline starter script would violate the child CSP.

import { FrameAgent, type AgentDomContext } from "./frame-agent.js";

export interface ReviewAgentHandle {
  dispose(): void;
}

/** Review root precedence: DS article, Focus article/portable root, body. */
export function findReviewRoot(doc: Document): Element | null {
  const ds = doc.querySelector("[data-st-dossier]");
  if (ds !== null) return ds;
  const focusDocument = doc.querySelector("article.focus-document[data-ref]");
  if (focusDocument !== null) return focusDocument;
  const portable = doc.querySelector("[data-focus-document]");
  if (portable !== null) return portable;
  const article = doc.querySelector("article[data-ref]");
  if (article !== null) return article;
  return doc.body;
}

function domContext(doc: Document, win: Window): AgentDomContext {
  return {
    root: findReviewRoot(doc),
    viewportWidth: win.innerWidth,
    viewportHeight: win.innerHeight,
  };
}

export function startReviewAgent(options: { pickTimeoutMs?: number } = {}): ReviewAgentHandle {
  const agent = new FrameAgent({ pickTimeoutMs: options.pickTimeoutMs });
  const win = window;
  const doc = win.document;
  let disposed = false;
  let rafId = 0;
  let downX = 0;
  let downY = 0;

  const ctx = (): AgentDomContext => domContext(doc, win);

  const scheduleFlush = (): void => {
    if (disposed || rafId !== 0) return;
    rafId = win.requestAnimationFrame(() => {
      rafId = 0;
      if (disposed) return;
      if (agent.pollPickTimeout()) return;
      agent.flushGeometry(ctx());
    });
  };

  const markDirty = (): void => {
    agent.markGeometryDirty();
    scheduleFlush();
  };

  const onWindowMessage = (event: MessageEvent): void => {
    if (disposed || event.source !== win.parent) return;
    const outcome = agent.handleWindowEvent(
      { source: event.source, origin: event.origin, data: event.data, portCount: event.ports.length },
      win.parent,
    );
    if (outcome.outcome === "post-ready") {
      win.parent?.postMessage(outcome.message, outcome.targetOrigin);
    } else if (outcome.outcome === "accept-bind") {
      const port = event.ports[0];
      if (port === undefined) return;
      const bound = agent.bindPort(
        {
          postMessage: (data: string) => port.postMessage(data),
          close: () => port.close(),
        },
        event.ports.length,
      );
      if (bound.ok) {
        port.onmessage = (portEvent: MessageEvent) => {
          if (disposed) return;
          agent.handlePortText(portEvent.data, ctx(), portEvent.ports?.length ?? 0);
        };
        markDirty();
      }
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    downX = event.clientX;
    downY = event.clientY;
  };

  const onClick = (event: MouseEvent): void => {
    if (!agent.isArmed()) return;
    const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
    // A drag takes precedence over the trailing click (DESIGN §39).
    if (moved > 5) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    // A consumed capture owns the click (links and options included), so the
    // document keeps its ordinary behavior on every unarmed click.
    if (agent.captureClick(target, ctx())) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && agent.isArmed()) {
      agent.cancelPick();
    }
  };

  const observer = new MutationObserver(() => markDirty());
  observer.observe(doc, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["data-anchor-id", "id", "class", "style", "hidden", "open"],
  });

  const onScroll = (): void => markDirty();
  const onResize = (): void => markDirty();

  win.addEventListener("message", onWindowMessage);
  doc.addEventListener("pointerdown", onPointerDown, true);
  doc.addEventListener("click", onClick, true);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("scroll", onScroll, true);
  win.addEventListener("resize", onResize);
  win.visualViewport?.addEventListener("resize", onResize);
  if (typeof doc.fonts?.ready?.then === "function") {
    void doc.fonts.ready.then(() => markDirty());
  }

  const pickTimer = win.setInterval(() => {
    if (!disposed && agent.pollPickTimeout()) scheduleFlush();
  }, 1000);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    win.removeEventListener("message", onWindowMessage);
    doc.removeEventListener("pointerdown", onPointerDown, true);
    doc.removeEventListener("click", onClick, true);
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("scroll", onScroll, true);
    win.removeEventListener("resize", onResize);
    win.visualViewport?.removeEventListener("resize", onResize);
    win.clearInterval(pickTimer);
    if (rafId !== 0) win.cancelAnimationFrame(rafId);
    observer.disconnect();
    agent.dispose();
  };

  win.addEventListener("pagehide", dispose, { once: true });
  return { dispose };
}

// Self-start only as a real browser script (never under SSR or unit tests:
// the child CSP forbids an inline starter, so loading IS the start signal).
// Pages inline the bundle in <head>, where the review root does not exist
// yet and readyState is "loading": defer the single start to DOMContentLoaded
// in that case, and start immediately once the document is interactive or
// complete. The flag keeps a duplicate event from starting twice.
if (typeof window !== "undefined" && typeof document !== "undefined") {
  let started = false;
  const startOnce = (): void => {
    if (started) return;
    started = true;
    startReviewAgent();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startOnce, { once: true });
  } else {
    startOnce();
  }
}
