// Shared bridge validators (parent and child enforce the same wire rules).
// Stable ids stay codec-aligned: length-only, no charset restriction, exact
// equality against the DOM, never selector interpolation (REVIEW-wonder P1).
// No DOM access in this module.

import {
  FRAME_PROTOCOL,
  MAX_NONCE_LENGTH,
  MAX_PICK_ID_LENGTH,
  MAX_PORT_MESSAGE_BYTES,
  MAX_REVIEW_CHALLENGE_LENGTH,
  MAX_SELECTOR_LENGTH,
  MAX_SELECTOR_STEPS,
  MAX_STABLE_ID_LENGTH,
  MAX_VERSION_LENGTH,
  MIN_NONCE_LENGTH,
  READER_TOKEN_PATTERN,
  type ChildPortMessage,
  type GeometryEntry,
  type ParentPortMessage,
  type ViewportRect,
  type WatchEntry,
  type WindowBridgeEnvelope,
  type WindowBridgeMessage,
} from "./frame-protocol.js";

export type InvalidReason = string;

export type Valid<T> = { ok: true; value: T } | { ok: false; reason: InvalidReason };

const NONCE_PATTERN = /^[A-Za-z0-9_-]+$/;
const ASCII_PATTERN = /^[\x20-\x7e]*$/;
const SAFE_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_:.~-]*$/;
const SAFE_TAG_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const SAFE_STEP_PATTERN = /^([a-zA-Z][a-zA-Z0-9_-]*):nth-of-type\((\d+)\)$/;

export function isAsciiOnly(value: string): boolean {
  return ASCII_PATTERN.test(value);
}

/** Parses one bounded ASCII JSON port message; rejects other clone types. */
export function parseBoundedPortMessage(text: unknown): Valid<unknown> {
  if (typeof text !== "string") return { ok: false, reason: "port-message-not-a-string" };
  if (text.length > MAX_PORT_MESSAGE_BYTES) return { ok: false, reason: "port-message-too-large" };
  if (!isAsciiOnly(text)) return { ok: false, reason: "port-message-not-ascii" };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: "port-message-not-json" };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, reason: "port-message-not-an-object" };
  }
  return { ok: true, value };
}

function hasExactKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) return false;
  }
  return true;
}

/**
 * Own-property presence, independent of the value: an explicitly present
 * `undefined` is still a property of the envelope, so a field permitted
 * only by its value being absent is not permitted at all. Structured
 * clone (window `postMessage`) preserves present-`undefined` properties,
 * so the exact property set of every envelope is checked presence-based.
 */
function hasField(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export function isValidNonce(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= MIN_NONCE_LENGTH &&
    value.length <= MAX_NONCE_LENGTH &&
    NONCE_PATTERN.test(value)
  );
}

export function isValidVersion(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_VERSION_LENGTH;
}

/**
 * Reader document token: the closed `v1.` format only. A future `v2.` value
 * (or anything else) is not a token, so the agent captures nothing and
 * degrades to token-less (DESIGN §4.1).
 * Not re-exported by the package index.
 *
 * @internal
 */
export function isValidReaderToken(value: unknown): value is string {
  return typeof value === "string" && READER_TOKEN_PATTERN.test(value);
}

/**
 * Echo guard for the opaque review challenge: non-empty, at most 128
 * characters. No alphabet check — the agent never parses the value, and a
 * non-ASCII value must survive an echo byte-equal.
 * Not re-exported by the package index.
 *
 * @internal
 */
export function isValidChallengeEcho(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_REVIEW_CHALLENGE_LENGTH
  );
}

export function isValidPickId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_PICK_ID_LENGTH &&
    isAsciiOnly(value)
  );
}

/**
 * Codec-aligned stable-id check: any non-empty string within the length
 * bound. The codec accepts every non-empty `aid`; rejecting by charset here
 * would orphan valid DS pins, so only length is enforced.
 */
export function isValidStableId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_STABLE_ID_LENGTH;
}

