import type { Id } from "./index.js";
import type { Refusal } from "./review.js";

export type EditDiagnostic = {
  opIndex: number | null;
  severity: "error" | "warning";
  code: string;
  refs: readonly Id[];
  path: string;
  message: string;
  recovery: string;
};

export function refused(
  error: unknown,
  opIndex: number | null = null,
  code = "invalid-request",
  refs: string[] = [],
): Refusal {
  const message = error instanceof Error ? error.message : String(error);
  return {
    kind: "refused",
    diagnostics: [
      {
        code: /^[a-z]+(-[a-z]+)+$/.test(message) ? message : code,
        opIndex,
        severity: "error",
        refs,
        path: opIndex === null ? "" : "ops." + opIndex,
        message,
        recovery: "Review the affected fields and submit a fresh request.",
      },
    ],
  };
}
