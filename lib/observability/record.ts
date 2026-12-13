import type { RunQueryOutput } from "@/lib/ai/run-query-tool";
import { config } from "@/lib/config";
import type { JsonCell } from "@/lib/data/types";
import { createMasker } from "./mask";

/** How the answer ended: it finished, the visitor stopped it, or it broke. */
export type Outcome = "completed" | "stopped" | "failed";

export type RecordedQuery =
  | { sql: string; rowCount: number; rows: Record<string, JsonCell>[]; rowsCut: boolean }
  | { sql: string; error: string };

/** Everything kept about one answer, with contact details already masked. */
export type AnswerRecord = {
  input: { question: string; earlierQuestions: string[] };
  output: string;
  metadata: { outcome: Outcome; /** Ran out of room before it finished. */ cutOff: boolean; queries: RecordedQuery[] };
};

export function buildRecord(args: {
  questions: string[];
  answer: string;
  outputs: RunQueryOutput[];
  outcome: Outcome;
  cutOff?: boolean;
}): AnswerRecord {
  const { question, echo, echoNumber } = createMasker(args.questions);
  const asked = args.questions.map(question);

  const maskCell = (v: JsonCell) => (typeof v === "string" ? echo(v) : typeof v === "number" ? echoNumber(v) : v);
  const maskRow = (row: Record<string, JsonCell>) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [echo(k), maskCell(v)]));

  const queries = args.outputs.map((o): RecordedQuery => {
    if ("error" in o) return { sql: echo(o.sql), error: echo(o.error) };
    return {
      sql: echo(o.sql),
      rowCount: o.rowCount,
      rows: o.rows.slice(0, config.RECORD_MAX_ROWS).map(maskRow),
      rowsCut: o.truncated || o.rows.length > config.RECORD_MAX_ROWS,
    };
  });

  return {
    input: { question: asked.at(-1) ?? "", earlierQuestions: asked.slice(0, -1).slice(-config.RECORD_EARLIER_QUESTIONS) },
    output: echo(args.answer),
    metadata: { outcome: args.outcome, cutOff: args.cutOff ?? false, queries },
  };
}