export function isValidHandle(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isValidCounter(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/**
 * New `sel` shapes admitted on the `picked` verb (DESIGN §51): `:scope`, one
 * safe `#id`, or a bounded chain of `tag:nth-of-type(n)` steps. Anything
 * else (arbitrary selectors, CSS, URLs) is rejected.
 */
export function isSafeSelector(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_SELECTOR_LENGTH) {
    return false;
  }
  if (value === ":scope") return true;
  if (value.startsWith("#")) {
    const id = value.slice(1);
    return id.length <= MAX_STABLE_ID_LENGTH && SAFE_ID_PATTERN.test(id);
  }
  const steps = value.split(" > ");
  if (steps.length === 0 || steps.length > MAX_SELECTOR_STEPS) return false;
  for (const step of steps) {
    const match = SAFE_STEP_PATTERN.exec(step);
    if (match === null) return false;
    const ordinal = Number(match[2]);
    if (!Number.isSafeInteger(ordinal) || ordinal < 1) return false;
  }
  return true;
}

/** Raw HTTPS origins only; opaque (`"null"`) and non-HTTPS are refused. */
export function isHttpsOrigin(value: unknown): value is string {
  if (typeof value !== "string" || value === "null") return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username !== "" || url.password !== "") return false;
  return url.origin === value;
}

export function isFiniteRectNumbers(value: unknown): value is ViewportRect {
  if (value === null || typeof value !== "object") return false;
  const rect = value as Record<string, unknown>;
  return (
    typeof rect["x"] === "number" &&
    typeof rect["y"] === "number" &&
    typeof rect["width"] === "number" &&
    typeof rect["height"] === "number" &&
    Number.isFinite(rect["x"]) &&
    Number.isFinite(rect["y"]) &&
    Number.isFinite(rect["width"]) &&
    Number.isFinite(rect["height"])
  );
}

/**
 * Visible-rect check against the actual frame: finite numbers, positive
 * dimensions, intersecting the viewport. Empty intersections are discarded
 * by the caller (reported as `hidden`, never placed).
 */
export function intersectRectWithViewport(
  rect: ViewportRect,
  viewport: { width: number; height: number },
): ViewportRect | null {
  if (
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return null;
  }
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  const right = Math.min(viewport.width, rect.x + rect.width);
  const bottom = Math.min(viewport.height, rect.y + rect.height);
  const width = right - x;
  const height = bottom - y;
  if (!(width > 0 && height > 0)) return null;
  return { x, y, width, height };
}

