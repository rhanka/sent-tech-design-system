export interface Diagnostic {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
  source: "catalog" | "diagram-core" | "host";
  detail: { blockId: string };
}

export interface Result {
  ok: boolean;
  refusals: Diagnostic[];
  warnings: Diagnostic[];
}

export interface Manifest {
  formatVersion: "2.0";
  moduleVersion: string;
  dsVersions: Record<string, string>;
  component: "DecisionDossier";
  contentDigest: string;
  sourceDigest: string;
}

export type Verification = Result & ({ ok: true; manifest: Manifest } | { ok: false });
export function verify(html: string | Uint8Array): Verification;
