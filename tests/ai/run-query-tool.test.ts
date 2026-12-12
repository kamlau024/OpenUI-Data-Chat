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
