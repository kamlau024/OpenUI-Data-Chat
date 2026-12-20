import type { UIMessageChunk } from "ai";
import type { AnswerCheck } from "./answer-check";

/** A redo needs two steps: one to query, one to write the answer again. */
export function shouldRedo({ stepsUsed, maxSteps, check }: { stepsUsed: number; maxSteps: number; check: AnswerCheck }): boolean {
  return !check.ok && maxSteps - stepsUsed >= 2;
}

/** What the model is told when its answer failed the check. */
export function redoNote(problems: string[]): string {
  return [
    "Your answer can't be shown as it is:",
    ...problems.map((p) => `- ${p}`),
    "This data exists in the tables. Use run_query in this turn to fetch every figure the answer shows, then write the whole answer again in OpenUI Lang, with every data variable written out from the query results. Never write placeholder values.",
  ].join("\n");
}

const WITH_ID = new Set(["text-start", "text-delta", "text-end", "reasoning-start", "reasoning-delta", "reasoning-end"]);

/** Prefix text and reasoning ids, so the redo's parts never share an id with the first answer's and get appended to it. */
export function prefixIds(stream: ReadableStream<UIMessageChunk>, prefix: string): ReadableStream<UIMessageChunk> {
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        controller.enqueue(WITH_ID.has(chunk.type) ? ({ ...chunk, id: `${prefix}${(chunk as { id: string }).id}` } as UIMessageChunk) : chunk);
      },
    }),
  );
}