export function isValidWatchEntry(value: unknown): value is WatchEntry {
  if (value === null || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  if (!hasExactKeys(entry, ["handle", "sectionKey"])) return false;
  return (
    isValidHandle(entry["handle"]) &&
    typeof entry["sectionKey"] === "string" &&
    entry["sectionKey"].length > 0 &&
    entry["sectionKey"].length <= MAX_PORT_MESSAGE_BYTES
  );
}

export function isValidGeometryEntry(value: unknown): value is GeometryEntry {
  if (value === null || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  if (!hasExactKeys(entry, ["handle", "state", "rect"])) return false;
  if (!isValidHandle(entry["handle"])) return false;
  if (entry["state"] !== "visible" && entry["state"] !== "hidden" && entry["state"] !== "missing") {
    return false;
  }
  if (entry["state"] === "visible") return isFiniteRectNumbers(entry["rect"]);
  return entry["rect"] === undefined;
}

/**
 * Recognises a 0.3.0 CHALLENGE envelope without accepting it: a message
 * whose `type` is `challenge` — `{ type: "challenge", challenge }` inside
 * the `stp.review/1` envelope (OP-1, ratified). Shape, origin and length
 * are still enforced by `validateWindowEnvelope`; this only routes it ahead
 * of the handshake. Not re-exported by the package index.
 *
 * @internal
 */
export function isChallengeEnvelope(data: unknown): data is { type: "challenge"; challenge: unknown } {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return false;
  return (data as Record<string, unknown>)["type"] === "challenge";
}

const WINDOW_KEYS = ["protocol", "kind", "type", "nonce", "release", "challenge", "docToken"] as const;

/**
 * Validates a window bootstrap envelope against the internal 0.3.0
 * envelope union: the historical hello/ready/bind shapes, the OP-1
 * CHALLENGE, and the bound/unbound READY split carrying the P2-2
 * guarantee (a `docToken` is refused unless a `challenge` rides along).
 * This is the boundary the shipped agent and parent validate against.
 * Not re-exported by the package index.
 *
 * @internal
 */
export function validateWindowEnvelope(data: unknown): Valid<WindowBridgeEnvelope> {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, reason: "window-message-not-an-object" };
  }
  const message = data as Record<string, unknown>;
  for (const key of Object.keys(message)) {
    if (!(WINDOW_KEYS as readonly string[]).includes(key)) {
      return { ok: false, reason: "window-message-unknown-field" };
    }
  }
  if (message["protocol"] !== FRAME_PROTOCOL) return { ok: false, reason: "window-message-protocol" };
  if (message["type"] === "challenge") {
    // 0.3.0 CHALLENGE (OP-1): `{ type: "challenge", challenge }` — the
    // value and nothing else, exactly the three prescribed fields. The key
    // set is enforced presence-based, so a forbidden property is refused
    // even when it explicitly carries `undefined` (P2-4): no `kind`,
    // nonce, release or token on the CHALLENGE, ever.
    if (!hasExactKeys(message, ["protocol", "type", "challenge"])) {
      return { ok: false, reason: "window-message-unknown-field" };
    }
    if (!isValidChallengeEcho(message["challenge"])) {
      return { ok: false, reason: "window-message-challenge" };
    }
    return {
      ok: true,
      value: { protocol: FRAME_PROTOCOL, type: "challenge", challenge: message["challenge"] },
    };
  }
  if (!isValidNonce(message["nonce"])) return { ok: false, reason: "window-message-nonce" };
  switch (message["kind"]) {
    case "hello":
      // Exact key set (P2-4): a present-but-undefined `challenge`,
      // `docToken` or `type` is refused like any other unknown property,
      // as 0.2.2 refused every key outside the hello schema.
      if (!hasExactKeys(message, ["protocol", "kind", "nonce", "release"])) {
        return { ok: false, reason: "window-message-unknown-field" };
      }
      if (!isValidVersion(message["release"])) return { ok: false, reason: "window-message-release" };
      return {
        ok: true,
        value: {
          protocol: FRAME_PROTOCOL,
          kind: "hello",
          nonce: message["nonce"],
          release: message["release"],
        } as WindowBridgeEnvelope,
      };
    case "ready": {
      // 0.3.0 READY, exact key set (P2-4): `protocol`, `kind`, `nonce`,
      // and at most `challenge` with, only then, `docToken`. A
      // present-but-undefined `release` or `type` is refused, and so is
      // a present-but-undefined `challenge` or `docToken`: the unbound
      // READY carries exactly the 0.2.2 three fields, the bound one
      // exactly those plus the challenge (plus the token, when captured).
      if (!hasExactKeys(message, ["protocol", "kind", "nonce", "challenge", "docToken"])) {
        return { ok: false, reason: "window-message-unknown-field" };
      }
      const ready: Record<string, unknown> = {
        protocol: FRAME_PROTOCOL,
        kind: "ready",
        nonce: message["nonce"],
      };
      if (hasField(message, "challenge")) {
        if (!isValidChallengeEcho(message["challenge"])) {
          return { ok: false, reason: "window-message-challenge" };
        }
        ready["challenge"] = message["challenge"];
      }
      if (hasField(message, "docToken")) {
        if (!hasField(message, "challenge") || !isValidReaderToken(message["docToken"])) {
          return { ok: false, reason: "window-message-doctoken" };
        }
        ready["docToken"] = message["docToken"];
      }
      return { ok: true, value: ready as unknown as WindowBridgeEnvelope };
    }
    case "bind":
      // Exact key set (P2-4): the bind envelope is the bare 0.2.2 three
      // fields — anything else, undefined-valued included, is refused.
      if (!hasExactKeys(message, ["protocol", "kind", "nonce"])) {
        return { ok: false, reason: "window-message-unknown-field" };
      }
      return {
        ok: true,
        value: { protocol: FRAME_PROTOCOL, kind: message["kind"], nonce: message["nonce"] },
      };
    default:
      return { ok: false, reason: "window-message-kind" };
  }
}

/**
 * Public validation boundary, signature unchanged from 0.2.2: validates
 * against the internal envelope, then projects the verdict onto the
 * historical public union `WindowBridgeMessage` (P2-5). Every 0.2.2
 * envelope keeps validating exactly as before, and a bound READY —
 * whose historical members all declare `kind` and `nonce` — is returned
 * as the `WindowReadyMessage` it structurally is, the 0.3.0 fields
 * riding along at runtime. The one 0.3.0 envelope with no historical
 * member, the OP-1 CHALLENGE, is refused here as it was in 0.2.2 (it has
 * neither `kind` nor `nonce` to project); the shipped agent and parent
 * validate it through `validateWindowEnvelope` instead. Runtime wire
 * rules are identical either way: same exact key sets, same refusals.
 */
export function validateWindowMessage(data: unknown): Valid<WindowBridgeMessage> {
  const parsed = validateWindowEnvelope(data);
  if (!parsed.ok) return parsed;
  if ("type" in parsed.value) return { ok: false, reason: "window-message-kind" };
  return { ok: true, value: parsed.value };
}

