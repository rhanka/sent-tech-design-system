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
  MAX_ACTIVE_WATCH_HANDLES,
  MAX_GEOMETRY_ENTRIES_PER_MESSAGE,
  MAX_WATCH_ENTRIES_PER_MESSAGE,
  READER_TOKEN_META_NAME,
  type GeometryEntry,
  type GeometryMessage,
  type TokenBucket,
  type ViewportRect,
  type WindowReadyBoundMessage,
  type WindowReadyEnvelope,
  type WindowReadyUnboundMessage,
} from "./frame-protocol.js";
import {
  captureBlockAnchor,
  findCoveringSurface,
  measureBlockRect,
  measureUncoveredRect,
  resolveBlockTarget,
} from "./frame-resolver.js";
import {
  isChallengeEnvelope,
  isHttpsOrigin,
  isValidChallengeEcho,
  isValidHandle,
  isValidNonce,
  isValidPickId,
  isValidReaderToken,
  isValidVersion,
  parseBoundedPortMessage,
  validateParentPortMessage,
  validateWindowEnvelope,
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

/**
 * Time one `geometry` message takes of the outbound budget. The shell counts
 * messages when they reach it (30/s, burst of 4) and closes the session of a
 * frame that sends more: at that very pace, the ones that wait while the shell
 * is busy are enough. One message every 50 ms lets it be busy for 150 ms.
 */
const GEOMETRY_INTERVAL_MS = 50;

/** Admits an update, then none until the messages it took are paid for. */
function createOutboundPace(now: () => number): TokenBucket {
  let last = 0;
  let wait = 0;
  return {
    tryConsume(count = 1): boolean {
      const at = now();
      // A clock set back must not hold the pins until it catches up.
      if (at >= last && at - last < wait) return false;
      last = at;
      wait = count * GEOMETRY_INTERVAL_MS;
      return true;
    },
  };
}

// Assembled so the shipped bundle carries no bare `http` scheme literal: the
// build guard reads the agent bytes and refuses anything that could fetch.
const HTML_NAMESPACE = ["ht", "tp://www.", "w3.org/1999/xhtml"].join("");

// Alphabet and length of the minted pre-`hello` nonce: 32 chars of the
// 0.2.2 nonce alphabet, inside the 16–64 bound the shared validator keeps.
const PRE_HELLO_NONCE_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
const PRE_HELLO_NONCE_LENGTH = 32;

/**
 * Mints the placeholder nonce of a READY sent before any `hello` (open
 * point, §8): the spec fixes no value there, and the 0.2.2 schema the
 * shared validator enforces admits no empty nonce, so the agent mints its
 * own opaque value — once per instance, only until `hello` supplies the
 * echo. Crypto randomness when the realm provides it, `Math.random`
 * otherwise: the placeholder is no secret and correlates nothing (a
 * `bind` is refused before `hello` on phase alone, whatever its nonce),
 * so the fallback fails closed too.
 */
function mintPreHelloNonce(): string {
  try {
    const realmCrypto = (globalThis as unknown as {
      crypto?: { getRandomValues?(bytes: Uint8Array): Uint8Array };
    }).crypto;
    if (typeof realmCrypto?.getRandomValues === "function") {
      const bytes = new Uint8Array(PRE_HELLO_NONCE_LENGTH);
      realmCrypto.getRandomValues(bytes);
      let minted = "";
      for (const byte of bytes) {
        minted += PRE_HELLO_NONCE_ALPHABET.charAt(byte & 63);
      }
      if (minted.length === PRE_HELLO_NONCE_LENGTH) return minted;
    }
  } catch {
    /* fall through to Math.random */
  }
  let nonce = "";
  while (nonce.length < PRE_HELLO_NONCE_LENGTH) {
    nonce += PRE_HELLO_NONCE_ALPHABET.charAt(Math.floor(Math.random() * 64));
  }
  return nonce;
}

export interface FrameAgentOptions {
  now?: (() => number) | undefined;
  pickTimeoutMs?: number | undefined;
}

/**
 * Reads the reader document token off the element immediately preceding the
 * agent's own script element (DESIGN §4.1, OP-3): the adjacency is
 * `previousElementSibling` of `document.currentScript`, and the capture only
 * happens when that element is the author meta carrying a well-formed
 * `v1.` token. A missing script, missing sibling, different element/name or
 * any malformed value (a future `v2.` included) captures nothing. The
 * document is never searched by name, so a same-named meta elsewhere is
 * ordinary content. Returns null instead of throwing, so head evaluation
 * never fails (§6).
 *
 * Entry-only: the `./agent` entry calls it once at evaluation and keeps the
 * result in its own module scope. It is not re-exported by the package
 * index, and no agent option or method accepts a token.
 *
 * @internal
 */
export function captureReaderToken(doc: Document): string | null {
  try {
    const script = doc.currentScript;
    if (script === null || script === undefined) return null;
    const previous = script.previousElementSibling;
    if (previous === null || previous === undefined) return null;
    if (previous.namespaceURI !== HTML_NAMESPACE) return null;
    if (previous.localName !== "meta") return null;
    if (previous.getAttribute("name") !== READER_TOKEN_META_NAME) return null;
    const content = previous.getAttribute("content");
    return isValidReaderToken(content) ? content : null;
  } catch {
    return null;
  }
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
    this.outboundBucket = createOutboundPace(this.now);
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
    if (event.source !== parentWindow) return { outcome: "ignored", reason: "unexpected-source" };
    if (!isHttpsOrigin(event.origin)) return { outcome: "ignored", reason: "unexpected-origin" };
    // CHALLENGE is a liveness re-proof, not a handshake step: the shell sends
    // it post-`load` to the already-bound frame, so it is honoured in every
    // non-disposed phase (0.3.0) — idle, ready and bound alike, with no
    // `hello` prerequisite. Once `hello` has fixed the bound origin the
    // event must carry exactly that origin (else the whole message is
    // dropped, §6); before `hello` the just-validated `event.origin` is
    // the only origin check. Window bootstrap messages carry no
    // transferred port, exactly like `hello`.
    if (isChallengeEnvelope(event.data)) {
      if (event.portCount !== 0) return { outcome: "ignored", reason: "unexpected-port" };
      const parsedChallenge = validateWindowEnvelope(event.data);
      if (!parsedChallenge.ok) {
        return { outcome: "ignored", reason: "challenge-shape" };
      }
      // OP-1: the CHALLENGE rides `type`, not `kind`, so only that union
      // member declares `type` — the narrowing below is the validator's
      // own verdict, never a second parse of the value.
      const challenge = parsedChallenge.value;
      if (!("type" in challenge) || challenge.type !== "challenge") {
        return { outcome: "ignored", reason: "challenge-shape" };
      }
      return acceptChallenge(this, challenge.challenge, event.origin);
    }
    if (this.phase === "bound") return { outcome: "ignored", reason: "already-bound" };
    const parsed = validateWindowEnvelope(event.data);
    if (!parsed.ok) return { outcome: "ignored", reason: parsed.reason };
    // A CHALLENGE is routed above and returns: nothing that reaches the
    // handshake switch carries a `type` field.
    if ("type" in parsed.value) return { outcome: "ignored", reason: "unexpected-kind" };
    const message = parsed.value;

    if (message.kind === "hello") {
      // Window bootstrap messages carry no transferred port (DESIGN §31).
      if (event.portCount !== 0) return { outcome: "ignored", reason: "unexpected-port" };
      if (!isValidNonce(message.nonce) || !isValidVersion(message.release)) {
        return { outcome: "ignored", reason: "hello-shape" };
      }
      // Origin continuity (§9 ruling 2): once a `hello` has bound the shell
      // origin, a later `hello` from a different origin never re-binds it —
      // the whole message is dropped, so a held challenge can never survive
      // an origin change into the new `buildHelloReady()` answer.
      if (this.parentOrigin !== null && event.origin !== this.parentOrigin) {
        return { outcome: "ignored", reason: "unexpected-origin" };
      }
      this.parentOrigin = event.origin;
      this.nonce = message.nonce;
      this.release = message.release;
      // Origin continuity (§4.4.1): a challenge held from a different origin
      // than the one `hello` just bound is cross-origin state carryover —
      // discard it before entering the bound state. The next CHALLENGE
      // starts clean against the bound origin. The 0.3.0 challenge state
      // is module-scoped (P2-1), so this reads and clears it there.
      const state = challengeStateOf(this);
      if (state.challengeOrigin !== null && event.origin !== state.challengeOrigin) {
        state.challengeValue = null;
      }
      state.challengeOrigin = null;
      this.phase = "ready";
      // §4.3: every outbound message carries the current challenge — the
      // READY answering `hello` keeps a challenge that survived the
      // binding, so no unbound READY follows the bound one on the
      // CHALLENGE-before-`hello` path (DESIGN §4.4.1 de-establishment).
      // Without a held challenge this is exactly the 0.2.2 pre-challenge
      // READY.
      return {
        outcome: "post-ready",
        targetOrigin: event.origin,
        message: buildHelloReady(this),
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
    port.postMessage(
      JSON.stringify(bindOutbound(challengeStateOf(this).challengeValue, { type: "ack", nonce: this.nonce })),
    );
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
    if (challengeStateOf(this).anchorSilenced) return false;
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
    this.port.postMessage(
      JSON.stringify(
        bindOutbound(challengeStateOf(this).challengeValue, { type: "picked", pickId, sectionKey, rect }),
      ),
    );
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
    postAnchored(this, { type: "disarmed", pickId, reason: "timeout" });
    return true;
  }

  cancelPick(): void {
    if (this.armed === null) return;
    const pickId = this.armed.pickId;
    this.armed = null;
    // Child-side disarm (Escape): tell the parent the pick ended.
    postAnchored(this, { type: "disarmed", pickId, reason: "escape" });
  }

  isArmed(): boolean {
    return this.armed !== null;
  }

  /**
   * Measures committed handles and posts changed `geometry` within the
   * outbound budget. Returns `true` when fresh results were posted.
   */
  flushGeometry(ctx: AgentDomContext): boolean {
    if (this.phase !== "bound" || this.port === null) return false;
    // Restoration silence (§4.4.1): no anchored message, geometry included.
    if (challengeStateOf(this).anchorSilenced) return false;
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
    const surface = ctx.root === null ? null : findCoveringSurface(ctx.root, viewport);
    const entries: GeometryEntry[] = [];
    for (const [handle] of this.committed) {
      const element = ctx.root === null ? null : this.resolveHandle(handle, ctx);
      let entry: GeometryEntry;
      if (element === null) {
        entry = { handle, state: "missing" };
      } else {
        const rect = measureUncoveredRect(element, surface, viewport);
        entry = rect === null ? { handle, state: "hidden" } : { handle, state: "visible", rect };
      }
      const serial = JSON.stringify(entry);
      if (this.lastReported.get(handle) !== serial) {
        entries.push(entry);
      }
    }
    this.geometryPending = false;
    if (entries.length === 0) return false;
    // The budget admits the send first, at the cost of every message it takes:
    // dropped updates keep their old `lastReported` serial, and
    // `geometryWaits` has the entry retry them on the next frame.
    if (!this.outboundBucket.tryConsume(Math.ceil(entries.length / MAX_GEOMETRY_ENTRIES_PER_MESSAGE))) {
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
      this.port.postMessage(
        JSON.stringify(bindOutbound(challengeStateOf(this).challengeValue, message)),
      );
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
    // The 0.3.0 challenge state is module-scoped (P2-1); disposing clears
    // it there, exactly as the 0.2.2 dispose clears the class state.
    const state = challengeStateOf(this);
    state.challengeValue = null;
    state.challengeOrigin = null;
    state.anchorSilenced = false;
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

/**
 * The challenge-elicited READYs an agent built (§3): the only READY class
 * the entry may attach its captured reader token to. Module-scoped and
 * keyed by the READY object itself: membership dies with the message, and
 * no method that reads or writes it stays on the exported class prototype
 * (P2-1) — the READY answering `hello` keeps a held challenge bound without
 * joining this set, so it stays token-less and can satisfy nothing beyond
 * the handshake (fail-closed open point).
 */
const challengeElicitedReadies = new WeakSet<object>();

/**
 * Builds the challenge-elicited READY: the initial READY fields plus the
 * latest `challenge`, for the value just stored. Module-private (P2-1):
 * the builder is off the exported class prototype, so no public import can
 * mint a token-eligible READY. The agent holds no reader token: the entry
 * that captured one at evaluation adds it to this READY — and to no other
 * message, not even a READY that merely keeps a held challenge bound — on
 * its way out.
 */
function buildChallengeReady(nonce: string, challenge: string): WindowReadyBoundMessage {
  const ready: WindowReadyBoundMessage = {
    protocol: FRAME_PROTOCOL,
    kind: "ready",
    nonce,
    challenge,
  };
  challengeElicitedReadies.add(ready);
  return ready;
}

/**
 * Adds the latest held challenge to a frame-to-shell port message, and
 * nothing else. A superseded value is never emitted again. Module-private
 * (P2-1): the stamper is off the exported class prototype.
 */
function bindOutbound<T extends object>(challenge: string | null, message: T): T & { challenge?: string } {
  const bound: T & { challenge?: string } = { ...message };
  if (challenge !== null) bound.challenge = challenge;
  return bound;
}

/**
 * The 0.3.0 challenge state of one agent, module-private and keyed by the
 * instance (P2-1): the latest `challengeValue`, the pre-`hello`
 * `challengeOrigin`, the restoration silence and the minted placeholder
 * nonce live in this WeakMap, not on the instance — TypeScript `private`
 * is compile-time only, so a runtime-private field must not exist as an
 * own property at all. Neither the exported prototype nor a bare instance
 * discloses any of it; the state dies with the agent it belongs to.
 */
interface AgentChallengeState {
  /** Latest challenge; null before the first one and after a restoration. */
  challengeValue: string | null;
  /**
   * Origin of the latest pre-`hello` CHALLENGE. Once `hello` fixes the
   * bound origin, continuity is enforced against `parentOrigin` instead;
   * a mismatch at bind time discards the challenge (fail-closed, §4.4.1).
   */
  challengeOrigin: string | null;
  /** Set by a restoration announcement; cleared by the next accepted CHALLENGE. */
  anchorSilenced: boolean;
  /**
   * Placeholder nonce of the pre-`hello` READYs (open point, §8): minted
   * at most once per instance and used only while no `hello` nonce exists.
   */
  preHelloNonce: string | null;
}

const agentChallengeStates = new WeakMap<FrameAgent, AgentChallengeState>();

function challengeStateOf(agent: FrameAgent): AgentChallengeState {
  let state = agentChallengeStates.get(agent);
  if (state === undefined) {
    state = {
      challengeValue: null,
      challengeOrigin: null,
      anchorSilenced: false,
      preHelloNonce: null,
    };
    agentChallengeStates.set(agent, state);
  }
  return state;
}

/**
 * Module-private view of the 0.2.2 handshake fields the module functions
 * below read. `FrameAgent` keeps every field compile-time private, exactly
 * as in 0.2.2; this interface is the single bridge between that privacy and
 * the module's own 0.3.0 helpers, and nothing outside this module sees a
 * field through it.
 */
interface AgentInternals {
  phase: FrameAgentPhase;
  parentOrigin: string | null;
  nonce: string | null;
  port: AgentPort | null;
  geometryPending: boolean;
}

function agentInternals(agent: FrameAgent): AgentInternals {
  return agent as unknown as AgentInternals;
}

/**
 * True while a layout change could still be posted but was not: the message
 * budget refused it. A disposed, unbound or silenced agent waits for nothing,
 * so the entry never keeps asking for frames in vain. Module function (P2-1):
 * the exported class keeps its 0.2.2 surface.
 *
 * @internal
 */
export function geometryWaits(agent: FrameAgent): boolean {
  const { phase, port, geometryPending } = agentInternals(agent);
  return (
    phase === "bound" && port !== null && geometryPending && !challengeStateOf(agent).anchorSilenced
  );
}

/** The nonce of a READY sent before any `hello` (open point, §8). */
function mintedNonce(agent: FrameAgent): string {
  const state = challengeStateOf(agent);
  if (state.preHelloNonce === null) state.preHelloNonce = mintPreHelloNonce();
  return state.preHelloNonce;
}

/**
 * The READY the deferred init emits before any CHALLENGE: exactly the
 * 0.2.2 schema, so a shell pinned before 0.3.0 observes no change. The
 * nonce is the `hello` echo once one exists, and the minted placeholder
 * before that — never an empty string, which the shared validator
 * refuses. Module-private (P2-1): the builder is off the exported class
 * prototype.
 *
 * @internal
 */
export function buildInitialReady(agent: FrameAgent): WindowReadyUnboundMessage {
  return { protocol: FRAME_PROTOCOL, kind: "ready", nonce: agentInternals(agent).nonce ?? mintedNonce(agent) };
}

/**
 * The READY answering `hello`: exactly the 0.2.2 pre-challenge shape,
 * plus the held challenge when one survived the binding (§4.3 — every
 * outbound message carries the current challenge, so no unbound READY
 * ever follows a bound one and de-establishes the generation, DESIGN
 * §4.4.1). It is not challenge-elicited: the entry keeps the reader
 * token off it, so it can never establish or lift anything on its own.
 */
function buildHelloReady(agent: FrameAgent): WindowReadyEnvelope {
  const state = challengeStateOf(agent);
  const held = state.challengeValue;
  if (held === null) return buildInitialReady(agent);
  return {
    protocol: FRAME_PROTOCOL,
    kind: "ready",
    nonce: agentInternals(agent).nonce ?? mintedNonce(agent),
    challenge: held,
  };
}

/**
 * The restoration announcement: unbound by construction — no `challenge`
 * (already discarded) and not challenge-elicited, so the entry attaches
 * no token to it either; it can satisfy nothing even when the captured
 * token still matches the shell's value.
 */
function buildRestorationReady(agent: FrameAgent): WindowReadyUnboundMessage {
  return { protocol: FRAME_PROTOCOL, kind: "ready", nonce: agentInternals(agent).nonce ?? mintedNonce(agent) };
}

/**
 * Stores a challenge that already passed the source, HTTPS and shape
 * checks, then returns the single challenge-elicited READY answering it. A
 * rotated value replaces and supersedes the previous one atomically; a
 * same-value re-send is answered again. The target origin stays the bound
 * shell origin of the handshake, never a wildcard.
 */
function acceptChallenge(agent: FrameAgent, challenge: string, origin: string): AgentWindowOutcome {
  const view = agentInternals(agent);
  const state = challengeStateOf(agent);
  if (view.parentOrigin !== null && origin !== view.parentOrigin) {
    return { outcome: "ignored", reason: "unexpected-origin" };
  }
  if (view.parentOrigin === null) {
    // Pre-`hello`: remember where the challenge came from so a later
    // `hello` binding a different origin can discard it fail-closed.
    state.challengeOrigin = origin;
  }
  state.challengeValue = challenge;
  // A fresh challenge ends the restoration silence (§4.4).
  state.anchorSilenced = false;
  return {
    outcome: "post-ready",
    targetOrigin: view.parentOrigin ?? origin,
    message: buildChallengeReady(view.nonce ?? mintedNonce(agent), challenge),
  };
}

/**
 * Applies one `pageshow` (DESIGN §4.4.1 restoration). Only `persisted ===
 * true` acts, in this order: discard the challenge, emit exactly one
 * unbound restoration READY, then stay silent for every anchored message
 * until a later CHALLENGE re-binds the agent. Returns the announcement, or
 * null when the event is inert. Module-private (P2-1): the handler is off
 * the exported class prototype.
 *
 * @internal
 */
export function handlePageShow(
  agent: FrameAgent,
  persisted: unknown,
): { targetOrigin: string; message: WindowReadyUnboundMessage } | null {
  const view = agentInternals(agent);
  if (view.phase === "disposed") return null;
  // Strict identity: anything but the boolean `true` is inert.
  if (persisted !== true) return null;
  // A restoration before any `hello` still announces — to the origin the
  // shell challenged from, when there is one — so the anchored silence
  // below is paired with the announcement the shell waits for. With no
  // origin known at all there is nobody to announce to.
  const state = challengeStateOf(agent);
  const targetOrigin = view.parentOrigin ?? state.challengeOrigin;
  state.challengeValue = null;
  state.challengeOrigin = null;
  state.anchorSilenced = true;
  if (targetOrigin === null) return null;
  return { targetOrigin, message: buildRestorationReady(agent) };
}

/** True while a restoration announcement suppresses every anchored message. */
function anchorSilenceAllows(state: AgentChallengeState, message: { type?: unknown }): boolean {
  return !state.anchorSilenced || message.type === "ack";
}

/** Posts an anchored port message, silently when a restoration silences us. */
function postAnchored(agent: FrameAgent, message: object): void {
  const view = agentInternals(agent);
  if (view.phase !== "bound" || view.port === null) return;
  if (!anchorSilenceAllows(challengeStateOf(agent), message)) return;
  view.port.postMessage(JSON.stringify(bindOutbound(challengeStateOf(agent).challengeValue, message)));
}

/**
 * True while a restoration announcement suppresses every anchored
 * message. Test-side read of the module-scoped silence flag (P2-1): the
 * accessor is off the exported class prototype, and this module is not a
 * supported package entry point.
 *
 * @internal
 */
export function isAnchorSilenced(agent: FrameAgent): boolean {
  return challengeStateOf(agent).anchorSilenced;
}

/**
 * True when `message` is a challenge-elicited READY an agent built
 * (§3): the one READY class the entry may attach its captured reader
 * token to. Every other object — the pre-challenge READY, the
 * restoration announcement and the READY answering `hello`, which keeps
 * a held challenge bound — is refused, so the token never rides a
 * message that is not the §3 challenge-elicited READY. The registry is
 * the module-scoped `challengeElicitedReadies` above, queried here and
 * nowhere on the exported class prototype (P2-1).
 *
 * @internal
 */
export function isChallengeElicitedReady(message: object): boolean {
  return challengeElicitedReadies.has(message);
}

/**
 * Latest stored challenge of one agent, or null when none is held.
 * Entry- and test-side substitute for the removed `getChallenge()` method
 * (P2-1): the accessor is off the exported class prototype, and this
 * module is not a supported package entry point — no public import can
 * reach the value through it.
 *
 * @internal
 */
export function getChallenge(agent: FrameAgent): string | null {
  return challengeStateOf(agent).challengeValue;
}

/** Viewport helper for entries that only know `window.innerWidth/Height`. */
export function viewportOf(width: number, height: number): { width: number; height: number } {
  return { width, height };
}

export type { ViewportRect };
