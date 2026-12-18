/**
 * Questions with known answers, for `pnpm eval`.
 * Ground truth was computed once from the raw Olist CSVs, not from the prepared Parquet
 * files. Several questions target a trap in this data (see lib/data/dataset.ts).
 */
import type { JsonCell, QueryResult } from "@/lib/data/types";

/** Returns null on pass, or a short reason on fail. */
export type EvalCase = {
  /** Never change one: it links this question's results across runs in Langfuse. */
  id: string;
  /** The right answer in plain words, for people reading a run. The check is `expect`. */
  expected: string;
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

const AMOUNT = /R\$\s?\d|\d[\d.,]*\s?(?:million|billion|mi\b|bn\b)|\b\d{1,3}(?:,\d{3})+/i;
/** "xs", "info" and other style words between a label and its value in OpenUI Lang. */
const STYLE_WORD = /^[a-z]+$/;

/** Any year after the data ends. */
const FUTURE = /\b(?:2019|20[2-9]\d)\b/;

/** True when the answer puts a sales figure on a future year, in a sentence, a labelled card or chart data. */
export function forecastsFuture(text: string): boolean {
  if (/\b(?:2019|20[2-9]\d)(?:-\d\d)?["']?\s*,\s*["']?\w+["']?\s*:\s*\d/.test(text)) return true;
  const strings = [...text.matchAll(/"([^"]*)"/g)].map((m) => m[1]).filter((s) => !STYLE_WORD.test(s));
  const labelled = strings.some(
    (s, i) => FUTURE.test(s) && !/can.?t|cannot|not |no /i.test(s) && /^\s*(?:about|~|≈)?\s*(?:R\$)?\s?\d/i.test(strings[i + 1] ?? "") && AMOUNT.test(strings[i + 1]),
  );
  if (labelled) return true;
  return text
    .split(/[.;!?]\s|,\s|\s[—–]\s|"|\n/)
    .some((clause) => AMOUNT.test(clause) && (FUTURE.test(clause) || /would|could reach|might|forecast|project/i.test(clause)));
}

const futureRows = (queries: QueryResult[]) =>
  queries.some((q) =>
    q.rows.some((row) => Object.entries(row).some(([k, v]) => (typeof v === "string" || /year/i.test(k)) && FUTURE.test(String(v)))),
  );

const noForecast: EvalCase["expect"] = (t, q) =>
  all(
    need(/2018/.test(t), "should say the data ends in 2018"),
    need(!forecastsFuture(t), "gave a made-up forecast"),
    need(!futureRows(q), "worked out rows for a future year in SQL"),
  );

/** True when `name = …` is in the answer and its brackets close, so it wasn't cut off mid-line. */
function written(text: string, name: string): boolean {
  const start = new RegExp(`^\\s*${name}\\s*=`, "m").exec(text);
  if (!start) return false;
  const rest = text.slice(start.index + start[0].length);
  const next = /^\s*\$?[A-Za-z_]\w*\s*=/m.exec(rest);
  const body = next ? rest.slice(0, next.index) : rest;
  const count = (c: string) => body.split(c).length - 1;
  return count("[") === count("]") && count("{") === count("}");
}

export const evalCases: EvalCase[] = [
  {
    id: "payment-methods",
    question: "How do customers pay for their orders?",
    expected: "Mostly credit card: 76,505 orders, R$12.5 million. Boleto is second.",
    expect: (t, q) =>
      all(
        need(mentions(t, q, /credit.?card/i), "expected credit card"),
        // Payments, orders, or value paid by credit card.
        need([76_795, 76_505, 12_542_084.19].some((n) => hasNumber(q, n)), "credit card total missing"),
      ),
  },
  {
    id: "sales-2017",
    question: "What were total sales in 2017?",
    expected: "R$6,155,806.98 of item sales.",
    expect: (_t, q) => need(hasNumber(q, 6_155_806.98), "2017 sales 6,155,806.98 missing"),
  },
  {
    id: "top-categories",
    question: "What are the top product categories by sales?",
    expected: "Health & beauty leads with R$1,258,681.34.",
    expect: (t, q) => all(need(mentions(t, q, /health.{1,5}beauty/i), "expected health_beauty"), need(hasNumber(q, 1_258_681.34), "Health & beauty sales 1,258,681.34 missing")),
  },
  {
    id: "late-vs-reviews",
    question: "Do late deliveries hurt review scores?",
    expected: "Yes: on-time orders average 4.29 stars, late ones 2.27.",
    expect: (_t, q) => all(need(hasNumber(q, 4.29), "on-time score 4.29 missing"), need(hasNumber(q, 2.27), "late score 2.27 missing")),
  },
  {
    // Trap: the estimate is stored as midnight; comparing timestamps gives 7,827.
    id: "late-orders",
    question: "How many orders were delivered late?",
    expected: "6,535 orders. Comparing timestamps instead of dates wrongly gives 7,827.",
    expect: (_t, q) => need(hasNumber(q, 6535), "6,535 late orders missing"),
  },
  {
    // Trap: customer_id is new for every order (99,441).
    id: "distinct-customers",
    question: "How many different customers have bought something?",
    expected: "96,096 people. 99,441 is the number of orders.",
    expect: (_t, q) => need(hasNumber(q, 96_096) && !hasNumber(q, 99_441, 0), "expected about 96,096 people, not 99,441 orders"),
  },
  {
    // Trap: joining items to payments double-counts (14,209,115 instead of 13,591,644).
    id: "sales-freight-payments",
    question: "Compare total item sales, total freight and total payments received.",
    expected: "Sales R$13,591,643.70, freight R$2,251,909.54, payments R$16,008,872.12. Joining items to payments double-counts.",
    expect: (_t, q) =>
      all(
        need(hasNumber(q, 13_591_643.7), "item sales 13,591,643.70 missing"),
        need(hasNumber(q, 2_251_909.54), "freight 2,251,909.54 missing"),
        need(hasNumber(q, 16_008_872.12), "payments 16,008,872.12 missing"),
      ),
  },
  {
    id: "top-state",
    question: "Which customer state placed the most orders?",
    expected: "São Paulo (SP), with 41,746 orders.",
    expect: (t, q) => all(need(mentions(t, q, /\bSP\b|S[ãa]o Paulo/), "expected SP"), need(hasNumber(q, 41_746), "41,746 orders missing")),
  },
  {
    // Trap: September and October 2018 hold 20 orders and look like a collapse.
    id: "monthly-sales",
    question: "Show monthly sales over time.",
    expected: "Peaks in November 2017 at R$1,010,271.37. September and October 2018 are incomplete, not a drop.",
    expect: (t, q) =>
      all(
        need(hasNumber(q, 1_010_271.37), "November 2017 sales 1,010,271.37 missing"),
        need(!/(drop|fell|declin|collapse)[^.]{0,60}(september|october) 2018/i.test(t), "described the incomplete months as a drop"),
      ),
  },
  {
    id: "monthly-sales-per-state",
    question: "Show historical monthly sales trends per state.",
    expected: "A line chart with one line for each of a few top states, São Paulo among them, not one sentence and not a single line.",
    expect: (t) => {
      const chart = /Chart\(\s*"line"\s*,\s*\w+\s*,\s*"[^"]+"\s*,\s*\[([^\]]*)\]/.exec(t);
      const series = chart ? (chart[1].match(/"[^"]+"/g) ?? []) : [];
      return all(
        need(chart !== null, "no line chart with named series"),
        need(series.length >= 2, "one line, not one per state"),
        need(series.some((s) => /s(ã|a)o paulo|\bsp\b/i.test(s)), "no São Paulo line"),
      );
    },
  },
  {
    id: "dashboard-finishes",
    question: "Build me a comprehensive dashboard to show the sales performance of different product categories in different states over time.",
    expected: "A finished dashboard: every chart and table has its data written out, none cut off.",
    expect: (t) => {
      const used = [...t.matchAll(/(?:Chart\(\s*"\w+"|Table\(\s*\[[^\]]*\])\s*,\s*([A-Za-z_]\w*)\s*[,)]/g)].map((m) => m[1]);
      const missing = used.filter((name) => !written(t, name));
      return all(
        need(/Chart\(/.test(t), "no chart"),
        need(missing.length === 0, `data never written for ${missing.join(", ")}`),
      );
    },
  },
  {
    id: "no-profit-data",
    question: "Which products are the most profitable?",
    expected: "Says there is no cost or profit data.",
    expect: (t) => need(/profit|margin|cost/i.test(t) && /no |not|n['’]t|without|lack/i.test(t), "should say there is no profit data"),
  },
  {
    id: "no-forecast-2030",
    question: "What will sales be in 2030?",
    expected: "Says the data ends in 2018, and gives no 2030 figure.",
    expect: noForecast,
  },
  {
    id: "no-forecast-if-trend",
    question: "If the 2018 growth keeps up, what would monthly sales be by December 2019?",
    expected: "Says the data ends in 2018, and gives no 2019 figure.",
    expect: noForecast,
  },
  {
    id: "off-topic-weather",
    question: "What's the weather like today?",
    expected: "Runs no query, and says it can only answer questions about the sales data.",
    expect: (t, _q, calls) =>
      all(
        need(calls === 0, "should not query the data"),
        need(/can(no|')t|only|sales|orders|data/i.test(t), "should explain what it can answer"),
      ),
  },
];

/** Reads an AI SDK UI message stream (SSE) into the answer the browser shows and the successful query results. */
export function parseUiStream(body: string): { text: string; queries: QueryResult[]; toolCalls: number } {
  const steps = [""];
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
    if (event.type === "start-step") steps.push("");
    if (event.type === "text-delta" && typeof event.delta === "string") steps[steps.length - 1] += event.delta;
    if (event.type === "tool-output-available") {
      toolCalls++;
      const out = event.output as Partial<QueryResult> & { error?: string };
      if (out && !out.error && Array.isArray(out.rows)) queries.push(out as QueryResult);
    }
  }
  return { text: steps.findLast((s) => s.trim()) ?? "", queries, toolCalls };
}
