// Virtual frame source for `CommentLayer` (Pages pinned-comments bridge PR 2).
//
// The shell (Pages) owns the visible iframe, the handshake and the port, but
// the layer needs a narrow, UI-shaped view of the bridge: which watched
// handles are visible, how to arm one capture, and how to reveal a handle.
// This adapter wraps the framework-neutral `ReviewFrameHost` without touching
// the DOM, so `CommentLayer` stays free of inline styles on this path.
//
// CSP note: every value crossing into the layer is a plain number or string
// rendered through SVG geometry attributes (`x`, `y`, `width`, `height`,
// `transform`) or external static classes. No `style` attribute, runtime
// `<style>` tag, or CSSOM mutation is involved on this path.

import {
  admitWatchEntries,
  decodeAnchor,
  ReviewFrameHost,
} from "@sentropic/design-system-review-core";

export interface FrameSourceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FrameSourceVisibility = "visible" | "hidden" | "missing";

export interface FrameSourceGeometry {
  handle: number;
  state: FrameSourceVisibility;
  rect?: FrameSourceRect;
}

export interface FrameSourcePick {
  sectionKey: string;
  rect: FrameSourceRect;
}

export interface FrameSourceWatchEntry {
  handle: number;
  sectionKey: string;
}

export type FrameSourceDropReason =
  | "invalid-anchor"
  | "deferred-anchor"
  | "unattached-edition"
  | "over-budget";

export interface FrameSourceDrop {
  handle: number;
  reason: FrameSourceDropReason;
}

export interface FrameSourceAdmission {
  accepted: FrameSourceWatchEntry[];
  dropped: FrameSourceDrop[];
}

export type FrameSourceGeometryListener = (entries: FrameSourceGeometry[]) => void;

/**
 * UI-shaped view of the review frame bridge. The shell drives the handshake
 * on the exposed `host`; the layer only calls the source methods.
 */
export interface CommentLayerFrameSource {
  /** Bound artifact edition (picks outside it never resolve). */
  readonly release: string;
  /**
   * Replace the watched handle set (block-level element anchors only).
   * Entries the child cannot resolve stay list-only via `dropped`.
   */
  setWatch(entries: FrameSourceWatchEntry[]): FrameSourceAdmission;
  /** Subscribe to geometry snapshots (called immediately, then on change). */
  subscribeGeometry(listener: FrameSourceGeometryListener): () => void;
  /**
   * Arm one capture for `version`. Resolves with the picked block anchor,
   * or `null` when the pick is cancelled, disarmed (Escape/timeout), or the
   * port is not bound. Only one capture runs at a time.
   */
  capture(version: string): Promise<FrameSourcePick | null>;
  /** Disarm the running capture, if any. */
  cancelCapture(): void;
  /** Scroll the watched block into view inside the child frame. */
  reveal(handle: number): void;
  /** Flush a watch queued while the port was not bound yet. */
  flush(): void;
  /** Current host phase (`idle` | `handshake` | `port-open` | `bound` | `closed`). */
  getPhase(): string;
  /** Release timers and listeners (the port itself stays shell-owned). */
  dispose(): void;
}

const MAX_WATCH_CHUNK = 8;
const MAX_ACTIVE_HANDLES = 128;
const FLUSH_POLL_MS = 250;

let pickCounter = 0;

function nextPickId(): string {
  pickCounter += 1;
  return `pick-${Date.now().toString(36)}-${pickCounter.toString(36)}`;
}

