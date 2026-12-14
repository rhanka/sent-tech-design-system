// Typed parent port controller for the review frame bridge.
//
// The parent (shell) owns pins, threads and the port-to-session binding.
// Port messages carry no browser-authenticated origin, so every inbound byte
// is validated against the bound session: exact fields, known verbs,
// increasing sequence numbers, the active revision, requested handles and a
// live pick id. Geometry is treated as a suggestion from the document: it
// only places pins, never content.
//
// No DOM or port setup happens at import; the embedder (Pages) performs the
// actual `postMessage` calls and adapts its `MessagePort`.

import { decodeAnchor, tryEncodeAnchor } from "./anchor-codec.js";
import {
  FRAME_PROTOCOL,
  GEOMETRY_MESSAGES_PER_SECOND,
  GEOMETRY_MESSAGE_BURST,
  HANDSHAKE_MAX_ATTEMPTS,
  HANDSHAKE_TIMEOUT_MS,
  MAX_ACTIVE_WATCH_HANDLES,
  MAX_GEOMETRY_ENTRIES_PER_MESSAGE,
  MAX_WATCH_ENTRIES_PER_MESSAGE,
  createTokenBucket,
  type AckMessage,
  type DisarmedMessage,
  type GeometryMessage,
  type PickedMessage,
  type WatchEntry,
  type WindowBindMessage,
  type WindowHelloMessage,
} from "./frame-protocol.js";
import type { TokenBucket } from "./frame-protocol.js";
import {
  intersectRectWithViewport,
  isFiniteRectNumbers,
  isHttpsOrigin,
  isSafeSelector,
  isValidCounter,
  isValidHandle,
  isValidNonce,
  isValidPickId,
  isValidStableId,
  isValidVersion,
  parseBoundedPortMessage,
  validateChildPortMessage,
  validateWindowEnvelope,
} from "./frame-validators.js";

export type FrameHostPhase = "idle" | "handshake" | "port-open" | "bound" | "closed";

export type FrameHostCloseReason =
  | "message-error"
  | "flood"
  | "handshake-timeout"
  | "session-ended"
  | "protocol-violation";

export interface FrameHostStats {
  received: number;
  discarded: number;
  geometryAccepted: number;
  picksAccepted: number;
  picksRejected: number;
}

export interface HostWindowEvent {
  readonly source: unknown;
  readonly origin: string;
  readonly data: unknown;
  readonly portCount: number;
}

export type HostWindowOutcome =
  | { readonly outcome: "ignored"; readonly reason: string }
  | { readonly outcome: "send-bind"; readonly message: WindowBindMessage };

/** Minimal port surface the host drives; adapt a real `MessagePort` to it. */
export interface HostPort {
  postMessage(data: string): void;
  close(): void;
}

export interface InboundHostPort extends HostPort {
  onmessage: ((event: { data: unknown; ports?: readonly unknown[] }) => void) | null;
}

export interface WatchAdmissionDrop {
  handle: number;
  reason: "invalid-anchor" | "deferred-anchor" | "unattached-edition";
}

export interface WatchAdmission {
  accepted: WatchEntry[];
  dropped: WatchAdmissionDrop[];
}

export interface ReviewFrameHostOptions {
  /** Exact expected child origin (https), read from server configuration. */
  targetOrigin: string;
  /** Bound artifact edition; anchors from other editions are guarded. */
  release: string;
  /** Visible frame identity (`contentWindow`) captured before navigation. */
  frameWindow: unknown;
  now?: () => number;
  onGeometry?: (message: GeometryMessage) => void;
  onPick?: (message: PickedMessage) => void;
  onClose?: (reason: FrameHostCloseReason, detail: string) => void;
}

function base64UrlEncode(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const at = (index: number): string => alphabet.charAt(index & 63);
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number);
    out += at(n >>> 18) + at(n >>> 12) + at(n >>> 6) + at(n);
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] as number;
    out += at(n >>> 2) + at(n << 4);
  } else if (rem === 2) {
    const n = ((bytes[i] as number) << 8) | (bytes[i + 1] as number);
    out += at(n >>> 10) + at(n >>> 4) + at(n << 2);
  }
  return out;
}

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  const cryptoRef = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => void } }).crypto;
  if (cryptoRef?.getRandomValues === undefined) {
    throw new Error("ReviewFrameHost needs globalThis.crypto.getRandomValues for the handshake nonce.");
  }
  cryptoRef.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Parent-side edition guard (DESIGN §45).
 *
 * The fast path carries block anchors only. An anchor from another edition
 * that carries a stable `aid` resolves by exact `aid` only, to block level
 * (any finer position is dropped, never resolved positionally). An anchor
 * from another edition without `aid` (`sel`-only) is never resolved
 * positionally: it is dropped here as `unattached-edition` and its thread
 * stays listed in the shell. Legacy text and region anchors stay list-only
 * in the shell and never reach the port (`deferred-anchor`). Same-edition
 * anchors behave as before.
 */
