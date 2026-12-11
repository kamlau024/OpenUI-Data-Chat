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
      ds.runReadOnlyQuery("SELECT COUNT(*) FROM range(200000000) a, range(1000) b", { ...opts, timeoutMs: 50 }),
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

  it("caps DuckDB's memory so one query can't take the whole function", async () => {
    const r = await ds.runReadOnlyQuery("SELECT current_setting('memory_limit') AS m, current_setting('threads') AS t", opts);
    expect(r.rows[0]).toEqual({ m: "488.2 MiB", t: 2 });
  });

  it("refuses to spill to disk", async () => {
    const r = await ds.runReadOnlyQuery("SELECT current_setting('max_temp_directory_size') AS d", opts);
    expect(r.rows[0].d).toBe("0 bytes");
  });
});
