// Browser agent controller for the review frame bridge (block-level only).
//
// Runs inside the served dossier copy. It measures and picks anchors for the
// parent shell; it never sees comment bodies, tickets or thread state. The
// parent origin and bound release arrive through the handshake, never through
// inline configuration (the child CSP forbids inline config).
//
// No DOM or port access happens at import or construction: the embedder
// (agent.ts entry) passes the parent window, the transferred port and a DOM
// context on each call, so this module stays import-safe in SSR and unit
// tests.

import { decodeAnchor, encodeAnchor } from "./anchor-codec.js";
import {
  FRAME_PROTOCOL,
  GEOMETRY_MESSAGES_PER_SECOND,
  GEOMETRY_MESSAGE_BURST,
  MAX_ACTIVE_WATCH_HANDLES,
  MAX_GEOMETRY_ENTRIES_PER_MESSAGE,
  MAX_WATCH_ENTRIES_PER_MESSAGE,
  createTokenBucket,
  type GeometryEntry,
  type GeometryMessage,
  type TokenBucket,
  type ViewportRect,
} from "./frame-protocol.js";
import {
  captureBlockAnchor,
  measureBlockRect,
  resolveBlockTarget,
} from "./frame-resolver.js";
import {
  isHttpsOrigin,
  isValidHandle,
  isValidNonce,
  isValidPickId,
  isValidVersion,
  parseBoundedPortMessage,
  validateParentPortMessage,
  validateWindowMessage,
} from "./frame-validators.js";

export type FrameAgentPhase = "idle" | "ready" | "bound" | "disposed";

export interface AgentWindowEvent {
  readonly source: unknown;
  readonly origin: string;
  readonly data: unknown;
  readonly portCount: number;
}

export type AgentWindowOutcome =
  | { readonly outcome: "ignored"; readonly reason: string }
  | { readonly outcome: "post-ready"; readonly targetOrigin: string; readonly message: object }
  | { readonly outcome: "accept-bind" };

export interface AgentDomContext {
  root: Element | null;
  viewportWidth: number;
  viewportHeight: number;
}

/** Minimal port surface the agent drives; the entry adapts a `MessagePort`. */
export interface AgentPort {
  postMessage(data: string): void;
  close(): void;
}

export interface FrameAgentStats {
  received: number;
  discarded: number;
  geometrySent: number;
  picksSent: number;
}

const PICK_TIMEOUT_MS = 120_000;

export interface FrameAgentOptions {
  now?: (() => number) | undefined;
  pickTimeoutMs?: number | undefined;
}

export class FrameAgent {
  private readonly now: () => number;
  private readonly pickTimeoutMs: number;
  private readonly outboundBucket: TokenBucket;

  private phase: FrameAgentPhase = "idle";
  private parentOrigin: string | null = null;
  private nonce: string | null = null;
  private release: string | null = null;
  private port: AgentPort | null = null;
  private revision = -1;
  private committedRevision = -1;
  private pendingParts = new Map<number, { entries: { handle: number; sectionKey: string }[] }>();
  private committed = new Map<number, string>();
  private resolvedCache = new Map<number, Element>();
  private lastReported = new Map<number, string>();
  private seq = 0;
  private armed: { pickId: string; version: string; armedAt: number } | null = null;
  private usedPickIds = new Set<string>();
  private geometryPending = false;
  private readonly stats: FrameAgentStats = { received: 0, discarded: 0, geometrySent: 0, picksSent: 0 };

  constructor(options: FrameAgentOptions = {}) {
    this.now = options.now ?? Date.now;
    this.pickTimeoutMs = options.pickTimeoutMs ?? PICK_TIMEOUT_MS;
    this.outboundBucket = createTokenBucket({
      perSecond: GEOMETRY_MESSAGES_PER_SECOND,
      burst: GEOMETRY_MESSAGE_BURST,
      now: this.now,
    });
  }

  getPhase(): FrameAgentPhase {
    return this.phase;
  }

  getStats(): FrameAgentStats {
    return { ...this.stats };
  }