export function admitWatchEntries(
  entries: readonly WatchEntry[],
  release: string,
): WatchAdmission {
  const accepted: WatchEntry[] = [];
  const dropped: WatchAdmissionDrop[] = [];
  for (const entry of entries) {
    const payload = decodeAnchor(entry.sectionKey);
    if (payload === null) {
      dropped.push({ handle: entry.handle, reason: "invalid-anchor" });
      continue;
    }
    if (payload.t !== "element") {
      dropped.push({ handle: entry.handle, reason: "deferred-anchor" });
      continue;
    }
    if (payload.v !== release) {
      if (payload.aid === undefined) {
        dropped.push({ handle: entry.handle, reason: "unattached-edition" });
        continue;
      }
    }
    accepted.push(entry);
  }
  return { accepted, dropped };
}

export class ReviewFrameHost {
  private readonly targetOrigin: string;
  private readonly release: string;
  private readonly frameWindow: unknown;
  private readonly now: () => number;
  private readonly onGeometry?: ((message: GeometryMessage) => void) | undefined;
  private readonly onPick?: ((message: PickedMessage) => void) | undefined;
  private readonly onClose?: ((reason: FrameHostCloseReason, detail: string) => void) | undefined;
  private readonly inboundBucket: TokenBucket;

  private phase: FrameHostPhase = "idle";
  private pendingNonce: string | null = null;
  private handshakeAttempts = 0;
  private handshakeDeadline = 0;
  private port: InboundHostPort | null = null;
  private acked = false;
  private activeRevision = -1;
  private lastSeqByRevision = new Map<number, number>();
  private activeHandles = new Set<number>();
  private pendingRevision = -1;
  private pendingParts = new Map<number, WatchEntry[]>();
  private armed: { pickId: string; version: string; used: boolean } | null = null;
  private viewport = { width: 0, height: 0 };
  private readonly stats: FrameHostStats = {
    received: 0,
    discarded: 0,
    geometryAccepted: 0,
    picksAccepted: 0,
    picksRejected: 0,
  };

  constructor(options: ReviewFrameHostOptions) {
    if (!isHttpsOrigin(options.targetOrigin)) {
      throw new Error("ReviewFrameHost requires an exact HTTPS targetOrigin.");
    }
    if (!isValidVersion(options.release)) {
      throw new Error("ReviewFrameHost requires a non-empty release (max 128 chars).");
    }
    if (options.frameWindow === null || options.frameWindow === undefined) {
      throw new Error("ReviewFrameHost requires the visible frame window identity.");
    }
    this.targetOrigin = options.targetOrigin;
    this.release = options.release;
    this.frameWindow = options.frameWindow;
    this.now = options.now ?? Date.now;
    this.onGeometry = options.onGeometry;
    this.onPick = options.onPick;
    this.onClose = options.onClose;
    this.inboundBucket = createTokenBucket({
      perSecond: GEOMETRY_MESSAGES_PER_SECOND,
      burst: GEOMETRY_MESSAGE_BURST,
      now: this.now,
    });
  }

  getPhase(): FrameHostPhase {
    return this.phase;
  }

  getRelease(): string {
    return this.release;
  }

  getStats(): FrameHostStats {
    return { ...this.stats };
  }

  /** Embedder posts the returned message to the frame with no transfer. */
  beginHandshake(): WindowHelloMessage {
    if (this.phase === "closed") throw new Error("ReviewFrameHost is closed.");
    const nonce = randomNonce();
    this.pendingNonce = nonce;
    this.handshakeAttempts = 1;
    this.handshakeDeadline = this.now() + HANDSHAKE_TIMEOUT_MS;
    this.phase = "handshake";
    return { protocol: FRAME_PROTOCOL, kind: "hello", nonce, release: this.release };
  }

  /** Embedder timer hook: `"retry"` needs a fresh `retryHandshake()` post. */
  handshakeDue(): "wait" | "retry" | "failed" {
    if (this.phase !== "handshake" || this.pendingNonce === null) return "wait";
    if (this.now() < this.handshakeDeadline) return "wait";
    if (this.handshakeAttempts < HANDSHAKE_MAX_ATTEMPTS) return "retry";
    return "failed";
  }

