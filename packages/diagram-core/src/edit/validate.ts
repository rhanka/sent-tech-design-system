import type { EditDiagnostic, PlanContext, CandidateState } from "./index.js";
import { validateState, type Diagnostic } from "../index.js";
import { verifyProject } from "./heads.js";
import { ensure } from "./batch.js";

export type Validator = (candidate: CandidateState, context: PlanContext) => readonly EditDiagnostic[];

export function diagnostic(d: Diagnostic, opIndex: number | null): EditDiagnostic {
  return { ...d, refs: d.refs ?? [], opIndex, recovery: "Correct the highlighted values and review again." };
}
export function validateCandidate(candidate: CandidateState, context: PlanContext) {
  verifyProject(candidate.next);
  const { options } = context;
  const issues = validateState(candidate.next.model, options.validation).map((d) => diagnostic(d, null));
  for (const check of [options.validate, options.extension?.validate]) {
    if (check) issues.push(...check(candidate, context));
  }
  ensure(issues.length <= 256, "validation-limit");
  return issues;
}
