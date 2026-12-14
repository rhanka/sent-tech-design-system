// Cross-origin review frame bridge: wire protocol (PR1, block-level only).
//
// DESIGN.md "Serve and connect" + "Port contract and capture", REVIEW-wonder
// fast path: block anchors only. Fine `pos` selections, legacy quote location
// requests and the author-packaged agent are deferred, so they have no wire
// shape here. No DOM access in this module.

/** Scope of every window bootstrap message. No wildcard is ever used. */
export const FRAME_PROTOCOL = "stp.review/1";

/** Largest accepted port message (DESIGN §49: 32 KiB per message). */
export const MAX_PORT_MESSAGE_BYTES = 32 * 1024;

/** Largest accepted `watch` chunk (DESIGN §49: 8 watch keys per message). */
export const MAX_WATCH_ENTRIES_PER_MESSAGE = 8;

/** Largest accepted `geometry` chunk (DESIGN §49: 64 entries per message). */
export const MAX_GEOMETRY_ENTRIES_PER_MESSAGE = 64;

/** Largest accepted pin batch (DESIGN §49: 128 active keys). */
export const MAX_ACTIVE_WATCH_HANDLES = 128;

/** Sustained child-to-parent geometry rate (DESIGN §49: 30/s with burst 4). */
export const GEOMETRY_MESSAGES_PER_SECOND = 30;
export const GEOMETRY_MESSAGE_BURST = 4;

/** Window handshake budget (DESIGN §49: one outstanding exchange, 3 s, one retry). */
export const HANDSHAKE_TIMEOUT_MS = 3000;
export const HANDSHAKE_MAX_ATTEMPTS = 2;

/**
 * Longest accepted stable block id. The element codec accepts any non-empty
 * `aid` (`validateAndSanitize` in anchor-codec.ts); this is a length-only
 * bound with no charset restriction, so no valid DS pin is rejected for its
 * characters (REVIEW-wonder P1 on DESIGN §41/§51).
 */
export const MAX_STABLE_ID_LENGTH = 512;

/** Longest accepted structural selector (the codec cap is the 2048-char key). */
export const MAX_SELECTOR_LENGTH = 2048;

/** Longest accepted structural path (DESIGN §51: 32 steps). */
export const MAX_SELECTOR_STEPS = 32;

/** Longest accepted edition string (DESIGN §51: parent-issued, 128 chars max). */
export const MAX_VERSION_LENGTH = 128;

/** Longest accepted capture id (opaque session handle, ASCII). */
export const MAX_PICK_ID_LENGTH = 128;

/** Accepted handshake challenge lengths (128-bit random, base64url). */
export const MIN_NONCE_LENGTH = 16;
export const MAX_NONCE_LENGTH = 64;

/**
 * Bounds of the 0.3.0 CHALLENGE value. Opaque to the agent: no alphabet
 * check, only non-empty and at most 128 characters (DESIGN §4.4.1).
 * Not re-exported by the package index.
 *
 * @internal
 */
export const MAX_REVIEW_CHALLENGE_LENGTH = 128;

/**
 * Reader document token: `v1.` + unpadded base64url of a 32-byte HMAC.
 * Not re-exported by the package index.
 *
 * @internal
 */
export const READER_TOKEN_PATTERN = /^v1\.[A-Za-z0-9_-]{43}$/;

/**
 * Name of the author meta the reader token is carried on.
 * Not re-exported by the package index.
 *
 * @internal
 */
export const READER_TOKEN_META_NAME = "sentropic-reader-document";

/**
 * Window bootstrap kinds: parent `hello`/`bind`, child `ready` — the three
 * historical kinds, unchanged in 0.3.0. The 0.3.0 CHALLENGE is deliberately
 * not a fourth kind: on the wire it carries no `kind` at all and rides its
 * own `type` field instead (OP-1, ratified by the shell owner), and its
 * declaration lives only on the internal `WindowBridgeEnvelope`, never on
 * the public `WindowBridgeMessage`. A 0.2.2 consumer therefore keeps
 * `message.kind: WindowBridgeKind`, direct `message.nonce` access, and
 * exhaustiveness of a switch over the three kinds (P2-5).
 */