  retryHandshake(): WindowHelloMessage | null {
    if (this.handshakeDue() !== "retry") return null;
    const nonce = randomNonce();
    this.pendingNonce = nonce;
    this.handshakeAttempts += 1;
    this.handshakeDeadline = this.now() + HANDSHAKE_TIMEOUT_MS;
    return { protocol: FRAME_PROTOCOL, kind: "hello", nonce, release: this.release };
  }

  noteHandshakeFailed(): void {
    this.close("handshake-timeout", "handshake attempts exhausted");
  }

  handleWindowEvent(event: HostWindowEvent): HostWindowOutcome {
    if (this.phase !== "handshake") return { outcome: "ignored", reason: "unexpected-phase" };
    if (event.source !== this.frameWindow) return { outcome: "ignored", reason: "unexpected-source" };
    if (event.origin !== this.targetOrigin) return { outcome: "ignored", reason: "unexpected-origin" };
    if (event.portCount !== 0) return { outcome: "ignored", reason: "unexpected-port" };
    const parsed = validateWindowEnvelope(event.data);
    // Internal boundary: the CHALLENGE rides `type`, never `kind`, so the
    // handshake narrowing is `"kind" in value` first — a CHALLENGE (or any
    // non-READY envelope) reaching the parent is ignored, exactly as a
    // non-READY kind was in 0.2.2 (P2-5).
    if (!parsed.ok || !("kind" in parsed.value) || parsed.value.kind !== "ready") {
      return { outcome: "ignored", reason: !parsed.ok ? parsed.reason : "unexpected-kind" };
    }
    if (parsed.value.nonce !== this.pendingNonce) {
      return { outcome: "ignored", reason: "stale-nonce" };
    }
    const message: WindowBindMessage = {
      protocol: FRAME_PROTOCOL,
      kind: "bind",
      nonce: parsed.value.nonce,
    };
    this.phase = "port-open";
    return { outcome: "send-bind", message };
  }

  /**
   * Attach the transferred port after the embedder posts `bind` with exactly
   * one port. Wires `onmessage`; the session becomes `bound` on valid `ack`.
   */
  attachPort(port: InboundHostPort, transferredCount: number): void {
    if (this.phase !== "port-open") throw new Error("ReviewFrameHost has no open port request.");
    if (transferredCount !== 1) throw new Error("ReviewFrameHost requires exactly one transferred port.");
    this.port = port;
    port.onmessage = (event) => {
      this.handlePortText(event.data, event.ports?.length ?? 0);
    };
  }

  setViewport(viewport: { width: number; height: number }): void {
    this.viewport = { width: viewport.width, height: viewport.height };
  }

