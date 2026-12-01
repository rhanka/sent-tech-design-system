// Static frame bootstrap (L1b). This module runs inside the opaque child
// document (sandbox="allow-scripts", opaque execution origin). It completes
// the port handshake during bootstrap before running island code, binds its
// exact window and a fresh nonce/port, creates local Blob URLs from verified
// bytes, installs one nonce-authorized import map before importing any pack
// or island module, loads Elements once per frame, and converts
// callbacks/events to typed intents. Session replacement revokes every
// object URL and drops all material.

import { isBarePortTransfer, isStaleMount } from "./session.js";
import type { BoundSession } from "./session.js";

export interface FrameMount {
  id: number;
  profileId: string;
  inputKey: string;
  outputDigest: string;
  code: Uint8Array;
  props?: Record<string, unknown>;
  session: BoundSession;
}

/** Guards a frame-side mount: bound pack digest, fresh session, sane envelope, htm profile. */
export function verifyFrameMount(mount: FrameMount, current: BoundSession): string | undefined {
  if (mount.session.digest !== current.digest) return "digest-mismatch";
  if (mount.session.nonce !== current.nonce || isStaleMount(mount.session.epoch, current.epoch)) {
    return "stale-session";
  }
  if (!Number.isInteger(mount.id) || mount.id <= 0) return "invalid-request";
  if (mount.profileId !== "preact-htm.v1") return "profile-unavailable";
  if (!(mount.code instanceof Uint8Array) || mount.code.length === 0) return "invalid-request";
  if (/react|jsx|tsx/i.test(new TextDecoder().decode(mount.code.slice(0, 4096)))) {
    // Authored islands are htm-only; React must stay out of the frame graph.
    if (/from\s+["']react["']/.test(new TextDecoder().decode(mount.code))) return "import-not-allowed";
  }
  return undefined;
}

/** The initial transfer carries the port and a nonce, never pack bytes. */
export function verifyBareTransfer(message: unknown): string | undefined {
  if (typeof message !== "object" || message === null) return "invalid-request";
  if (!isBarePortTransfer(message as Record<string, unknown>)) return "invalid-request";
  return undefined;
}

export interface FrameWiring {
  createObjectUrl: (bytes: Uint8Array, mime: string) => string;
  revokeObjectUrl: (url: string) => void;
  installImportMap: (nonce: string, map: Record<string, string>) => void;
  importModule: (url: string) => Promise<unknown>;
}

/**
 * Frame-side provision state: pack Blob URLs live until session replacement.
 * One Elements load per frame; island URLs are revoked on every replacement.
 */
export class FrameHost {
  private packUrls: Record<string, string> = {};
  private islandUrl: string | undefined;
  private elementsLoaded = false;
  private imported: string[] = [];
  private epoch = -1;

  constructor(private readonly wiring: FrameWiring) {}

  provision(session: BoundSession, files: Record<string, Uint8Array>, imports: Record<string, string>): void {
    this.disposePackUrls();
    this.epoch = session.epoch;
    this.imported = [];
    const urls: Record<string, string> = {};
    for (const [path, bytes] of Object.entries(files)) {
      const mime = path.endsWith(".css") ? "text/css" : path.endsWith(".json") ? "application/json" : "text/javascript";
      urls[path] = this.wiring.createObjectUrl(bytes, mime);
    }
    this.packUrls = urls;
    const map: Record<string, string> = {};
    for (const [specifier, path] of Object.entries(imports)) {
      const url = urls[path];
      if (url !== undefined) map[specifier] = url;
    }
    this.wiring.installImportMap(session.nonce, map);
  }

  packUrl(path: string): string | undefined {
    return this.packUrls[path];
  }

  get loaded(): boolean {
    return this.elementsLoaded;
  }

  markElementsLoaded(): void {
    this.elementsLoaded = true;
  }

  trackIsland(url: string): string {
    if (this.islandUrl !== undefined) this.wiring.revokeObjectUrl(this.islandUrl);
    this.islandUrl = url;
    return url;
  }

  /** Stage island bytes as a revocable Blob URL, revoking the previous one. */
  stageIsland(code: Uint8Array): string {
    return this.trackIsland(this.wiring.createObjectUrl(code, "text/javascript"));
  }

  /** Test introspection: which pack paths were imported (blob URLs resolved). */
  noteImport(url: string): void {
    for (const [path, known] of Object.entries(this.packUrls)) {
      if (known === url && !this.imported.includes(path)) this.imported.push(path);
    }
  }

  importedPaths(): string[] {
    return [...this.imported];
  }

  /**
   * Test introspection: resolve loaded resource URLs to pack paths. In-pack
   * dynamic imports (the lazy BPMN chunk) bypass the bootstrap importer, so
   * the resource timeline is the honest lazy-load witness.
   */
  resourcePaths(loaded: readonly string[]): string[] {
    const byUrl = new Map(Object.entries(this.packUrls).map(([path, url]) => [url, path] as const));
    const out: string[] = [];
    for (const url of loaded) {
      const path = byUrl.get(url.split("?")[0] as string);
      if (path !== undefined && !out.includes(path)) out.push(path);
    }
    return out;
  }

  epochOf(): number {
    return this.epoch;
  }

  private disposePackUrls(): void {
    for (const url of Object.values(this.packUrls)) this.wiring.revokeObjectUrl(url);
    this.packUrls = {};
    if (this.islandUrl !== undefined) {
      this.wiring.revokeObjectUrl(this.islandUrl);
      this.islandUrl = undefined;
    }
    this.elementsLoaded = false;
  }

  /** Session replacement or logout: drop ports, object URLs and material. */
  disposeSession(): void {
    this.disposePackUrls();
    this.epoch = -1;
  }
}