export type WindowBridgeKind = "hello" | "ready" | "bind";

export interface WindowHelloMessage {
  protocol: typeof FRAME_PROTOCOL;
  kind: "hello";
  /** Fresh 128-bit challenge for this visible-frame generation. */
  nonce: string;
  /** Bound artifact edition; the child learns it here, never from config. */
  release: string;
}

/**
 * Parent liveness challenge (0.3.0, OP-1 ratified by the shell owner):
 * `{ type: "challenge", challenge }` inside the existing `stp.review/1`
 * envelope. Carries the challenge value and nothing else: no `kind`, no
 * comment data, identifier or secret. The agent treats the value as an
 * opaque string, echoes it byte-equal under the same field name on the
 * challenge-elicited READY and never parses it.
 *
 * Internal only: this interface is a member of `WindowBridgeEnvelope`
 * and is not re-exported by the package index. Keeping it out of the
 * public `WindowBridgeMessage` is what preserves the historical contract
 * (P2-5) — no `kind?: undefined` is declared here to fake a discriminator
 * the wire never carries. The exact key set is enforced presence-based by
 * the internal validator: a CHALLENGE whose key set is not exactly
 * `{ protocol, type, challenge }` is refused, a present-but-undefined
 * `kind` included (P2-4).
 */
export interface WindowChallengeMessage {
  protocol: typeof FRAME_PROTOCOL;
  type: "challenge";
  challenge: string;
}

/**
 * Ready acknowledgement, base declaration (0.2.2, verbatim): a 0.2.2
 * consumer may still extend this interface and construct the pre-challenge
 * READY literal. The 0.3.0 READY shapes below extend it without removing
 * or retyping a field, so every historical use keeps compiling and every
 * historical value stays assignable (P2-5).
 *
 * P2-2/P2-5 reconciliation, explicit: this exported historical interface
 * cannot carry the stronger 0.3.0 guarantee. Under structural typing a
 * previously constructed object that happens to carry a `docToken` is
 * assignable to this base whatever it declares, so the forbidden
 * token-without-challenge combination is unrepresentable only where that
 * guarantee is actually declared — the internal `WindowReadyEnvelope`
 * (and therefore `WindowBridgeEnvelope`) — and is refused at runtime by
 * the validators on every path a wire message can take. Preserving the
 * historical interface and scoping the stronger guarantee to the
 * internal envelopes is the boundary both findings are reconciled on.
 */
export interface WindowReadyMessage {
  protocol: typeof FRAME_PROTOCOL;
  kind: "ready";
  nonce: string;
}

/**
 * Unbound READY (0.3.0, §3): the pre-challenge initial READY and the
 * restoration announcement — exactly the 0.2.2 schema, with neither
 * `challenge` nor `docToken` admissible.
 */
export interface WindowReadyUnboundMessage extends WindowReadyMessage {
  challenge?: undefined;
  docToken?: undefined;
}

/**
 * Bound READY (0.3.0, §3): always carries the latest stored `challenge`,
 * with the captured `docToken` only alongside it — never without it, so
 * no token-bearing READY exists that is not challenge-bound.
 */
export interface WindowReadyBoundMessage extends WindowReadyMessage {
  challenge: string;
  docToken?: string;
}

/**
 * The permitted READY envelopes (0.3.0, §3): the unbound shape (exactly
 * the 0.2.2 schema) and the bound shape, where `challenge` is the latest
 * stored value and `docToken` is present only when one was captured from
 * the adjacency meta. The split makes the forbidden combination — a
 * `docToken` without a `challenge` — unrepresentable in this internal
 * envelope, matching what the runtime validator refuses (P2-2), while
 * the exported base interface stays the 0.2.2 declaration (P2-5; see the
 * reconciliation note on `WindowReadyMessage`). Not re-exported by the
 * package index.
 */
export type WindowReadyEnvelope = WindowReadyUnboundMessage | WindowReadyBoundMessage;

export interface WindowBindMessage {
  protocol: typeof FRAME_PROTOCOL;
  kind: "bind";
  nonce: string;
}

