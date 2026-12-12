import { describe, expect, it } from "vitest";
import { DuckDbDataSource } from "@/lib/data/duckdb";

const ds = new DuckDbDataSource();
const opts = { maxRows: 200, timeoutMs: 5000 };

describe("DuckDbDataSource", () => {
  it("reports the duckdb dialect", () => {
    expect(ds.dialect).toBe("duckdb");
  });

  it("describes all seven tables from the live data", async () => {
    const schema = await ds.getSchema();
    expect(schema.map((t) => t.table)).toEqual(["orders", "order_items", "products", "customers", "sellers", "payments", "reviews"]);
    for (const t of schema) expect(t.description, t.table).toBeTruthy();
    const orders = schema[0];
    expect(orders.rowCount).toBe(99441);
    expect(orders.dateRange).toEqual({ column: "purchased_at", min: "2016-09-04", max: "2018-10-17" });
    const column = (table: string, name: string) => schema.find((t) => t.table === table)?.columns.find((c) => c.name === name);
    expect(column("payments", "payment_type")?.sampleValues).toContain("boleto");
    expect(column("customers", "customer_state")?.sampleValues).toHaveLength(27);
    expect(column("products", "category")?.sampleValues).toContain("health_beauty");
    expect(column("customers", "customer_city")?.sampleValues).toBeUndefined();
    expect(column("orders", "order_id")?.sampleValues).toBeUndefined();
  });

  it("returns BigInt aggregates as plain numbers (JSON-safe)", async () => {
    const r = await ds.runReadOnlyQuery("SELECT SUM(installments) AS q, COUNT(*) AS n FROM payments", opts);
    expect(typeof r.rows[0].q).toBe("number");
    expect(r.rows[0].n).toBe(103886);
    expect(() => JSON.stringify(r)).not.toThrow();
  });

  it("returns dates as YYYY-MM-DD strings", async () => {
    const r = await ds.runReadOnlyQuery("SELECT purchased_at::DATE AS d FROM orders ORDER BY 1 LIMIT 1", opts);
    expect(r.rows[0].d).toBe("2016-09-04");
  });

  it("caps rows and flags truncation", async () => {
    const r = await ds.runReadOnlyQuery("SELECT * FROM orders", { ...opts, maxRows: 5 });
    expect(r.rows).toHaveLength(5);
    expect(r.rowCount).toBe(5);
    expect(r.truncated).toBe(true);
    expect(r.columns).toContain("delivered_late");
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("does not flag truncation for small results", async () => {
    const r = await ds.runReadOnlyQuery("SELECT DISTINCT payment_type FROM payments WHERE payment_value > 0", opts);
    expect(r.rowCount).toBe(4);
    expect(r.truncated).toBe(false);
  });

  it("blocks reading files from the query", async () => {
    await expect(ds.runReadOnlyQuery("SELECT * FROM read_csv('/etc/hosts')", opts)).rejects.toThrow();
  });

  it("blocks changing settings", async () => {
    await expect(ds.runReadOnlyQuery("SELECT * FROM (SELECT 1) t; SET enable_external_access=true", opts)).rejects.toThrow();
  });

  it("times out long queries", async () => {
    await expect(
      ds.runReadOnlyQuery("SELECT COUNT(*) FROM orders a, orders b, orders c", { ...opts, timeoutMs: 50 }),
    ).rejects.toThrow(/timed out/i);
  });

  it("still works after a timeout", async () => {
    const r = await ds.runReadOnlyQuery("SELECT 1 AS one", opts);
    expect(r.rows[0].one).toBe(1);
  });

  it("rejects a query that escapes the wrapper to run a second statement", async () => {
    await expect(
      ds.runReadOnlyQuery("SELECT 1) AS x; DELETE FROM orders; SELECT * FROM (SELECT 1", opts),
    ).rejects.toThrow();
    await expect(ds.runReadOnlyQuery("SELECT 1; DELETE FROM orders", opts)).rejects.toThrow(/single SELECT/i);
    const r = await ds.runReadOnlyQuery("SELECT COUNT(*) AS n FROM orders", opts);
    expect(r.rows[0].n).toBe(99441);
  });

  it("rejects a single non-SELECT statement", async () => {
    await expect(ds.runReadOnlyQuery("DELETE FROM orders", opts)).rejects.toThrow(/single SELECT/i);
    await expect(ds.runReadOnlyQuery("CREATE TABLE t AS SELECT 1", opts)).rejects.toThrow(/single SELECT/i);
  });

  it("names a column that does not exist", async () => {
    await expect(ds.runReadOnlyQuery('SELECT profit FROM orders', opts)).rejects.toThrow(/profit/);
  });
});

describe("DuckDbDataSource robustness", () => {
  it("runs SQL that ends in a -- comment", async () => {
    const r = await ds.runReadOnlyQuery("SELECT payment_type, SUM(payment_value) AS s FROM payments WHERE payment_value > 0 GROUP BY 1 ORDER BY 2 DESC -- top methods", opts);
    expect(r.rowCount).toBe(4);
  });

  it("caps DuckDB's memory and never spills to disk: a huge aggregate fails fast and cleanly", async () => {
    // Far more text than fits: past the 512 MB cap, and with no temp directory it can't offload.
    const started = Date.now();
    await expect(
      ds.runReadOnlyQuery("SELECT length(string_agg(a.order_id, '')) AS n FROM orders a, orders b", opts),
    ).rejects.toThrow(/out of memory/i);
    expect(Date.now() - started).toBeLessThan(4000);
  });
});

describe("DuckDbDataSource function allowlist", () => {
  it.each([
    [`SELECT length("repeat"('x', 1000000000)) AS n`, "repeat"],
    [`SELECT length(printf('%01000000000d', 1)) AS n`, "printf"],
    [`SELECT length(format('{:>1000000000}', 'x')) AS n`, "format"],
    [`SELECT len(range(1000000000)) AS n`, "range"],
    [`SELECT len(list_resize([1], 1000000000)) AS n`, "list_resize"],
    [`SELECT count(*) AS n FROM generate_series(1, 1000000000)`, "generate_series"],
  ])("rejects %s before running it", async (sql, fn) => {
    await expect(ds.runReadOnlyQuery(sql, opts)).rejects.toThrow(new RegExp(`function ${fn} isn't available`, "i"));
  });

  it.each([
    "SELECT p.category, ROUND(SUM(i.price), 2) AS sales FROM order_items i JOIN products p USING (product_id) GROUP BY 1 ORDER BY 2 DESC",
    "SELECT strftime(purchased_at, '%Y-%m') AS m, COUNT(*) FROM orders WHERE EXTRACT(year FROM purchased_at) = 2017 GROUP BY 1",
    "SELECT seller_id, SUM(price) s, RANK() OVER (ORDER BY SUM(price) DESC) r FROM order_items GROUP BY 1 QUALIFY r <= 10",
    "WITH r AS (SELECT order_id, AVG(review_score) AS score FROM reviews GROUP BY 1) SELECT o.delivered_late, AVG(r.score), COUNT(*) FROM orders o JOIN r USING (order_id) GROUP BY 1",
    "SELECT CASE WHEN installments > 1 THEN 'split' ELSE 'once' END k, COUNT(*) FROM payments WHERE payment_type LIKE 'credit%' GROUP BY 1",
    "SELECT date_trunc('month', purchased_at) m, COUNT(*) - LAG(COUNT(*)) OVER (ORDER BY date_trunc('month', purchased_at)) AS change FROM orders GROUP BY 1",
    "SELECT customer_state, COUNT(DISTINCT customer_unique_id) n FROM customers GROUP BY 1 HAVING COUNT(*) > 10",
    "SELECT MEDIAN(delivery_days), date_diff('day', MIN(purchased_at), MAX(delivered_at)) FROM orders",
  ])("allows typical analysis: %s", async (sql) => {
    const r = await ds.runReadOnlyQuery(sql, opts);
    expect(r.rowCount).toBeGreaterThan(0);
  });
});

describe("DuckDbDataSource temp files", () => {
  it("never creates a temp directory, even when a query runs out of memory", async () => {
    const { existsSync } = await import("node:fs");
    await expect(
      ds.runReadOnlyQuery("SELECT length(string_agg(a.order_id, '')) AS n FROM orders a, orders b", opts),
    ).rejects.toThrow(/out of memory/i);
    expect(existsSync(".tmp")).toBe(false);
  });
});