  /**
   * Sends one `watch` chunk. Every key is decoded here under DESIGN §45: a
   * block anchor is refused unless its edition matches the bound session
   * release or it carries a stable `aid` (cross-edition `aid` resolves by
   * exact `aid` only, to block level); a cross-edition `sel`-only key is
   * refused as `bad-edition` — callers list it as UNATTACHED via
   * `admitWatchEntries` instead of sending it, so one stale entry never
   * fails the chunk. The guard is mandatory, not opt-in. Each committed
   * revision REPLACES the active handle set — handles absent from the new
   * revision retire (stale handles are no longer revealable) and a new
   * revision may reuse handles.
   */
  sendWatch(message: {
    revision: number;
    part: number;
    final: boolean;
    entries: WatchEntry[];
  }): { ok: true } | { ok: false; reason: string } {
    if (this.phase === "closed") return { ok: false, reason: "closed" };
    if (this.port === null || !this.acked) return { ok: false, reason: "not-bound" };
    if (!isValidCounter(message.revision) || !isValidCounter(message.part)) {
      return { ok: false, reason: "bad-counters" };
    }
    if (message.entries.length > MAX_WATCH_ENTRIES_PER_MESSAGE) {
      return { ok: false, reason: "too-many-entries" };
    }
    const seen = new Set<number>();
    for (const entry of message.entries) {
      if (!isValidHandle(entry.handle) || typeof entry.sectionKey !== "string") {
        return { ok: false, reason: "bad-entry" };
      }
      if (seen.has(entry.handle)) {
        return { ok: false, reason: "duplicate-handle" };
      }
      seen.add(entry.handle);
      // Mandatory edition guard (DESIGN §45): decode every key; a
      // cross-edition anchor carrying a stable `aid` stays sendable (exact
      // `aid` to block level), a cross-edition `sel`-only key is refused.
      const payload = decodeAnchor(entry.sectionKey);
      if (payload === null || payload.t !== "element") {
        return { ok: false, reason: "bad-entry" };
      }
      if (payload.v !== this.release && payload.aid === undefined) {
        return { ok: false, reason: "bad-edition" };
      }
    }
    if (message.revision < this.activeRevision) {
      return { ok: false, reason: "stale-revision" };
    }
    if (message.revision === this.activeRevision) {
      return { ok: false, reason: "stale-revision" };
    }
    if (this.pendingRevision !== message.revision) {
      this.pendingRevision = message.revision;
      this.pendingParts.clear();
    }
    if (message.part !== this.pendingParts.size) {
      this.pendingRevision = -1;
      this.pendingParts.clear();
      return { ok: false, reason: "bad-part" };
    }
    for (const chunk of this.pendingParts.values()) {
      for (const existing of chunk) {
        if (seen.has(existing.handle)) {
          return { ok: false, reason: "duplicate-handle" };
        }
      }
    }
    let pendingTotal = message.entries.length;
    for (const chunk of this.pendingParts.values()) pendingTotal += chunk.length;
    if (pendingTotal > MAX_ACTIVE_WATCH_HANDLES) {
      return { ok: false, reason: "batch-over-budget" };
    }
    this.pendingParts.set(message.part, [...message.entries]);
    if (message.final) {
      const ordered: WatchEntry[] = [];
      for (let i = 0; i < this.pendingParts.size; i++) {
        const chunk = this.pendingParts.get(i);
        if (chunk === undefined) {
          this.pendingRevision = -1;
          this.pendingParts.clear();
          return { ok: false, reason: "bad-part" };
        }
        ordered.push(...chunk);
      }
      const committed = new Set<number>();
      for (const entry of ordered) {
        if (committed.has(entry.handle)) {
          return { ok: false, reason: "duplicate-handle" };
        }
        committed.add(entry.handle);
      }
      this.activeHandles = committed;
      this.activeRevision = message.revision;
      this.pendingRevision = -1;
      this.pendingParts.clear();
    }
    this.port.postMessage(
      JSON.stringify({
        type: "watch",
        revision: message.revision,
        part: message.part,
        final: message.final,
        entries: message.entries,
      }),
    );
    return { ok: true };
  }

  arm(pickId: string, version: string): { ok: true } | { ok: false; reason: string } {
    if (this.port === null || !this.acked || this.phase === "closed") {
      return { ok: false, reason: "not-bound" };
    }
    if (!isValidPickId(pickId) || !isValidVersion(version)) return { ok: false, reason: "bad-arm" };
    if (this.armed !== null && !this.armed.used) return { ok: false, reason: "already-armed" };
    this.armed = { pickId, version, used: false };
    this.port.postMessage(JSON.stringify({ type: "arm", pickId, version }));
    return { ok: true };
  }

  cancel(pickId: string): void {
    if (this.port === null) return;
    if (this.armed !== null && this.armed.pickId === pickId) this.armed = null;
    this.port.postMessage(JSON.stringify({ type: "cancel", pickId }));
  }

  reveal(handle: number): { ok: true } | { ok: false; reason: string } {
    if (this.port === null || !this.acked || this.phase === "closed") {
      return { ok: false, reason: "not-bound" };
    }
    if (!isValidHandle(handle) || !this.activeHandles.has(handle)) {
      return { ok: false, reason: "unknown-handle" };
    }
    this.port.postMessage(JSON.stringify({ type: "reveal", handle }));
    return { ok: true };
  }

  /** Validates one inbound port payload; closes a flooding or broken port. */
  handlePortText(text: unknown, transferredPortCount = 0): void {
    if (this.phase === "closed" || this.port === null) return;
    this.stats.received += 1;
    // DESIGN §49: the bound port never carries transferred ports.
    if (transferredPortCount !== 0) {
      this.discard();
      this.close("protocol-violation", "unexpected-port");
      return;
    }
    const parsed = parseBoundedPortMessage(text);
    if (!parsed.ok) {
      this.discard();
      this.close("message-error", parsed.reason);
      return;
    }
    const validated = validateChildPortMessage(parsed.value);
    if (!validated.ok) {
      this.discard();
      this.close("message-error", validated.reason);
      return;
    }
    const message = validated.value;
    if (message.type === "ack") {
      this.acceptAck(message);
      return;
    }
    if (!this.acked) {
      this.discard();
      return;
    }
    if (message.type === "geometry") {
      this.acceptGeometry(message);
      return;
    }
    if (message.type === "disarmed") {
      this.acceptDisarmed(message);
      return;
    }
    this.acceptPick(message);
  }

  private acceptAck(message: AckMessage): void {
    if (this.pendingNonce === null || message.nonce !== this.pendingNonce) {
      this.discard();
      return;
    }
    this.acked = true;
    this.phase = "bound";
  }