/**
 * Public bootstrap union (0.2.2, verbatim): every member declares the
 * `kind` discriminator and a `nonce`, so `message.kind` keeps its
 * historical type `WindowBridgeKind`, `message.nonce` stays directly
 * accessible, and a switch over the three historical kinds stays
 * exhaustive with no default branch (P2-5).
 */
export type WindowBridgeMessage = WindowHelloMessage | WindowReadyMessage | WindowBindMessage;

/**
 * Internal 0.3.0 envelope: the public union above plus the CHALLENGE
 * (OP-1, discriminated by `type`, never `kind`) and the bound/unbound
 * READY split that carries the P2-2 guarantee. This is the type the
 * shipped agent and parent validate against; the public boundary
 * (`validateWindowMessage`) projects it back onto the historical union.
 *
 * @internal
 * Not re-exported by the package index.
 */
export type WindowBridgeEnvelope =
  | WindowHelloMessage
  | WindowChallengeMessage
  | WindowReadyUnboundMessage
  | WindowReadyBoundMessage
  | WindowBindMessage;

/** Parent-to-child port verbs. */
export type ParentPortKind = "watch" | "arm" | "cancel" | "reveal";

export interface WatchEntry {
  /** Session-local integer handle joining pins to threads. */
  handle: number;
  /** `a1:` sectionKey carrying a validated anchor locator. */
  sectionKey: string;
}

export interface WatchMessage {
  type: "watch";
  /** Watch revision; committed atomically after the final ordered chunk. */
  revision: number;
  part: number;
  final: boolean;
  entries: WatchEntry[];
}

export interface ArmMessage {
  type: "arm";
  pickId: string;
  /** Edition the pick will be encoded with (must match the session release). */
  version: string;
}

export interface CancelMessage {
  type: "cancel";
  pickId: string;
}

export interface RevealMessage {
  type: "reveal";
  handle: number;
}

export type ParentPortMessage = WatchMessage | ArmMessage | CancelMessage | RevealMessage;

/** Child-to-parent port verbs. */
export type ChildPortKind = "geometry" | "picked" | "disarmed" | "ack";

export type GeometryState = "visible" | "hidden" | "missing";

export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GeometryEntry {
  handle: number;
  state: GeometryState;
  /** Present only when `state` is `visible`; child viewport CSS pixels. */
  rect?: ViewportRect;
}

export interface GeometryMessage {
  type: "geometry";
  revision: number;
  seq: number;
  entries: GeometryEntry[];
  /** Latest held challenge (0.3.0); absent while none is held. */
  challenge?: string;
}

export interface PickedMessage {
  type: "picked";
  pickId: string;
  /** Canonical `a1:` key for an element anchor (never quotes or regions). */
  sectionKey: string;
  rect: ViewportRect;
  /** Latest held challenge (0.3.0); absent while none is held. */
  challenge?: string;
}

export interface AckMessage {
  type: "ack";
  nonce: string;
  /** Latest held challenge (0.3.0); absent while none is held. */
  challenge?: string;
}

/**
 * Child-initiated pick disarm (Escape or pick-timeout). The parent clears its
 * armed capture so the next `arm` is accepted; the `pickId` must match the
 * currently armed capture to take effect.
 */
export interface DisarmedMessage {
  type: "disarmed";
  pickId: string;
  reason: "escape" | "timeout";
  /** Latest held challenge (0.3.0); absent while none is held. */
  challenge?: string;
}

export type ChildPortMessage = GeometryMessage | PickedMessage | DisarmedMessage | AckMessage;

export interface TokenBucketOptions {
  perSecond: number;
  burst: number;
  now?: () => number;
}

export interface TokenBucket {
  tryConsume(count?: number): boolean;
}

/** Tiny token bucket for the 30/s geometry budget (shared parent/child). */
export function createTokenBucket(options: TokenBucketOptions): TokenBucket {
  const perSecond = options.perSecond;
  const burst = options.burst;
  const now = options.now ?? Date.now;
  let tokens = burst;
  let last = now();
  return {
    tryConsume(count = 1): boolean {
      const at = now();
      const elapsed = Math.max(0, (at - last) / 1000);
      last = at;
      tokens = Math.min(burst, tokens + elapsed * perSecond);
      if (tokens < count) return false;
      tokens -= count;
      return true;
    },
  };
}
