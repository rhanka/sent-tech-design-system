// Session port and nonce binding for the two-origin preview (L1b).
// A and B bind postMessage to the exact origins, windows and a fresh nonce
// and transfer a MessagePort. B binds the opaque child bootstrap to its
// exact window and a fresh nonce/port before sending private data. The
// wildcard target is used only for the initial child port transfer, with no
// pack or source bytes. Ports die on frame navigation, session replacement
// or logout. Pure helpers shared by the controller, the frame and the tests.

export interface BoundSession {
  /** Fresh 128-bit nonce, hex. */
  nonce: string;
  /** Monotonic session epoch; older epochs are stale. */
  epoch: number;
  /** Expected pack digest pinned for this session. */
  digest: string;
}

export function isFreshSession(candidate: BoundSession, current: BoundSession): boolean {
  return candidate.nonce === current.nonce && candidate.epoch === current.epoch && candidate.digest === current.digest;
}

/** A mount request is stale when its session epoch predates the current one. */
export function isStaleMount(mountEpoch: number, currentEpoch: number): boolean {
  return mountEpoch < currentEpoch;
}

/** Handshake windows: only the expected source window may bind a session. */
export function isExpectedSource(known: readonly unknown[], source: unknown): boolean {
  return known.includes(source);
}

/** The initial child port transfer carries no pack or source bytes. */
export function isBarePortTransfer(message: Record<string, unknown>): boolean {
  const keys = new Set(Object.keys(message));
  if (keys.has("code") || keys.has("pack") || keys.has("bytes") || keys.has("source")) return false;
  return message["kind"] === "frame-bind" && typeof message["nonce"] === "string";
}

const HEX = "0123456789abcdef";

/** Fresh 128-bit nonce from the platform RNG (hex, 32 chars). */
export function freshNonce(randomValues: (bytes: Uint8Array) => void = defaultRandom): string {
  const bytes = new Uint8Array(16);
  randomValues(bytes);
  let out = "";
  for (const byte of bytes) {
    const hi = HEX[(byte >> 4) & 0xf] as string;
    const lo = HEX[byte & 0xf] as string;
    out += hi + lo;
  }
  return out;
}

function defaultRandom(bytes: Uint8Array): void {
  const cryptoRef = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => void } }).crypto;
  if (cryptoRef?.getRandomValues === undefined) throw new Error("no platform RNG");
  cryptoRef.getRandomValues(bytes);
}