  private acceptGeometry(message: GeometryMessage): void {
    if (!this.inboundBucket.tryConsume(1)) {
      this.close("flood", "geometry rate budget exceeded");
      return;
    }
    if (message.revision !== this.activeRevision) {
      this.discard();
      return;
    }
    const last = this.lastSeqByRevision.get(message.revision) ?? -1;
    if (message.seq <= last) {
      this.discard();
      return;
    }
    if (message.entries.length > MAX_GEOMETRY_ENTRIES_PER_MESSAGE) {
      this.discard();
      this.close("message-error", "too-many-geometry-entries");
      return;
    }
    const seen = new Set<number>();
    const entries: GeometryMessage["entries"] = [];
    for (const entry of message.entries) {
      if (seen.has(entry.handle)) {
        this.discard();
        this.close("message-error", "duplicate-handle");
        return;
      }
      seen.add(entry.handle);
      if (!this.activeHandles.has(entry.handle)) {
        this.discard();
        continue;
      }
      if (entry.state === "visible") {
        if (entry.rect === undefined) {
          this.discard();
          continue;
        }
        const clipped = intersectRectWithViewport(entry.rect, this.viewport);
        if (clipped === null) {
          entries.push({ handle: entry.handle, state: "hidden" });
          continue;
        }
        entries.push({ handle: entry.handle, state: "visible", rect: clipped });
        continue;
      }
      entries.push({ handle: entry.handle, state: entry.state });
    }
    this.lastSeqByRevision.set(message.revision, message.seq);
    this.stats.geometryAccepted += 1;
    this.onGeometry?.({ type: "geometry", revision: message.revision, seq: message.seq, entries });
  }

  private acceptDisarmed(message: DisarmedMessage): void {
    // Child-side disarm (Escape/timeout): release the armed capture so the
    // next `arm` is accepted. A stale pickId never clears a newer arm.
    if (this.armed !== null && this.armed.pickId === message.pickId) {
      this.armed = null;
    } else {
      this.discard();
    }
  }

  private acceptPick(message: PickedMessage): void {
    const armed = this.armed;
    if (armed === null || armed.used || message.pickId !== armed.pickId) {
      this.stats.picksRejected += 1;
      this.discard();
      return;
    }
    if (
      !isFiniteRectNumbers(message.rect) ||
      !(message.rect.width > 0 && message.rect.height > 0)
    ) {
      this.stats.picksRejected += 1;
      this.discard();
      return;
    }
    // Bound the picked rect to the frame viewport like geometry: a forged
    // pick cannot propose arbitrary shell coordinates.
    const clipped = intersectRectWithViewport(message.rect, this.viewport);
    if (clipped === null) {
      this.stats.picksRejected += 1;
      this.discard();
      return;
    }
    const payload = decodeAnchor(message.sectionKey);
    if (payload === null) {
      this.stats.picksRejected += 1;
      this.discard();
      return;
    }
    // Fast path: element anchors only; the composer consumes the pick only
    // when its edition matches the armed version and the session release.
    if (
      payload.t !== "element" ||
      !isSafeSelector(payload.sel) ||
      (payload.aid !== undefined && !isValidStableId(payload.aid)) ||
      payload.v !== armed.version ||
      payload.v !== this.release
    ) {
      this.stats.picksRejected += 1;
      this.discard();
      return;
    }
    // Canonical re-encoding: the codec strips unknown fields, so a forged key
    // carrying quotes, regions or reordered JSON will not round-trip.
    const canonical = tryEncodeAnchor(payload);
    if (!canonical.ok || canonical.sectionKey !== message.sectionKey) {
      this.stats.picksRejected += 1;
      this.discard();
      return;
    }
    armed.used = true;
    this.stats.picksAccepted += 1;
    this.onPick?.({ type: "picked", pickId: message.pickId, sectionKey: message.sectionKey, rect: clipped });
  }

  private discard(): void {
    this.stats.discarded += 1;
  }

  /** Ends the session: clears watches, geometry, pending captures and the port. */
  close(reason: FrameHostCloseReason, detail = ""): void {
    if (this.phase === "closed") return;
    this.phase = "closed";
    this.pendingNonce = null;
    this.activeHandles.clear();
    this.pendingRevision = -1;
    this.pendingParts.clear();
    this.lastSeqByRevision.clear();
    this.armed = null;
    this.acked = false;
    try {
      this.port?.close();
    } catch {
      /* already gone */
    }
    this.port = null;
    this.onClose?.(reason, detail);
  }
}