const PORT_PARENT_KEYS: Record<string, readonly string[]> = {
  watch: ["type", "revision", "part", "final", "entries"],
  arm: ["type", "pickId", "version"],
  cancel: ["type", "pickId"],
  reveal: ["type", "handle"],
};

const PORT_CHILD_KEYS: Record<string, readonly string[]> = {
  geometry: ["type", "revision", "seq", "entries", "challenge"],
  picked: ["type", "pickId", "sectionKey", "rect", "challenge"],
  disarmed: ["type", "pickId", "reason", "challenge"],
  ack: ["type", "nonce", "challenge"],
};

function checkKeys(value: Record<string, unknown>, allowed: readonly string[] | undefined): boolean {
  return allowed !== undefined && hasExactKeys(value, allowed);
}

/** Validates a parent-to-child port payload (exact fields, known verbs). */
export function validateParentPortMessage(data: unknown): Valid<ParentPortMessage> {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, reason: "port-message-not-an-object" };
  }
  const message = data as Record<string, unknown>;
  if (!checkKeys(message, PORT_PARENT_KEYS[message["type"] as string] ?? undefined)) {
    return { ok: false, reason: "port-message-keys" };
  }
  switch (message["type"]) {
    case "watch": {
      if (
        !isValidCounter(message["revision"]) ||
        !isValidCounter(message["part"]) ||
        typeof message["final"] !== "boolean" ||
        !Array.isArray(message["entries"])
      ) {
        return { ok: false, reason: "watch-shape" };
      }
      for (const entry of message["entries"]) {
        if (!isValidWatchEntry(entry)) return { ok: false, reason: "watch-entry" };
      }
      return { ok: true, value: message as unknown as ParentPortMessage };
    }
    case "arm":
      if (!isValidPickId(message["pickId"]) || !isValidVersion(message["version"])) {
        return { ok: false, reason: "arm-shape" };
      }
      return { ok: true, value: message as unknown as ParentPortMessage };
    case "cancel":
      if (!isValidPickId(message["pickId"])) return { ok: false, reason: "cancel-shape" };
      return { ok: true, value: message as unknown as ParentPortMessage };
    case "reveal":
      if (!isValidHandle(message["handle"])) return { ok: false, reason: "reveal-shape" };
      return { ok: true, value: message as unknown as ParentPortMessage };
    default:
      return { ok: false, reason: "port-message-kind" };
  }
}

/** Validates a child-to-parent port payload (exact fields, known verbs). */
export function validateChildPortMessage(data: unknown): Valid<ChildPortMessage> {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, reason: "port-message-not-an-object" };
  }
  const message = data as Record<string, unknown>;
  if (!checkKeys(message, PORT_CHILD_KEYS[message["type"] as string] ?? undefined)) {
    return { ok: false, reason: "port-message-keys" };
  }
  // 0.3.0: every child message may carry the held challenge, never the token.
  // An empty, oversized or malformed stamp is refused like any other shape.
  if (message["challenge"] !== undefined && !isValidChallengeEcho(message["challenge"])) {
    return { ok: false, reason: "port-message-challenge" };
  }
  switch (message["type"]) {
    case "geometry": {
      if (
        !isValidCounter(message["revision"]) ||
        !isValidCounter(message["seq"]) ||
        !Array.isArray(message["entries"])
      ) {
        return { ok: false, reason: "geometry-shape" };
      }
      for (const entry of message["entries"]) {
        if (!isValidGeometryEntry(entry)) return { ok: false, reason: "geometry-entry" };
      }
      return { ok: true, value: message as unknown as ChildPortMessage };
    }
    case "picked":
      if (
        !isValidPickId(message["pickId"]) ||
        typeof message["sectionKey"] !== "string" ||
        message["sectionKey"].length === 0 ||
        !isFiniteRectNumbers(message["rect"])
      ) {
        return { ok: false, reason: "picked-shape" };
      }
      return { ok: true, value: message as unknown as ChildPortMessage };
    case "disarmed":
      if (
        !isValidPickId(message["pickId"]) ||
        (message["reason"] !== "escape" && message["reason"] !== "timeout")
      ) {
        return { ok: false, reason: "disarmed-shape" };
      }
      return { ok: true, value: message as unknown as ChildPortMessage };
    case "ack":
      if (!isValidNonce(message["nonce"])) return { ok: false, reason: "ack-shape" };
      return { ok: true, value: message as unknown as ChildPortMessage };
    default:
      return { ok: false, reason: "port-message-kind" };
  }
}
