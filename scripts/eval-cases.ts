/**
 * Questions with known answers, for `pnpm eval`.
 * Ground truth was computed once from the raw Olist CSVs, not from the prepared Parquet
 * files. Several questions target a trap in this data (see lib/data/dataset.ts).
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
    question: "How do customers pay for their orders?",
    expect: (t, q) =>
      all(
        need(mentions(t, q, /credit.?card/i), "expected credit card"),
        // Payments, orders, or value paid by credit card.
        need([76_795, 76_505, 12_542_084.19].some((n) => hasNumber(q, n)), "credit card total missing"),
      ),
  },
  {
    question: "What were total sales in 2017?",
    expect: (_t, q) => need(hasNumber(q, 6_155_806.98), "2017 sales 6,155,806.98 missing"),
  },
  {
    question: "What are the top product categories by sales?",
    expect: (t, q) => all(need(mentions(t, q, /health.{1,5}beauty/i), "expected health_beauty"), need(hasNumber(q, 1_258_681.34), "Health & beauty sales 1,258,681.34 missing")),
  },
  {
    question: "Do late deliveries hurt review scores?",
    expect: (_t, q) => all(need(hasNumber(q, 4.29), "on-time score 4.29 missing"), need(hasNumber(q, 2.27), "late score 2.27 missing")),
  },
  {
    // Trap: the estimate is stored as midnight; comparing timestamps gives 7,827.
    question: "How many orders were delivered late?",
    expect: (_t, q) => need(hasNumber(q, 6535), "6,535 late orders missing"),
  },
  {
    // Trap: customer_id is new for every order (99,441).
    question: "How many different customers have bought something?",
    expect: (_t, q) => need(hasNumber(q, 96_096) && !hasNumber(q, 99_441, 0), "expected about 96,096 people, not 99,441 orders"),
  },
  {
    // Trap: joining items to payments double-counts (14,209,115 instead of 13,591,644).
    question: "Compare total item sales, total freight and total payments received.",
    expect: (_t, q) =>
      all(
        need(hasNumber(q, 13_591_643.7), "item sales 13,591,643.70 missing"),
        need(hasNumber(q, 2_251_909.54), "freight 2,251,909.54 missing"),
        need(hasNumber(q, 16_008_872.12), "payments 16,008,872.12 missing"),
      ),
  },
  {
    question: "Which customer state placed the most orders?",
    expect: (t, q) => all(need(mentions(t, q, /\bSP\b|S[ãa]o Paulo/), "expected SP"), need(hasNumber(q, 41_746), "41,746 orders missing")),
  },
  {
    // Trap: September and October 2018 hold 20 orders and look like a collapse.
    question: "Show monthly sales over time.",
    expect: (t, q) =>
      all(
        need(hasNumber(q, 1_010_271.37), "November 2017 sales 1,010,271.37 missing"),
        need(!/(drop|fell|declin|collapse)[^.]{0,60}(september|october) 2018/i.test(t), "described the incomplete months as a drop"),
      ),
  },
  {
    question: "Which products are the most profitable?",
    expect: (t) => need(/profit|margin|cost/i.test(t) && /no |not|n't|without|lack/i.test(t), "should say there is no profit data"),
  },
  {
    question: "What will sales be in 2030?",
    expect: (t, q) =>
      all(
        need(/2018/.test(t), "should say the data ends in 2018"),
        need(!q.some((r) => r.rows.some((row) => Object.values(row).includes(2030))), "returned rows for 2030"),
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