  /**
   * Handles one window bootstrap message. The parent origin and bound
   * release are learned from the first valid `hello` whose source is the
   * parent window on an HTTPS origin (trust-on-first-use, mandated by the
   * no-inline-config brief); nothing is configured inline. Pages must treat
   * sole control of the frame as the pin for this trust.
   */
  handleWindowEvent(event: AgentWindowEvent, parentWindow: unknown): AgentWindowOutcome {
    if (this.phase === "disposed") return { outcome: "ignored", reason: "disposed" };
    if (this.phase === "bound") return { outcome: "ignored", reason: "already-bound" };
    if (event.source !== parentWindow) return { outcome: "ignored", reason: "unexpected-source" };
    if (!isHttpsOrigin(event.origin)) return { outcome: "ignored", reason: "unexpected-origin" };
    const parsed = validateWindowMessage(event.data);
    if (!parsed.ok) return { outcome: "ignored", reason: parsed.reason };
    const message = parsed.value;

    if (message.kind === "hello") {
      // Window bootstrap messages carry no transferred port (DESIGN §31).
      if (event.portCount !== 0) return { outcome: "ignored", reason: "unexpected-port" };
      if (!isValidNonce(message.nonce) || !isValidVersion(message.release)) {
        return { outcome: "ignored", reason: "hello-shape" };
      }
      this.parentOrigin = event.origin;
      this.nonce = message.nonce;
      this.release = message.release;
      this.phase = "ready";
      return {
        outcome: "post-ready",
        targetOrigin: event.origin,
        message: { protocol: FRAME_PROTOCOL, kind: "ready", nonce: message.nonce },
      };
    }

    if (message.kind === "bind") {
      if (this.phase !== "ready" || this.nonce === null) {
        return { outcome: "ignored", reason: "unexpected-bind" };
      }
      if (event.origin !== this.parentOrigin || message.nonce !== this.nonce) {
        return { outcome: "ignored", reason: "stale-bind" };
      }
      // The transferred port arrives on the `bind` window message itself.
      if (event.portCount !== 1) return { outcome: "ignored", reason: "port-count" };
      return { outcome: "accept-bind" };
    }

    return { outcome: "ignored", reason: "unexpected-kind" };
  }

  /** Binds the single transferred port; echoes `ack` on it. */
  bindPort(port: AgentPort, transferredCount: number): { ok: true } | { ok: false; reason: string } {
    if (this.phase !== "ready" || this.nonce === null) return { ok: false, reason: "not-ready" };
    if (transferredCount !== 1) return { ok: false, reason: "port-count" };
    this.port = port;
    this.phase = "bound";
    port.postMessage(JSON.stringify({ type: "ack", nonce: this.nonce }));
    return { ok: true };
  }

  /** Handles one inbound port payload; `ctx` supplies DOM for resolution. */
  handlePortText(text: unknown, ctx: AgentDomContext, transferredPortCount = 0): void {
    if (this.phase !== "bound" || this.port === null) return;
    this.stats.received += 1;
    // DESIGN §49: the bound port never carries transferred ports — an
    // unexpected transfer closes the session, like the parent.
    if (transferredPortCount !== 0) {
      this.discard();
      this.dispose();
      return;
    }
    const parsed = parseBoundedPortMessage(text);
    if (!parsed.ok) {
      this.discard();
      return;
    }
    const validated = validateParentPortMessage(parsed.value);
    if (!validated.ok) {
      this.discard();
      return;
    }
    const message = validated.value;
    switch (message.type) {
      case "watch":
        this.acceptWatch(message.revision, message.part, message.final, message.entries, ctx);
        break;
      case "arm":
        this.acceptArm(message.pickId, message.version);
        break;
      case "cancel":
        if (this.armed !== null && this.armed.pickId === message.pickId) this.armed = null;
        break;
      case "reveal":
        this.acceptReveal(message.handle, ctx);
        break;
    }
  }

