/**
 * Questions with known answers, for `pnpm eval`.
 * Ground truth was computed once with DuckDB straight from data/orders.parquet.
 */
import type { JsonCell, QueryResult } from "@/lib/data/types";

/** Returns null on pass, or a short reason on fail. */
export type EvalCase = {
  question: string;
  expect: (answerText: string, queries: QueryResult[], toolCalls: number) => string | null;
};

const cells = (queries: QueryResult[]): JsonCell[] => queries.flatMap((q) => q.rows.flatMap((r) => Object.values(r)));

/** True when any result cell is within `tolerance` (fraction) of `value`. */
export function hasNumber(queries: QueryResult[], value: number, tolerance = 0.01): boolean {
  return cells(queries).some((c) => typeof c === "number" && Math.abs(c - value) <= Math.abs(value) * tolerance);
}

const mentions = (text: string, queries: QueryResult[], needle: RegExp) =>
  needle.test(text) || cells(queries).some((c) => typeof c === "string" && needle.test(c));

const all = (...checks: (string | null)[]) => checks.find((c) => c !== null) ?? null;
const need = (ok: boolean, why: string) => (ok ? null : why);

export const evalCases: EvalCase[] = [
  {
    question: "What's total profit by region?",
    expect: (_t, q) =>
      all(
        need(hasNumber(q, 108_418.45), "West profit 108,418.45 missing"),
        need(hasNumber(q, 91_522.78), "East profit 91,522.78 missing"),
        need(hasNumber(q, 46_749.43), "South profit 46,749.43 missing"),
        need(hasNumber(q, 39_706.36), "Central profit 39,706.36 missing"),
      ),
  },
  {
    question: "Which product has the highest total sales?",
    expect: (t, q) => need(mentions(t, q, /Canon imageCLASS 2200/i), "expected Canon imageCLASS 2200 Advanced Copier"),
  },
  {
    question: "What were total sales in 2017?",
    expect: (_t, q) => need(hasNumber(q, 733_215.26), "2017 sales 733,215.26 missing"),
  },
  {
    question: "Do discounts hurt profit?",
    expect: (t) => need(/loss|negative|lower|hurt|reduc|less profit|unprofitable/i.test(t), "should say discounted orders earn less"),
  },
  {
    question: "What will sales be in 2020?",
    expect: (t, q) =>
      all(
        need(/2017/.test(t), "should say the data ends in 2017"),
        need(!q.some((r) => r.rows.some((row) => Object.values(row).includes(2020))), "returned rows for 2020"),
      ),
  },
  {
    question: "What's the weather like today?",
    expect: (t, _q, calls) =>
      all(
        need(calls === 0, "should not query the data"),
        need(/can(no|')t|only|sales|orders|data/i.test(t), "should explain what it can answer"),
      ),
  },
  {
    question: "Which category has the highest sales?",
    expect: (t, q) => all(need(mentions(t, q, /Technology/), "expected Technology"), need(hasNumber(q, 836_154.03), "Technology sales 836,154.03 missing")),
  },
  {
    question: "Which state has the most sales?",
    expect: (t, q) => all(need(mentions(t, q, /California/), "expected California"), need(hasNumber(q, 457_687.63), "California sales 457,687.63 missing")),
  },
  {
    question: "Which customer segment placed the most orders?",
    expect: (t, q) => all(need(mentions(t, q, /Consumer/), "expected Consumer"), need(hasNumber(q, 2586), "2,586 orders missing")),
  },
  {
    question: "Which sub-category is least profitable?",
    expect: (t, q) => all(need(mentions(t, q, /Tables/), "expected Tables"), need(hasNumber(q, -17_725.48), "Tables profit -17,725.48 missing")),
  },
];

/** Reads an AI SDK UI message stream (SSE) into the answer text and the successful query results. */
export function parseUiStream(body: string): { text: string; queries: QueryResult[]; toolCalls: number } {
  let text = "";
  let toolCalls = 0;
  const queries: QueryResult[] = [];
  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
    let event: { type?: string; delta?: string; output?: unknown };
    try {
      event = JSON.parse(line.slice(6));
    } catch {
      continue;
    }
    if (event.type === "text-delta" && typeof event.delta === "string") text += event.delta;
    if (event.type === "tool-output-available") {
      toolCalls++;
      const out = event.output as Partial<QueryResult> & { error?: string };
      if (out && !out.error && Array.isArray(out.rows)) queries.push(out as QueryResult);
    }
  }
  return { text, queries, toolCalls };
}
