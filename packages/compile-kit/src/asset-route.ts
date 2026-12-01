// Authenticated private pack delivery (L1b). The build emits the private
// pack to an access-controlled store; the trusted editor on origin A reads it
// through its own same-origin authenticated asset route. The host authorizes
// principal, tenant/workspace and the allowed pack digest on every read and
// answers anonymous, wrong-tenant and cross-origin reads with zero private
// bytes. The digest identifies content and confers no access.

import { packResponseHeaders } from "./pack.js";

export interface PackSession {
  principal: string;
  tenant: string;
  allowedDigests: readonly string[];
}

export interface PackReadRequest {
  /** Digest requested in the URL. */
  digest: string;
  /** File requested under the digest. */
  file: string;
  /** Bearer credential, if any. */
  token: string | undefined;
  /** Tenant/workspace header, if any. */
  tenant: string | undefined;
  /** Origin of the requesting context, if any. */
  origin: string | undefined;
  /** Host the request arrived on, if any. */
  host: string | undefined;
}

export interface PackReadVerdict {
  status: 200 | 401 | 403 | 404;
  /** Private bytes only on 200. */
  body: Uint8Array | undefined;
}

/** Authorize one pack read. Pure: servers and tests share this verdict. */
export function authorizePackRead(
  request: PackReadRequest,
  sessions: ReadonlyMap<string, PackSession>,
  loadFile: (digest: string, file: string) => Uint8Array | undefined,
): PackReadVerdict {
  const denied: PackReadVerdict = { status: 401, body: undefined };
  // Cross-origin reads are denied even with a known digest: a foreign
  // Origin never matches the serving host.
  if (request.origin !== undefined && request.host !== undefined) {
    try {
      if (new URL(request.origin).host !== request.host) return { status: 403, body: undefined };
    } catch {
      return { status: 403, body: undefined };
    }
  }
  if (request.token === undefined || request.token.length === 0) return denied;
  const session = sessions.get(request.token);
  if (session === undefined) return { status: 401, body: undefined };
  if (request.tenant === undefined || request.tenant !== session.tenant) {
    return { status: 403, body: undefined };
  }
  if (!session.allowedDigests.includes(request.digest)) {
    return { status: 403, body: undefined };
  }
  const body = loadFile(request.digest, request.file);
  if (body === undefined) return { status: 404, body: undefined };
  return { status: 200, body };
}

/** Headers for an authorized pack read. Denials carry the same posture. */
export function packReadHeaders(): Record<string, string> {
  return { ...packResponseHeaders() };
}