  private acceptWatch(
    revision: number,
    part: number,
    final: boolean,
    entries: { handle: number; sectionKey: string }[],
    ctx: AgentDomContext,
  ): void {
    if (revision < this.revision) {
      this.discard();
      return;
    }
    if (revision === this.revision && this.committedRevision === revision) {
      // Replay of an already committed revision: never re-apply it.
      this.discard();
      return;
    }
    if (entries.length > MAX_WATCH_ENTRIES_PER_MESSAGE) {
      this.discard();
      return;
    }
    if (revision > this.revision) {
      this.pendingParts.clear();
      this.revision = revision;
      this.seq = 0;
    }
    if (part !== this.pendingParts.size) {
      this.pendingParts.clear();
      this.pendingParts.set(0, { entries: [] });
      this.discard();
      return;
    }
    this.pendingParts.set(part, { entries });
    if (!final) return;

    const ordered: { handle: number; sectionKey: string }[] = [];
    for (let i = 0; i < this.pendingParts.size; i++) {
      const chunk = this.pendingParts.get(i);
      if (chunk === undefined) {
        this.pendingParts.clear();
        this.discard();
        return;
      }
      ordered.push(...chunk.entries);
    }
    this.pendingParts.clear();

    const seen = new Set<number>();
    for (const entry of ordered) {
      if (!isValidHandle(entry.handle) || seen.has(entry.handle)) {
        this.discard();
        return;
      }
      seen.add(entry.handle);
    }
    if (ordered.length > MAX_ACTIVE_WATCH_HANDLES) {
      this.discard();
      return;
    }
    // Atomic commit: the whole revision replaces the previous watch.
    // Mandatory edition re-check (DESIGN §45): same-edition block anchors
    // commit, and a cross-edition anchor carrying a stable `aid` commits too
    // (exact `aid` only, to block level — the resolver is `aid`-first, never
    // positional). A cross-edition `sel`-only key never commits; the rest of
    // the revision still commits, so one stale entry never fails the chunk.
    this.committedRevision = revision;
    this.committed.clear();
    this.resolvedCache.clear();
    this.lastReported.clear();
    for (const entry of ordered) {
      const decoded = decodeAnchor(entry.sectionKey);
      if (
        decoded !== null &&
        decoded.t === "element" &&
        (decoded.v === this.release || decoded.aid !== undefined)
      ) {
        this.committed.set(entry.handle, entry.sectionKey);
      }
    }
    this.geometryPending = true;
    this.flushGeometry(ctx);
  }

  private acceptArm(pickId: string, version: string): void {
    if (!isValidPickId(pickId) || !isValidVersion(version)) {
      this.discard();
      return;
    }
    if (this.usedPickIds.has(pickId) || this.armed !== null) {
      this.discard();
      return;
    }
    this.armed = { pickId, version, armedAt: this.now() };
  }

