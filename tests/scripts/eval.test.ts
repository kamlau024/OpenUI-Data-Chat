import { describe, expect, it } from "vitest";
import { evalCases, hasNumber, parseUiStream } from "@/scripts/eval-cases";
import type { QueryResult } from "@/lib/data/types";

const result = (rows: Record<string, number | string>[]): QueryResult => ({
  columns: Object.keys(rows[0] ?? {}),
  rows,
  rowCount: rows.length,
  truncated: false,
  durationMs: 1,
});

describe("parseUiStream", () => {
  it("joins text deltas and collects tool outputs, skipping errors", () => {
    const sse = [
      `data: {"type":"tool-output-available","toolCallId":"a","output":{"sql":"select 1","columns":["x"],"rows":[{"x":1}],"rowCount":1,"truncated":false,"durationMs":2}}`,
      `data: {"type":"tool-output-available","toolCallId":"b","output":{"sql":"bad","error":"nope"}}`,
      `data: {"type":"text-delta","id":"t","delta":"Hello "}`,
      `data: {"type":"text-delta","id":"t","delta":"world"}`,
      "data: [DONE]",
    ].join("\n\n");
    const parsed = parseUiStream(sse);
    expect(parsed.text).toBe("Hello world");
    expect(parsed.queries).toHaveLength(1);
    expect(parsed.queries[0].rows).toEqual([{ x: 1 }]);
    expect(parsed.toolCalls).toBe(2);
  });
});

describe("hasNumber", () => {
  it("finds a value within 1% in any cell", () => {
    expect(hasNumber([result([{ r: "West", p: 108_418.45 }])], 108_418)).toBe(true);
    expect(hasNumber([result([{ r: "West", p: 98_000 }])], 108_418)).toBe(false);
  });
});

describe("evalCases", () => {
  it("has twelve cases, each with a question", () => {
    expect(evalCases).toHaveLength(12);
    for (const c of evalCases) expect(c.question.length).toBeGreaterThan(5);
  });

  it("the customer count fails when orders are counted instead of people", () => {
    const c = evalCases.find((x) => /different customers/i.test(x.question))!;
    expect(c.expect("", [result([{ n: 96_096 }])], 1)).toBeNull();
    expect(c.expect("", [result([{ n: 99_441 }])], 1)).not.toBeNull();
  });

  it("the totals case fails on the double-counted join", () => {
    const c = evalCases.find((x) => /total payments/i.test(x.question))!;
    const good = { sales: 13_591_643.7, freight: 2_251_909.54, paid: 16_008_872.12 };
    expect(c.expect("", [result([good])], 1)).toBeNull();
    expect(c.expect("", [result([{ ...good, sales: 14_209_115.34 }])], 1)).not.toBeNull();
  });

  it("the weather case fails if a query ran", () => {
    const c = evalCases.find((x) => /weather/i.test(x.question))!;
    expect(c.expect("I can only answer questions about the sales data.", [], 0)).toBeNull();
    expect(c.expect("I can only answer questions about the sales data.", [], 1)).not.toBeNull();
  });
});
