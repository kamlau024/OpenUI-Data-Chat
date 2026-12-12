import { DuckDBInstance } from "@duckdb/node-api";
import path from "node:path";
import { existsSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const PARQUET = path.resolve(__dirname, "../data/orders.parquet");

async function q(sql: string) {
  const db = await DuckDBInstance.create(":memory:");
  const conn = await db.connect();
  const reader = await conn.runAndReadAll(sql.replaceAll("$P", `'${PARQUET}'`));
  return reader.getRowObjectsJson();
}

describe("data/orders.parquet", () => {
  beforeAll(() => {
    expect(existsSync(PARQUET), "run `pnpm prepare:data` first").toBe(true);
  });

  it("has all 9,994 order lines", async () => {
    const [r] = await q("SELECT COUNT(*) AS n FROM read_parquet($P)");
    expect(Number(r.n)).toBe(9994);
  });

  it("parses order dates as real dates spanning 2014-01-03..2017-12-30", async () => {
    const [r] = await q(
      "SELECT MIN(order_date)::VARCHAR AS lo, MAX(order_date)::VARCHAR AS hi, typeof(MIN(order_date)) AS t FROM read_parquet($P)",
    );
    expect(r).toEqual({ lo: "2014-01-03", hi: "2017-12-30", t: "DATE" });
  });

  it("uses snake_case column names and keeps postal_code as text", async () => {
    const cols = await q("DESCRIBE SELECT * FROM read_parquet($P)");
    const byName = Object.fromEntries(cols.map((c) => [c.column_name, c.column_type]));
    expect(Object.keys(byName)).toEqual([
      "row_id", "order_id", "order_date", "ship_date", "ship_mode", "customer_id", "customer_name",
      "segment", "country", "city", "state", "postal_code", "region", "product_id", "category",
      "sub_category", "product_name", "sales", "quantity", "discount", "profit",
    ]);
    expect(byName.postal_code).toBe("VARCHAR");
    expect(byName.sales).toBe("DOUBLE");
    expect(byName.quantity).toBe("INTEGER");
  });

  it("matches known West-region profit", async () => {
    const [r] = await q(
      "SELECT ROUND(SUM(profit) FILTER (WHERE region='West'), 2) AS p FROM read_parquet($P)",
    );
    expect(Number(r.p)).toBe(108418.45);
  });

  it("decodes Latin-1 characters instead of replacement characters", async () => {
    const [r] = await q(
      "SELECT COUNT(*) FILTER (WHERE regexp_matches(product_name, '[^\\x00-\\x7F]')) AS nonascii, COUNT(*) FILTER (WHERE product_name LIKE '%�%') AS bad FROM read_parquet($P)",
    );
    expect(Number(r.nonascii)).toBeGreaterThan(0);
    expect(Number(r.bad)).toBe(0);
  });
});
