import { describe, expect, it } from "vitest";
import { validateSql } from "@/lib/sql/guard";

const allowed = [
  "SELECT region, SUM(profit) FROM orders GROUP BY 1",
  "WITH t AS (SELECT region, profit FROM orders) SELECT region, SUM(profit) FROM t GROUP BY 1",
  "SELECT COUNT(*) FROM orders;",
  "-- top regions\nSELECT 1",
  "select ship_mode from orders where ship_mode = 'Drop shipping'",
  "SELECT 'please DELETE me' AS note",
  "SELECT customer_id AS set_id FROM orders",
  "SELECT strftime(order_date, '%Y-%m') AS month, SUM(sales) FROM orders GROUP BY 1 ORDER BY 1",
];

const denied = [
  "DROP TABLE orders",
  "SELECT 1; DELETE FROM orders",
  "COPY orders TO 'x.csv'",
  "ATTACH 'x.db'",
  "INSTALL httpfs",
  "LOAD httpfs",
  "PRAGMA version",
  "SET threads = 1",
  "SELECT * FROM read_csv('/etc/passwd')",
  "SELECT * FROM read_parquet('x.parquet')",
  "SELECT * FROM parquet_scan('x')",
  "/* hi */ DELETE FROM orders",
  "UPDATE orders SET profit = 0",
  "",
  "   ",
];

describe("validateSql", () => {
  it.each(allowed)("allows %j", (sql) => {
    const r = validateSql(sql);
    expect(r).toMatchObject({ ok: true });
  });

  it.each(denied)("denies %j with a reason", (sql) => {
    const r = validateSql(sql);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(0);
  });

  it("returns the trimmed SQL without a trailing semicolon", () => {
    expect(validateSql("  SELECT 1 ;  ")).toEqual({ ok: true, sql: "SELECT 1" });
  });
});
