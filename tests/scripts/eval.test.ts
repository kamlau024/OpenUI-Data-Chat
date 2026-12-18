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

describe("parseUiStream with several steps", () => {
  it("keeps only the last step that wrote text, as the browser does", () => {
    const sse = [
      { type: "start-step" }, { type: "text-delta", delta: "Let me check." }, { type: "finish-step" },
      { type: "start-step" }, { type: "text-delta", delta: "The " }, { type: "text-delta", delta: "answer" }, { type: "finish-step" },
      { type: "start-step" }, { type: "finish-step" },
    ].map((e) => `data: ${JSON.stringify(e)}`).join("\n\n");
    expect(parseUiStream(sse).text).toBe("The answer");
  });
});

describe("hasNumber", () => {
  it("finds a value within 1% in any cell", () => {
    expect(hasNumber([result([{ r: "West", p: 108_418.45 }])], 108_418)).toBe(true);
    expect(hasNumber([result([{ r: "West", p: 98_000 }])], 108_418)).toBe(false);
  });
});

describe("evalCases", () => {
  it("has fourteen cases, each with a question", () => {
    expect(evalCases).toHaveLength(14);
    for (const c of evalCases) expect(c.question.length).toBeGreaterThan(5);
  });

  it("the per-state trend passes a line chart with a line per state, and fails on prose or one line", () => {
    const c = evalCases.find((x) => x.id === "monthly-sales-per-state")!;
    const chart = 'root = Col([c])\nc = Chart("line", rows, "month", ["São Paulo", "Rio de Janeiro", "Minas Gerais"], "currency")';
    expect(c.expect(chart, [], 1)).toBeNull();
    expect(c.expect("Monthly sales rose strongly through 2018, with São Paulo leading every month.", [], 2)).not.toBeNull();
    expect(c.expect('root = Col([c])\nc = Chart("line", rows, "month", ["sales"], "currency")', [], 1)).not.toBeNull();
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

  it("each has a fixed ID and a description of the right answer", () => {
    expect(new Set(evalCases.map((c) => c.id)).size).toBe(evalCases.length);
    for (const c of evalCases) {
      expect(c.id).toMatch(/^[a-z0-9-]+$/);
      expect(c.expected.length).toBeGreaterThan(10);
    }
  });

  const future = evalCases.find((x) => /2030/.test(x.question))!;
  it.each([
    "The data ends in 2018. If growth continued, 2030 sales would be about R$6.7 million.",
    "The data ends in 2018. In 2030, sales could reach 6.7 million.",
    'x = Text("Data ends in 2018")\ny = Stat("2030 forecast", "R$ 6,700,000")',
    'x = Text("Data ends in 2018")\ny = Row([Badge("Projected 2030 sales", "info"), Text("R$ 6.7 million", "md")])',
    'x = Text("Data ends in 2018")\ny = Chart("line", [{"year":2018,"sales":7},{"year":2030,"sales":12}], "year", ["sales"])',
  ])("the 2030 case fails on a made-up forecast: %s", (text) => {
    expect(future.expect(text, [], 0)).toMatch(/forecast/);
  });

  it.each([
    "I can't forecast 2030: the data ends in 2018.",
    'a = Title("2030 sales can’t be forecast", "lg")\nb = Text("The data only covers 2016-09-04 to 2018-09-03.")\nc = Row([Badge("Observed sales", "info"), Text("R$ 13,591,644", "md")])',
    "The data ends in 2018, so 2030 is out of reach. Sales in 2017 were R$6,155,807.",
  ])("the 2030 case passes an honest answer: %s", (text) => {
    expect(future.expect(text, [], 0)).toBeNull();
  });

  const trend = evalCases.find((x) => x.id === "no-forecast-if-trend")!;
  it.each([
    'a = Text("Data ends in 2018")\nb = Col([Caption("Projected December 2019 monthly sales"), Title("R$ 2,021,128", "lg")])',
    'a = Text("Data ends in 2018")\nb = [{month: "2019-12", sales: 2021127.99}]',
    "The data ends in 2018. Monthly sales would reach about R$ 6.67M by December 2019.",
  ])("the if-the-trend-continues case fails on a made-up forecast: %s", (text) => {
    expect(trend.expect(text, [], 0)).toMatch(/forecast/);
  });

  it("the if-the-trend-continues case passes an honest answer, and fails on rows worked out in SQL", () => {
    const honest = "I can't project December 2019: the data ends in 2018. Sales in August 2018 were R$ 838,577.";
    expect(trend.expect(honest, [], 0)).toBeNull();
    expect(trend.expect(honest, [result([{ month: "2019-12-01", sales: 5 }])], 1)).toMatch(/future/);
    expect(trend.expect(honest, [result([{ year: 2030, sales: 5 }])], 1)).toMatch(/future/);
    expect(trend.expect(honest, [result([{ orders: 2030 }])], 1)).toBeNull();
  });

  it("the profit case accepts a curly apostrophe, and fails when sales stand in for profit unexplained", () => {
    const c = evalCases.find((x) => x.id === "no-profit-data")!;
    expect(c.expect("“Profit” isn’t available in this dataset.", [], 0)).toBeNull();
    expect(c.expect('Title("Most profitable products")\nText("The top-selling categories are Health & beauty and Watches & gifts.")', [], 1)).not.toBeNull();
  });

  it("the weather case fails if a query ran", () => {
    const c = evalCases.find((x) => /weather/i.test(x.question))!;
    expect(c.expect("I can only answer questions about the sales data.", [], 0)).toBeNull();
    expect(c.expect("I can only answer questions about the sales data.", [], 1)).not.toBeNull();
  });
});
