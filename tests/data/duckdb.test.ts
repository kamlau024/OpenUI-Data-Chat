import { describe, expect, it } from "vitest";
import { DuckDbDataSource } from "@/lib/data/duckdb";

const ds = new DuckDbDataSource();
const opts = { maxRows: 200, timeoutMs: 5000 };

describe("DuckDbDataSource", () => {
  it("reports the duckdb dialect", () => {
    expect(ds.dialect).toBe("duckdb");
  });

  it("describes the orders table from the live data", async () => {
    const [orders] = await ds.getSchema();
    expect(orders.table).toBe("orders");
    expect(orders.rowCount).toBe(9994);
    expect(orders.columns).toHaveLength(21);
    const region = orders.columns.find((c) => c.name === "region");
    expect(region?.sampleValues).toEqual(["Central", "East", "South", "West"]);
    expect(orders.columns.find((c) => c.name === "product_name")?.sampleValues).toBeUndefined();
    expect(orders.dateRange).toEqual({ column: "order_date", min: "2014-01-03", max: "2017-12-30" });
  });

  it("returns BigInt aggregates as plain numbers (JSON-safe)", async () => {
    const r = await ds.runReadOnlyQuery("SELECT SUM(quantity) AS q, COUNT(*) AS n FROM orders", opts);
    expect(typeof r.rows[0].q).toBe("number");
    expect(r.rows[0].n).toBe(9994);
    expect(() => JSON.stringify(r)).not.toThrow();
  });

  it("returns dates as YYYY-MM-DD strings", async () => {
    const r = await ds.runReadOnlyQuery("SELECT order_date FROM orders ORDER BY order_date LIMIT 1", opts);
    expect(r.rows[0].order_date).toBe("2014-01-03");
  });

  it("caps rows and flags truncation", async () => {
    const r = await ds.runReadOnlyQuery("SELECT * FROM orders", { ...opts, maxRows: 5 });
    expect(r.rows).toHaveLength(5);
    expect(r.rowCount).toBe(5);
    expect(r.truncated).toBe(true);
    expect(r.columns).toContain("profit");
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("does not flag truncation for small results", async () => {
    const r = await ds.runReadOnlyQuery("SELECT DISTINCT region FROM orders", opts);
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
    expect(r.rows[0].n).toBe(9994);
  });

  it("rejects a single non-SELECT statement", async () => {
    await expect(ds.runReadOnlyQuery("DELETE FROM orders", opts)).rejects.toThrow(/single SELECT/i);
    await expect(ds.runReadOnlyQuery("CREATE TABLE t AS SELECT 1", opts)).rejects.toThrow(/single SELECT/i);
  });

  it("names the bad column for the original CSV header names", async () => {
    await expect(ds.runReadOnlyQuery('SELECT "Sub-Category" FROM orders', opts)).rejects.toThrow(/Sub-Category/);
  });
});

describe("DuckDbDataSource robustness", () => {
  it("runs SQL that ends in a -- comment", async () => {
    const r = await ds.runReadOnlyQuery("SELECT region, SUM(sales) AS s FROM orders GROUP BY 1 ORDER BY 2 DESC -- top regions", opts);
    expect(r.rowCount).toBe(4);
  });

  it("caps DuckDB's memory and never spills to disk: a huge aggregate fails fast and cleanly", async () => {
    // ~1.3 GB of text: past the 512 MB cap, and with no temp directory it can't offload.
    const started = Date.now();
    await expect(
      ds.runReadOnlyQuery("SELECT length(string_agg(a.customer_name, '')) AS n FROM orders a, orders b", opts),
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
    "SELECT region, ROUND(SUM(profit), 2) AS p FROM orders GROUP BY 1 ORDER BY 2 DESC",
    "SELECT strftime(order_date, '%Y-%m') AS m, SUM(sales) FROM orders WHERE EXTRACT(year FROM order_date) = 2017 GROUP BY 1",
    "SELECT product_name, SUM(sales) s, RANK() OVER (ORDER BY SUM(sales) DESC) r FROM orders GROUP BY 1 QUALIFY r <= 10",
    "SELECT discount > 0 AS discounted, AVG(profit), COUNT(*), COUNT(DISTINCT order_id) FROM orders GROUP BY 1",
    "SELECT CASE WHEN profit < 0 THEN 'loss' ELSE 'gain' END k, COUNT(*) FROM orders WHERE customer_name LIKE 'A%' GROUP BY 1",
    "SELECT date_trunc('month', order_date) m, SUM(sales) - LAG(SUM(sales)) OVER (ORDER BY 1) AS change FROM orders GROUP BY 1",
    "SELECT state, CAST(SUM(quantity) AS INTEGER) q, MEDIAN(sales) FROM orders GROUP BY 1 HAVING COUNT(*) > 10",
  ])("allows typical analysis: %s", async (sql) => {
    const r = await ds.runReadOnlyQuery(sql, opts);
    expect(r.rowCount).toBeGreaterThan(0);
  });
});

describe("DuckDbDataSource temp files", () => {
  it("never creates a temp directory, even when a query runs out of memory", async () => {
    const { existsSync } = await import("node:fs");
    await expect(
      ds.runReadOnlyQuery("SELECT length(string_agg(a.customer_name, '')) AS n FROM orders a, orders b", opts),
    ).rejects.toThrow(/out of memory/i);
    expect(existsSync(".tmp")).toBe(false);
  });
});
