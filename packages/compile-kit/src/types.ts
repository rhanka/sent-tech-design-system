// Shared wire types for L1a: request, outcome, diagnostics, worker messages.
// The worker derives format/target/filename from profileId and rejects
// caller-supplied format, target, filenames, resolver options and digests.

export type Severity = "error";
export type Stage = "admission" | "emission" | "parse" | "request" | "transform";

export interface Diagnostic {
  code: string;
  severity: Severity;
  stage: Stage;
  message: string;
  /** Virtual path, e.g. Island.mjs for preact-htm.v1. */
  path: string;
  /** Half-open offsets in the original JS string (UTF-16 code units). */
  start?: number;
  end?: number;
}

export interface CompileRequest {
  source: string;
  profileId: string;
}

export interface CompileSuccess {
  status: "ok";
  /** Admitted ESM bytes. */
  code: Uint8Array;
  css?: Uint8Array;
  /** Sorted unique emitted specifier list. */
  imports: string[];
  inputKey: string;
  outputDigest: string;
}

export interface CompileRefusal {
  status: "refused";
  /** Top-level refusal code (closed set). */
  code: string;
  diagnostics: Diagnostic[];
}

export type CompileOutcome = CompileSuccess | CompileRefusal;

export interface WorkerCompileInbound {
  v: 1;
  id: number;
  op: "compile";
  request: CompileRequest;
}

export interface WorkerCancelInbound {
  v: 1;
  id: number;
  op: "cancel";
}

export type WorkerInbound = WorkerCompileInbound | WorkerCancelInbound;

export interface WorkerOutbound {
  v: 1;
  id: number;
  result: CompileOutcome;
}
