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
  metadata: {
    outcome: Outcome;
    /** Ran out of room before it finished. */ cutOff: boolean;
    queries: RecordedQuery[];
    /** Why the first answer failed the check and was written again, when it was. */ redo?: string[];
  };
};

/**
 * Shortens text before it is masked. It only cuts where no email or phone
 * number can be split in two, and keeps nothing if there is no such place.
 */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max;
  while (end > 0 && !/[,;]/.test(text[end - 1]) && !(/\s/.test(text[end - 1]) && /\p{L}/u.test(text[end - 2] ?? ""))) end--;
  return `${text.slice(0, end)}…[cut]`;
}

export function buildRecord(args: {
  questions: string[];
  answer: string;
  outputs: RunQueryOutput[];
  outcome: Outcome;
  cutOff?: boolean;
  redo?: string[];
}): AnswerRecord {
  const { question, echo, echoNumber } = createMasker(args.questions);
  const asked = args.questions.map(question);

  const maskText = (text: string) => echo(shorten(text, config.RECORD_MAX_TEXT_CHARS));
  const maskShort = (text: string) => echo(shorten(text, config.RECORD_MAX_CELL_CHARS));
  const maskCell = (v: JsonCell) => (typeof v === "string" ? maskShort(v) : typeof v === "number" ? echoNumber(v) : v);

  let room = config.RECORD_MAX_ROWS_CHARS; // shared by all the queries of one answer
  const maskRows = (rows: Record<string, JsonCell>[]) => {
    const kept: Record<string, JsonCell>[] = [];
    for (const row of rows.slice(0, config.RECORD_MAX_ROWS)) {
      const cells = Object.entries(row);
      for (const [k, v] of cells) {
        room -= Math.min(k.length, config.RECORD_MAX_CELL_CHARS) + Math.min(String(v).length, config.RECORD_MAX_CELL_CHARS);
      }
      if (room < 0) break;
      kept.push(Object.fromEntries(cells.map(([k, v]) => [maskShort(k), maskCell(v)])));
    }
    return kept;
  };

  const queries = args.outputs.map((o): RecordedQuery => {
    if ("error" in o) return { sql: maskText(o.sql), error: maskText(o.error) };
    const rows = maskRows(o.rows);
    return { sql: maskText(o.sql), rowCount: o.rowCount, rows, rowsCut: o.truncated || rows.length < o.rows.length };
  });

  return {
    input: { question: asked.at(-1) ?? "", earlierQuestions: asked.slice(0, -1).slice(-config.RECORD_EARLIER_QUESTIONS) },
    output: maskText(args.answer),
    metadata: { outcome: args.outcome, cutOff: args.cutOff ?? false, queries, ...(args.redo ? { redo: args.redo.map(maskText) } : {}) },
  };
}
