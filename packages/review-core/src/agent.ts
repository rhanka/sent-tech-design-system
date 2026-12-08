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

import {
  FrameAgent,
  captureReaderToken,
  type AgentDomContext,
} from "./frame-agent.js";

export interface ReviewAgentHandle {
  dispose(): void;
}

/** Stands in for "this realm already runs an agent", across inlined copies. */
const REALM_STARTED = Symbol.for("sentropic.reviewAgent.started");

/**
 * Messages the entry accepted before the deferred init had an agent. They
 * are queued, never acted on early, so no answer can leave before the agent
 * (with its single capture and its listeners) exists; a restoration in that
 * window is superseded by the events that follow it.
 */
function isPendingMessage(
  event: MessageEvent,
  win: Window,
): event is MessageEvent & { data: { kind: string } } {
  if (event.source !== win.parent) return false;
  const data: unknown = event.data;
  if (data === null || typeof data !== "object" || Array.isArray(data)) return false;
  return (data as { kind?: unknown }).kind === "challenge";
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

export function startReviewAgent(
  options: { pickTimeoutMs?: number; docToken?: string | null } = {},
): ReviewAgentHandle {
  const agent = new FrameAgent({
    pickTimeoutMs: options.pickTimeoutMs,
    docToken: options.docToken ?? null,
  });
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

  // A restored document (bfcache included) may have come back under a shell
  // generation that was replaced meanwhile: drop the challenge, announce the
  // restoration unbound, and stay silent for anchored messages until the
  // shell challenges again (DESIGN §4.4.1).
  const onPageShow = (event: PageTransitionEvent): void => {
    if (disposed) return;
    const announcement = agent.handlePageShow(event.persisted);
    if (announcement === null) return;
    win.parent?.postMessage(announcement.message, announcement.targetOrigin);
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
  win.addEventListener("pageshow", onPageShow);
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
    win.removeEventListener("pageshow", onPageShow);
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
// complete. The evaluation-time work below (token capture plus the window
// listeners) happens synchronously, before any frame `load` the shell can
// observe; everything else defers with the start.
if (typeof window !== "undefined" && typeof document !== "undefined") {
  // A second inlined copy in the same realm must not start a second agent.
  // This is a duplicate-evaluation guard, never a security boundary.
  const realm = globalThis as unknown as Record<symbol, unknown>;
  if (realm[REALM_STARTED] !== true) {
    realm[REALM_STARTED] = true;

    // The token is read once, in memory: never re-read, never displayed,
    // never sent anywhere but a challenge-elicited READY.
    const docToken = captureReaderToken(document);
    const win = window;
    let started = false;

    // Messages are accepted from evaluation onward. A CHALLENGE that arrives
    // before the deferred init is queued and answered once the agent exists,
    // so the agent and its listeners never register in partial state; the
    // capture already happened above, whatever the timing.
    const early: MessageEvent[] = [];
    const onMessage = (event: MessageEvent): void => {
      if (started) {
        handle(event);
      } else if (early.length === 0 && isPendingMessage(event, win)) {
        early.push(event);
      }
    };
    const onRestored = (event: PageTransitionEvent): void => {
      if (started) handleRestored(event);
    };
    let listenersDetached = false;
    const detachListeners = (): void => {
      if (listenersDetached) return;
      listenersDetached = true;
      win.removeEventListener("message", onMessage);
      win.removeEventListener("pageshow", onRestored);
    };
    let handle: (event: MessageEvent) => void = () => undefined;
    let handleRestored: (event: PageTransitionEvent) => void = () => undefined;

    win.addEventListener("message", onMessage);
    win.addEventListener("pageshow", onRestored);

    const startOnce = (): void => {
      if (started) return;
      started = true;
      const agent = new FrameAgent({ docToken });
      handle = (event: MessageEvent): void => {
        if (event.source !== win.parent) return;
        const outcome = agent.handleWindowEvent(
          { source: event.source, origin: event.origin, data: event.data, portCount: event.ports.length },
          win.parent,
        );
        if (outcome.outcome === "post-ready") {
          win.parent?.postMessage(outcome.message, outcome.targetOrigin);
        }
      };
      handleRestored = (event: PageTransitionEvent): void => {
        const announcement = agent.handlePageShow(event.persisted);
        if (announcement === null) return;
        win.parent?.postMessage(announcement.message, announcement.targetOrigin);
      };
      // The deferred init owns the DOM from here: one start per realm.
      detachListeners();
      startReviewAgent({ docToken });
      // Answer the earliest queued CHALLENGE, in arrival order.
      for (const event of early) handle(event);
      early.length = 0;
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", startOnce, { once: true });
    } else {
      startOnce();
    }
  }
}
