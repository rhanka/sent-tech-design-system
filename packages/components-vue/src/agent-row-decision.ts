/** Decision severity carried by an agent row. `blocking` suspends the work,
 * `awaiting` expects an answer while the work can continue. */
export type AgentRowDecision = "blocking" | "awaiting";

/**
 * Bubble the most severe child decision up to a folded parent.
 * Red (`blocking`) wins over yellow (`awaiting`); no decision yields null.
 */
export function mostSevereDecision(
  values: ReadonlyArray<AgentRowDecision | null | undefined>,
): AgentRowDecision | null {
  if (values.includes("blocking")) return "blocking";
  if (values.includes("awaiting")) return "awaiting";
  return null;
}
