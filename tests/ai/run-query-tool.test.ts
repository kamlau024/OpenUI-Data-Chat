import { describe, expect, it, vi } from "vitest";
import { executeRunQuery } from "@/lib/ai/run-query-tool";
import { DuckDbDataSource } from "@/lib/data/duckdb";
import type { DataSource } from "@/lib/data";

describe("executeRunQuery", () => {
  it("returns the result plus the SQL that ran", async () => {
    const out = await executeRunQuery(new DuckDbDataSource(), {
      sql: "SELECT payment_type, ROUND(SUM(payment_value), 2) AS paid FROM payments WHERE payment_value > 0 GROUP BY 1 ORDER BY 2 DESC",
      purpose: "payments by method",
    });
    expect("error" in out).toBe(false);
    if (!("error" in out)) {
      expect(out.rowCount).toBe(4);
      expect(out.rows[0]).toEqual({ payment_type: "credit_card", paid: 12542084.19 });
      expect(out.sql).toContain("GROUP BY");
    }
  });

  it("trims float noise from numbers so the model doesn't copy it into answers", async () => {
    const rows = [{ month: "2017-01-01", sales: 20002.17999999999, share: 0.075432123, avg: 4.2876543, orders: 12, big: 1253993.8600000001 }];
    const ds = { runReadOnlyQuery: async () => ({ columns: Object.keys(rows[0]), rows, rowCount: 1, truncated: false, durationMs: 1 }) } as unknown as DataSource;
    const out = await executeRunQuery(ds, { sql: "SELECT 1", purpose: "x" });
    expect("error" in out ? null : out.rows[0]).toEqual({ month: "2017-01-01", sales: 20002.18, share: 0.07543, avg: 4.29, orders: 12, big: 1253993.86 });
  });

  it("rejects unsafe SQL without touching the data source", async () => {
    const run = vi.fn();
    const ds = { dialect: "duckdb", getSchema: vi.fn(), runReadOnlyQuery: run } as unknown as DataSource;
    const out = await executeRunQuery(ds, { sql: "DROP TABLE orders", purpose: "x" });
    expect(out).toMatchObject({ sql: "DROP TABLE orders" });
    expect("error" in out && out.error).toMatch(/SELECT/);
    expect(run).not.toHaveBeenCalled();
  });

  it("returns database errors as a result the AI can fix, instead of throwing", async () => {
    const out = await executeRunQuery(new DuckDbDataSource(), {
      sql: 'SELECT "Sub-Category" FROM orders',
      purpose: "x",
    });
    expect("error" in out && out.error).toMatch(/Sub-Category/);
  });
});

describe("numbered pivot columns", () => {
  const ds = (columns: string[]) =>
    ({ runReadOnlyQuery: async () => ({ columns, rows: [Object.fromEntries(columns.map((c) => [c, 1]))], rowCount: 1, truncated: false, durationMs: 1 }) }) as unknown as DataSource;
  const run = (columns: string[]) => executeRunQuery(ds(columns), { sql: "SELECT 1", purpose: "x" });

  it("rejects columns numbered instead of named, since nobody can tell which state each holds", async () => {
    const out = await run(["month", "state_1_sales", "state_2_sales", "state_3_sales"]);
    expect("error" in out && out.error).toMatch(/state_1_sales/);
    expect("error" in out && out.error).toMatch(/AS "São Paulo"/);
  });

  it.each([
    [["month", "cat_1_review", "cat_2_review"]],
    [["month", "category1", "category2"]],
    [["month", "top_1", "top_2"]],
    [["month", "sales_1", "sales_2", "sales_3"]],
    [["month", "value1", "value2"]],
  ])("rejects other numbered groups: %j", async (columns) => {
    expect("error" in (await run(columns))).toBe(true);
  });

  it.each([
    [["month", "São Paulo", "Rio de Janeiro"]],
    [["state", "sales", "review_score"]],
    [["category", "2017", "2018"]],
    [["month", "q1_sales", "q2_sales"]],
    [["state", "review_score", "delivery_days"]],
    [["month", "state_1_sales"]],
    [["state", "sales_2017", "sales_2018"]],
    [["category", "month_1", "month_2"]],
    [["state", "week1", "week2"]],
  ])("keeps ordinary or meaningful names: %j", async (columns) => {
    expect("error" in (await run(columns))).toBe(false);
  });
});
