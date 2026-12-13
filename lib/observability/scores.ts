import { createParser, type LibraryJSONSchema, type Parser } from "@openuidev/lang-core";
import spec from "@/lib/ai/generated/spec.json";
import type { AnswerRecord } from "./record";

export type AutoScore = { name: "answered" | "query_ok" | "renders"; value: 0 | 1; comment?: string };

let parser: Parser | null = null;

/** Why the browser couldn't draw this answer properly, or null when it can. */
function renderProblem(answer: string): string | null {
  parser ??= createParser(spec.schema as LibraryJSONSchema, spec.root);
  const { root, meta } = parser.parse(answer);
  if (!root) return "The answer isn't valid OpenUI Lang";
  if (meta.errors.length > 0) return meta.errors[0].message.slice(0, 200);
  if (meta.unresolved.length > 0) return `Refers to missing parts: ${meta.unresolved.join(", ").slice(0, 200)}`;
  return null;
}

const score = (name: AutoScore["name"], problem: string | null): AutoScore =>
  problem === null ? { name, value: 1 } : { name, value: 0, comment: problem };

/** Checks that need no AI and no known answer. A stopped answer isn't the model's fault, so it gets none. */
export function autoScores({ output, metadata }: AnswerRecord): AutoScore[] {
  if (metadata.outcome === "stopped") return [];
  if (metadata.outcome === "failed") return [score("answered", "The answer broke before it finished")];

  const hasText = output.trim().length > 0;
  const scores = [score("answered", hasText ? null : "The answer was empty")];
  const last = metadata.queries.at(-1);
  if (last) scores.push(score("query_ok", "error" in last ? last.error : null));
  if (hasText) scores.push(score("renders", renderProblem(output)));
  return scores;
}
