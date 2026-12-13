import { describe, expect, it } from "vitest";
import type { AnswerRecord, Outcome, RecordedQuery } from "@/lib/observability/record";
import { autoScores } from "@/lib/observability/scores";

const GOOD = 'root = Col([a])\na = Text("hi")';
const worked: RecordedQuery = { sql: "SELECT 1", rowCount: 1, rows: [{ n: 1 }], rowsCut: false };
const broke: RecordedQuery = { sql: "SELECT x", error: "no column x" };

const record = (output: string, queries: RecordedQuery[] = [], outcome: Outcome = "completed"): AnswerRecord => ({
  input: { question: "q", earlierQuestions: [] },
  output,
  metadata: { outcome, queries },
});
const values = (r: AnswerRecord) => Object.fromEntries(autoScores(r).map((s) => [s.name, s.value]));

describe("autoScores", () => {
  it("passes a finished answer with a working query and valid charts", () => {
    expect(values(record(GOOD, [worked]))).toEqual({ answered: 1, query_ok: 1, renders: 1 });
  });

  it("skips query_ok when no query ran", () => {
    expect(values(record(GOOD))).toEqual({ answered: 1, renders: 1 });
  });

  it("judges the last query, so a corrected mistake is fine", () => {
    expect(values(record(GOOD, [broke, worked])).query_ok).toBe(1);
    const bad = autoScores(record(GOOD, [worked, broke])).find((s) => s.name === "query_ok");
    expect(bad).toMatchObject({ value: 0, comment: "no column x" });
  });

  it.each([
    ["an unknown component", 'root = Col([a])\na = Nope("x")'],
    ["plain text instead of OpenUI", "hello there"],
    ["a missing part", "root = Col([b])"],
  ])("fails renders for %s, with a reason", (_name, output) => {
    const renders = autoScores(record(output)).find((s) => s.name === "renders");
    expect(renders?.value).toBe(0);
    expect(renders?.comment).toBeTruthy();
  });

  it("ignores a bad optional setting, which the browser drops while still drawing the chart", () => {
    const chart = (args: string) => `root = Col([x])\nd = [{"c":"a","s":1}]\nx = Chart(${args})`;
    expect(values(record(chart('"bar", d, "c", ["s"], "number", 320'))).renders).toBe(1);
    expect(values(record(chart('"pizza", d, "c", ["s"]'))).renders).toBe(0);
    expect(values(record(chart('"bar"'))).renders).toBe(0);
  });

  it("fails answered when the answer is empty, and doesn't score renders", () => {
    expect(values(record("  ", [worked]))).toEqual({ answered: 0, query_ok: 1 });
  });

  it("doesn't score a stopped answer, and only marks a broken one unanswered", () => {
    expect(autoScores(record(GOOD, [worked], "stopped"))).toEqual([]);
    expect(values(record(GOOD, [worked], "failed"))).toEqual({ answered: 0 });
  });
});
