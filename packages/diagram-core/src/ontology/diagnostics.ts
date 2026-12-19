export type ExplorerCode =
  | "bad-document" | "unknown-contract-major" | "invalid-shape" | "limit-exceeded"
  | "missing-lineage" | "duplicate-id" | "unknown-lane" | "unsupported-band"
  | "dangling-end" | "field-dock" | "group-depth" | "unsupported-layout"
  | "bad-gap" | "gap-revision" | "route-unavailable" | "link-blocked"
  | "hover-invalid" | "hover-trimmed" | "contract-hover-oversize" | "ambiguous-hover"
  | "contract-dangling-ref" | "ownership-conflict" | "hierarchy-cycle";

export interface ExplorerDiagnostic {
  code: ExplorerCode;
  path: string;
  message: string;
  severity: "warning" | "error";
  source: "schema" | "contract" | "gaps" | "presentation";
}

export const pointer = (key: string) => key.replaceAll("~","~0").replaceAll("/","~1");
export type Report = (code: ExplorerCode, path: string, message: string) => void;
export function reporter(diagnostics: ExplorerDiagnostic[], source: ExplorerDiagnostic["source"]): Report {
  return (code, path, message) => diagnostics.push({
    code, path, message, source,
    severity: source === "presentation" || code === "link-blocked" ? "warning" : "error",
  });
}
