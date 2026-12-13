import { createParser, type LibraryJSONSchema, type Parser, type ValidationError } from "@openuidev/lang-core";
import spec from "@/lib/ai/generated/spec.json";
import type { AnswerRecord } from "./record";

export type AutoScore = { name: "answered" | "query_ok" | "renders"; value: 0 | 1; comment?: string };

let parser: Parser | null = null;

const definitions = spec.schema.$defs as Record<string, { required?: string[] }>;

/** A bad optional setting is dropped and the rest still draws; a bad required one removes the whole part. */
function isHarmless(error: ValidationError): boolean {
  if (error.code === "excess-args") return true;
  const prop = error.path.split("/")[1];
  return error.code === "type-mismatch" && Boolean(prop) && !definitions[error.component]?.required?.includes(prop);
}

/** Why the browser couldn't draw this answer properly, or null when it can. */
function renderProblem(answer: string): string | null {
  parser ??= createParser(spec.schema as unknown as LibraryJSONSchema, spec.root);
  const { root, meta } = parser.parse(answer);
  if (!root) return "The answer isn't valid OpenUI Lang";
  const broken = meta.errors.find((e) => !isHarmless(e));
  if (broken) return broken.message.slice(0, 200);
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
