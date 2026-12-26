/** Decision severity, from halted (red) to blocking (orange) to awaiting (yellow). */
export type AgentRowDecision = "halted" | "blocking" | "awaiting";

/**
 * Bubble the most severe child decision up to a folded parent.
 * Red wins over orange, then yellow. No decision yields null.
 */
export function mostSevereDecision(
  values: ReadonlyArray<AgentRowDecision | null | undefined>,
): AgentRowDecision | null {
  if (values.includes("halted")) return "halted";
  if (values.includes("blocking")) return "blocking";
  if (values.includes("awaiting")) return "awaiting";
  return null;
}