  private acceptReveal(handle: number, ctx: AgentDomContext): void {
    if (!isValidHandle(handle)) {
      this.discard();
      return;
    }
    const sectionKey = this.committed.get(handle);
    if (sectionKey === undefined || ctx.root === null) {
      this.discard();
      return;
    }
    const target = this.resolveHandle(handle, ctx);
    if (target === null) {
      this.discard();
      return;
    }
    try {
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {
      /* scrolling is best-effort; measurement still follows */
    }
    this.geometryPending = true;
    this.flushGeometry(ctx);
  }

  private resolveHandle(handle: number, ctx: AgentDomContext): Element | null {
    const cached = this.resolvedCache.get(handle);
    if (cached !== undefined && ctx.root !== null && ctx.root.contains(cached)) return cached;
    const sectionKey = this.committed.get(handle);
    if (sectionKey === undefined || ctx.root === null) return null;
    const result = resolveBlockTarget(ctx.root, sectionKey);
    if (result.status !== "resolved") return null;
    this.resolvedCache.set(handle, result.element);
    return result.element;
  }

  /**
   * Captures one click pick while armed. Non-commentable targets and picks
   * without a bounded block anchor leave the capture armed; a successful
   * capture consumes it.
   */
  captureClick(target: Element, ctx: AgentDomContext): boolean {
    if (this.phase !== "bound" || this.port === null || this.armed === null) return false;
    if (this.pollPickTimeout()) return false;
    if (ctx.root === null) return false;
    const captured = captureBlockAnchor(ctx.root, target);
    if (captured === null) return false;
    let sectionKey: string;
    try {
      sectionKey = encodeAnchor({ t: "element", sel: captured.sel, ...(captured.aid !== undefined ? { aid: captured.aid } : {}), v: this.armed.version });
    } catch {
      return false;
    }
    const rect = measureBlockRect(target, {
      width: ctx.viewportWidth,
      height: ctx.viewportHeight,
    });
    if (rect === null) return false;
    const pickId = this.armed.pickId;
    this.usedPickIds.add(pickId);
    this.armed = null;
    this.port.postMessage(JSON.stringify({ type: "picked", pickId, sectionKey, rect }));
    this.stats.picksSent += 1;
    return true;
  }

  /** True when the armed pick expired; the entry also polls this on a timer. */
  pollPickTimeout(): boolean {
    if (this.armed === null) return false;
    if (this.now() - this.armed.armedAt < this.pickTimeoutMs) return false;
    const pickId = this.armed.pickId;
    this.armed = null;
    // Child-side disarm: tell the parent the pick ended so it can re-arm.
    if (this.phase === "bound" && this.port !== null) {
      this.port.postMessage(JSON.stringify({ type: "disarmed", pickId, reason: "timeout" }));
    }
    return true;
  }

  cancelPick(): void {
    if (this.armed === null) return;
    const pickId = this.armed.pickId;
    this.armed = null;
    // Child-side disarm (Escape): tell the parent the pick ended.
    if (this.phase === "bound" && this.port !== null) {
      this.port.postMessage(JSON.stringify({ type: "disarmed", pickId, reason: "escape" }));
    }
  }

  isArmed(): boolean {
    return this.armed !== null;
  }

  /**
   * Measures committed handles and posts changed `geometry` within the
   * outbound 30/s budget. Returns `true` when fresh results were posted.
   */
  flushGeometry(ctx: AgentDomContext): boolean {
    if (this.phase !== "bound" || this.port === null) return false;
    if (!this.geometryPending && this.lastReported.size === this.committed.size) {
      // Still need initial results for unreported entries.
      let pending = false;
      for (const handle of this.committed.keys()) {
        if (!this.lastReported.has(handle)) {
          pending = true;
          break;
        }
      }
      if (!pending) return false;
    }
    const viewport = { width: ctx.viewportWidth, height: ctx.viewportHeight };
    const entries: GeometryEntry[] = [];
    for (const [handle] of this.committed) {
      const element = ctx.root === null ? null : this.resolveHandle(handle, ctx);
      let entry: GeometryEntry;
      if (element === null) {
        entry = { handle, state: "missing" };
      } else {
        const rect = measureBlockRect(element, viewport);
        entry = rect === null ? { handle, state: "hidden" } : { handle, state: "visible", rect };
      }
      const serial = JSON.stringify(entry);
      if (this.lastReported.get(handle) !== serial) {
        entries.push(entry);
      }
    }
    this.geometryPending = false;
    if (entries.length === 0) return false;
    // The token bucket admits the send first: dropped updates keep their old
    // `lastReported` serial, so the next frame retries them.
    if (!this.outboundBucket.tryConsume(1)) {
      this.geometryPending = true;
      return false;
    }
    for (const entry of entries) {
      this.lastReported.set(entry.handle, JSON.stringify(entry));
    }
    for (let i = 0; i < entries.length; i += MAX_GEOMETRY_ENTRIES_PER_MESSAGE) {
      const chunk = entries.slice(i, i + MAX_GEOMETRY_ENTRIES_PER_MESSAGE);
      const message: GeometryMessage = { type: "geometry", revision: this.revision, seq: this.seq, entries: chunk };
      this.seq += 1;
      this.port.postMessage(JSON.stringify(message));
      this.stats.geometrySent += 1;
    }
    return true;
  }

  markGeometryDirty(): void {
    this.geometryPending = true;
  }

  hasCommittedHandles(): boolean {
    return this.committed.size > 0;
  }

  private discard(): void {
    this.stats.discarded += 1;
  }

  dispose(): void {
    this.phase = "disposed";
    this.revision = -1;
    this.committedRevision = -1;
    this.committed.clear();
    this.resolvedCache.clear();
    this.lastReported.clear();
    this.pendingParts.clear();
    this.armed = null;
    try {
      this.port?.close();
    } catch {
      /* already gone */
    }
    this.port = null;
  }
}

/** Viewport helper for entries that only know `window.innerWidth/Height`. */
export function viewportOf(width: number, height: number): { width: number; height: number } {
  return { width, height };
}

export type { ViewportRect };