function toRect(rect: { x: number; y: number; width: number; height: number }): FrameSourceRect {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

/**
 * Host that also reports a pick ended by the child (Escape or timeout). The
 * core host validates the message and clears its own arm, but has no callback.
 */
class FrameSourceHost extends ReviewFrameHost {
  onDisarmed: ((pickId: string) => void) | null = null;

  override handlePortText(text: unknown, transferredPortCount = 0): void {
    super.handlePortText(text, transferredPortCount);
    if (typeof text !== "string" || this.getPhase() !== "bound") return;
    const message = JSON.parse(text) as { type?: unknown; pickId?: unknown };
    if (message.type === "disarmed" && typeof message.pickId === "string") {
      this.onDisarmed?.(message.pickId);
    }
  }
}

export function createReviewFrameSource(init: {
  targetOrigin: string;
  release: string;
  frameWindow: unknown;
}): { source: CommentLayerFrameSource; host: ReviewFrameHost } {
  let revision = 0;
  let pendingEntries: FrameSourceWatchEntry[] | null = null;
  let disposed = false;
  let flushTimer: ReturnType<typeof setInterval> | undefined;
  let pendingCapture: { pickId: string; resolve: (pick: FrameSourcePick | null) => void } | null =
    null;
  // The child reports only the entries that changed, so the last known entry of
  // every watched handle is kept here.
  let snapshot = new Map<number, FrameSourceGeometry>();
  let watched = new Map<number, string>();
  const listeners = new Set<FrameSourceGeometryListener>();

  const entriesOf = () => [...snapshot.values()].map((entry) => ({ ...entry }));

  const merge = (entries: FrameSourceGeometry[]) => {
    for (const entry of entries) snapshot.set(entry.handle, { ...entry });
    for (const listener of [...listeners]) listener(entriesOf());
  };

  /** Handles are reused across revisions: a position is kept only for the block it was measured on. */
  const rewatch = (entries: FrameSourceWatchEntry[]) => {
    const known = new Map<string, FrameSourceGeometry>();
    for (const [handle, entry] of snapshot) {
      const sectionKey = watched.get(handle);
      if (sectionKey !== undefined) known.set(sectionKey, entry);
    }
    watched = new Map(entries.map((entry) => [entry.handle, entry.sectionKey]));
    snapshot = new Map();
    for (const { handle, sectionKey } of entries) {
      const entry = known.get(sectionKey);
      if (entry !== undefined) snapshot.set(handle, { ...entry, handle });
    }
  };

  const settleCapture = (pick: FrameSourcePick | null, pickId: string) => {
    if (pendingCapture !== null && pendingCapture.pickId === pickId) {
      const { resolve } = pendingCapture;
      pendingCapture = null;
      resolve(pick);
    }
  };

  const host = new FrameSourceHost({
    targetOrigin: init.targetOrigin,
    release: init.release,
    frameWindow: init.frameWindow,
    onGeometry: (message) => {
      merge(
        message.entries.map((entry) => ({
          handle: entry.handle,
          state: entry.state,
          rect: entry.rect ? toRect(entry.rect) : undefined,
        })),
      );
    },
    onPick: (message) => {
      const payload = decodeAnchor(message.sectionKey);
      if (payload === null || payload.t !== "element") {
        settleCapture(null, message.pickId);
        return;
      }
      settleCapture({ sectionKey: message.sectionKey, rect: toRect(message.rect) }, message.pickId);
    },
    onClose: () => {
      if (pendingCapture !== null) {
        const { resolve } = pendingCapture;
        pendingCapture = null;
        resolve(null);
      }
      pendingEntries = null;
      stopFlushTimer();
    },
  });
  host.onDisarmed = (pickId) => settleCapture(null, pickId);

  function stopFlushTimer() {
    if (flushTimer !== undefined) {
      clearInterval(flushTimer);
      flushTimer = undefined;
    }
  }

  function ensureFlushTimer() {
    if (flushTimer !== undefined || disposed) return;
    flushTimer = setInterval(() => {
      if (disposed || pendingEntries === null) {
        stopFlushTimer();
        return;
      }
      source.flush();
    }, FLUSH_POLL_MS);
  }

  const sendEntries = (entries: FrameSourceWatchEntry[]): boolean => {
    let ok = true;
    for (let part = 0; part * MAX_WATCH_CHUNK < entries.length; part++) {
      const chunk = entries.slice(part * MAX_WATCH_CHUNK, (part + 1) * MAX_WATCH_CHUNK);
      const result = host.sendWatch({
        revision,
        part,
        final: (part + 1) * MAX_WATCH_CHUNK >= entries.length,
        entries: chunk,
      });
      if (!result.ok) {
        ok = false;
        break;
      }
    }
    return ok;
  };

  const source: CommentLayerFrameSource = {
    release: init.release,

    setWatch(entries) {
      const admission = admitWatchEntries(entries, init.release);
      const accepted = admission.accepted.slice(0, MAX_ACTIVE_HANDLES);
      const dropped: FrameSourceDrop[] = [
        ...admission.dropped,
        ...admission.accepted
          .slice(MAX_ACTIVE_HANDLES)
          .map((entry) => ({ handle: entry.handle, reason: "over-budget" as const })),
      ];
      revision += 1;
      rewatch(accepted);
      if (!sendEntries(accepted)) {
        pendingEntries = accepted;
        ensureFlushTimer();
      } else {
        pendingEntries = null;
      }
      return { accepted, dropped };
    },

    subscribeGeometry(listener) {
      listeners.add(listener);
      listener(entriesOf());
      return () => {
        listeners.delete(listener);
      };
    },

    capture(version) {
      if (disposed || host.getPhase() !== "bound") return Promise.resolve(null);
      if (pendingCapture !== null) return Promise.resolve(null);
      const pickId = nextPickId();
      const armed = host.arm(pickId, version);
      if (!armed.ok) return Promise.resolve(null);
      return new Promise<FrameSourcePick | null>((resolve) => {
        pendingCapture = { pickId, resolve };
      });
    },

    cancelCapture() {
      if (pendingCapture !== null) {
        const { pickId, resolve } = pendingCapture;
        pendingCapture = null;
        host.cancel(pickId);
        resolve(null);
      }
    },

    reveal(handle) {
      host.reveal(handle);
    },

    flush() {
      if (disposed || pendingEntries === null) return;
      if (host.getPhase() !== "bound") {
        ensureFlushTimer();
        return;
      }
      if (sendEntries(pendingEntries)) {
        pendingEntries = null;
        stopFlushTimer();
      } else if (host.getPhase() === "closed") {
        pendingEntries = null;
        stopFlushTimer();
      } else {
        ensureFlushTimer();
      }
    },

    getPhase() {
      return host.getPhase();
    },

    dispose() {
      disposed = true;
      stopFlushTimer();
      listeners.clear();
      if (pendingCapture !== null) {
        const { resolve } = pendingCapture;
        pendingCapture = null;
        resolve(null);
      }
      pendingEntries = null;
    },
  };

  return { source, host };
}
