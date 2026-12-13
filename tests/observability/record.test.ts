import { describe, expect, it } from "vitest";
import type { RunQueryOutput } from "@/lib/ai/run-query-tool";
import { buildRecord } from "@/lib/observability/record";

const ok = (rows: Record<string, string | number>[], sql = "SELECT 1"): RunQueryOutput => ({
  sql, columns: Object.keys(rows[0] ?? {}), rows, rowCount: rows.length, truncated: false, durationMs: 3,
});
const base = { answer: "fine", outputs: [], outcome: "completed" as const };

describe("buildRecord", () => {
  it("keeps the last question and up to three earlier ones, oldest first", () => {
    const r = buildRecord({ ...base, questions: ["a", "b", "c", "d", "e"] });
    expect(r.input).toEqual({ question: "e", earlierQuestions: ["b", "c", "d"] });
    expect(r.output).toBe("fine");
    expect(r.metadata).toEqual({ outcome: "completed", cutOff: false, queries: [] });
  });

  it("cuts long results to 50 rows and says so", () => {
    const rows = Array.from({ length: 60 }, (_, n) => ({ n }));
    const [q] = buildRecord({ ...base, questions: ["q"], outputs: [ok(rows)] }).metadata.queries;
    expect(q).toMatchObject({ rowCount: 60, rowsCut: true });
    expect("rows" in q && q.rows).toHaveLength(50);
  });

  it("says the rows were cut when the query itself hit the app's row limit", () => {
    const [q] = buildRecord({ ...base, questions: ["q"], outputs: [{ ...ok([{ n: 1 }]), truncated: true }] }).metadata.queries;
    expect(q).toMatchObject({ rowsCut: true });
  });

  it("keeps a failed query's SQL and error", () => {
    const r = buildRecord({ ...base, questions: ["q"], outputs: [{ sql: "SELECT x", error: "no column x" }] });
    expect(r.metadata.queries).toEqual([{ sql: "SELECT x", error: "no column x" }]);
  });

  it("masks a phone number returned as a number, and leaves other numbers", () => {
    const r = buildRecord({ ...base, questions: ["call 4155552671"], outputs: [ok([{ n: 4155552671, total: 13591643.7 }])] });
    expect(r.metadata.queries[0]).toMatchObject({ rows: [{ n: "[phone]", total: 13591643.7 }] });
  });

  it("leaves no copy of contact details from any question", () => {
    const r = buildRecord({
      ...base,
      questions: ["I'm ana@example.com", "1", "2", "3", "call +55 11 91234-5678"],
      answer: "Hi ana@example.com at +55 11 91234-5678",
      outputs: [
        ok([{ who: "ana@example.com", "ana@example.com": 1 }], "SELECT 'ana@example.com'"),
        { sql: "SELECT '5511912345678'", error: "bad 'ana@example.com'" },
      ],
    });
    const sent = JSON.stringify(r);
    expect(sent).not.toMatch(/ana@example/);
    expect(sent).not.toMatch(/91234/);
  });
});
