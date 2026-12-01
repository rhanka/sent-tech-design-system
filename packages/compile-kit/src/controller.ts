// Trusted preview controller (L1b). Runs on origin B and owns the module
// worker. A and B bind postMessage to the exact origins, windows and a fresh
// nonce and transfer a MessagePort. B verifies the pack bytes A forwards over
// the bound port against the expected manifest and hashes, provisions the
// opaque child, and mounts verified island bytes. Session cookies, bearer
// credentials, asset URLs with grants and storage handles stay in A or in
// this controller. The worker is reused between ordinary edits; session
// replacement or logout drops ports, workers, object URLs and material.

import { isExpectedSource, isFreshSession, isStaleMount } from "./session.js";
import type { BoundSession } from "./session.js";

export interface ProvisionedPack {
  digest: string;
  files: Record<string, Uint8Array>;
}

export interface MountRequest {
  id: number;
  profileId: string;
  inputKey: string;
  outputDigest: string;
  code: Uint8Array;
  css?: Uint8Array;
  props?: Record<string, unknown>;
  session: BoundSession;
}

export interface MountVerdict {
  ok: boolean;
  code: string;
}

const HEX64 = /^[0-9a-f]{64}$/;

/** Validate one controller->frame mount before it reaches the child. */
export function verifyMount(request: MountRequest, current: BoundSession): MountVerdict {
  if (request.session.digest !== current.digest) return { ok: false, code: "digest-mismatch" };
  if (!isFreshSession(request.session, current)) return { ok: false, code: "stale-session" };
  if (isStaleMount(request.session.epoch, current.epoch)) return { ok: false, code: "stale-session" };
  if (!Number.isInteger(request.id) || request.id <= 0) return { ok: false, code: "invalid-request" };
  if (request.profileId !== "preact-htm.v1") return { ok: false, code: "profile-unavailable" };
  if (!HEX64.test(request.inputKey) || !HEX64.test(request.outputDigest)) {
    return { ok: false, code: "invalid-request" };
  }
  if (!(request.code instanceof Uint8Array) || request.code.length === 0) {
    return { ok: false, code: "invalid-request" };
  }
  return { ok: true, code: "ok" };
}

/** Latest-edit wins: an older successful reply never overwrites a newer view. */
export function isStaleReply(replyId: number, lastSentId: number): boolean {
  return replyId < lastSentId;
}

/** The controller answers only its bound parent window on the bound origin. */
export function isBoundParent(source: unknown, parent: unknown, origin: string, expected: string): boolean {
  if (origin !== expected) return false;
  return isExpectedSource([parent], source);
}

export interface ControllerHooks {
  postToParent: (message: unknown) => void;
  postToFrame: (message: unknown) => void;
  terminateWorker: () => void;
  revokeFrameUrls: () => void;
}

/** Session-scoped controller state machine (DOM-free; the page wires ports). */
export class PreviewController {
  private epoch = 0;
  private nonce: string;
  private lastSentId = 0;
  private mountedId = 0;

  constructor(
    private readonly hooks: ControllerHooks,
    initialNonce: string,
  ) {
    this.nonce = initialNonce;
  }

  currentSession(digest: string): BoundSession {
    return { nonce: this.nonce, epoch: this.epoch, digest };
  }

  noteSent(id: number): void {
    if (id > this.lastSentId) this.lastSentId = id;
  }

  noteMounted(id: number): void {
    this.mountedId = id;
  }

  get mounted(): number {
    return this.mountedId;
  }

  dropStaleReply(replyId: number): boolean {
    return isStaleReply(replyId, this.lastSentId);
  }

  checkMount(request: MountRequest): MountVerdict {
    return verifyMount(request, this.currentSession(request.session.digest));
  }

  /** Session replacement or logout: drop everything and start a new epoch. */
  replaceSession(nextNonce: string): void {
    this.hooks.postToFrame({ v: 1, op: "dispose", epoch: this.epoch });
    this.hooks.revokeFrameUrls();
    this.hooks.terminateWorker();
    this.epoch += 1;
    this.nonce = nextNonce;
    this.lastSentId = 0;
    this.mountedId = 0;
  }
}
