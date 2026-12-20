import { describe, expect, it } from "vitest";
import type { RunQueryOutput } from "@/lib/ai/run-query-tool";
import { buildRecord } from "@/lib/observability/record";

const ok = (rows: Record<string, string | number>[], sql = "SELECT 1"): RunQueryOutput => ({
  sql, columns: Object.keys(rows[0] ?? {}), rows, rowCount: rows.length, truncated: false, durationMs: 3,
});
const base = { answer: "fine", outputs: [], outcome: "completed" as const };

describe("buildRecord", () => {
  it("records why an answer was redone, and nothing when it wasn't", () => {
    expect(buildRecord({ ...base, questions: ["q"], redo: ["trendRows: every value is 0"] }).metadata.redo).toEqual(["trendRows: every value is 0"]);
    expect(buildRecord({ ...base, questions: ["q"] }).metadata).not.toHaveProperty("redo");
  });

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

  it("stays fast and small when a query returns huge cells, columns or SQL", () => {
    const digits = "129.9 58 1 ".repeat(60_000);
    const wide = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`column_${i}`, "x".repeat(400)]));
    const outputs = [
      ok(Array.from({ length: 50 }, () => ({ a: digits, b: digits }))),
      ok(Array.from({ length: 50 }, () => ({ [digits]: 1 }))),
      ok(Array.from({ length: 50 }, () => wide), digits),
      { sql: digits, error: digits },
    ];
    const started = performance.now();
    const r = buildRecord({ ...base, questions: ["call +1 555 123 4567"], answer: digits, outputs });
    expect(performance.now() - started).toBeLessThan(500);
    expect(JSON.stringify(r).length).toBeLessThan(300_000);
    expect(r.metadata.queries[2]).toMatchObject({ rowCount: 50, rowsCut: true });
  });

  it("shortens a long cell and says so, without leaving part of a phone number", () => {
    for (let pad = 470; pad < 510; pad++) {
      const r = buildRecord({
        ...base,
        questions: ["call 415-555-2671 or ana@example.com"],
        outputs: [ok([{ a: `${"word ".repeat(200).slice(0, pad)} 415 555 2671 ana@example.com ${"more words ".repeat(50)}` }])],
      });
      const [q] = r.metadata.queries;
      const cell = "rows" in q ? String(q.rows[0].a) : "";
      expect(cell).toMatch(/…\[cut\]$/);
      expect(cell).not.toMatch(/415|example|\bana/);
    }
  });

  it("keeps ordinary results whole", () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ category: `category_${i}`, state: "SP", sales: 1258681.34 + i, orders: i, share: 0.1 }));
    const [q] = buildRecord({ ...base, questions: ["q"], outputs: [ok(rows)] }).metadata.queries;
    expect(q).toMatchObject({ rows, rowsCut: false });
  });
});
