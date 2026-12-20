/** The parts of a finished step this file reads. */
type StepLike = {
  toolResults?: readonly { output?: unknown }[];
  content?: readonly { type: string }[];
};

const failedResult = (r: { output?: unknown }) =>
  typeof r.output === "object" && r.output !== null && "error" in r.output;

/** Did any query in this step fail? run_query returns { error } instead of throwing; a thrown error shows as tool-error. */
export function hasFailedQuery(step: StepLike): boolean {
  return (step.toolResults ?? []).some(failedResult) || (step.content ?? []).some((p) => p.type === "tool-error");
}

/**
 * What the next step may do.
 * - The last step writes the answer: without this the model can spend every step on queries and never reply.
 * - After a step with a failed query, the model must query again. The prompt asks it to fix and rerun a
 *   failed query, but it sometimes answered straight away instead, leaving out what that query was for.
 */
export function planStep({ stepNumber, steps }: { stepNumber: number; steps: readonly StepLike[] }, maxSteps: number) {
  if (stepNumber >= maxSteps - 1) return { toolChoice: "none" as const };
  const last = steps.at(-1);
  if (last && hasFailedQuery(last)) return { toolChoice: "required" as const };
  return undefined;
}
