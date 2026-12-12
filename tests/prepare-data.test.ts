import { DuckDBInstance } from "@duckdb/node-api";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DATASET } from "@/lib/data/dataset";

const file = (table: string) => `'${path.resolve(__dirname, "../data/olist", `${table}.parquet`)}'`;

async function q(sql: string) {
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  return (await conn.runAndReadAll(sql.replace(/\$(\w+)/g, (_, t) => file(t)))).getRowObjectsJson();
}

describe("data/olist/*.parquet", () => {
  it.each([
    ["orders", 99_441], ["order_items", 112_650], ["products", 32_951], ["customers", 99_441],
    ["sellers", 3_095], ["payments", 103_886], ["reviews", 99_224],
  ])("%s has all %i rows", async (table, rows) => {
    const [r] = await q(`SELECT COUNT(*) AS n FROM $${table}`);
    expect(Number(r.n)).toBe(rows);
    expect(DATASET.tables.map((t) => t.name)).toContain(table);
  });

  it("keeps the totals of the raw CSVs", async () => {
    const [i] = await q("SELECT ROUND(SUM(price), 2) AS price, ROUND(SUM(freight_value), 2) AS freight FROM $order_items");
    expect(i).toEqual({ price: 13591643.7, freight: 2251909.54 });
    const [p] = await q("SELECT ROUND(SUM(payment_value), 2) AS paid FROM $payments");
    expect(p.paid).toBe(16008872.12);
  });

  it("compares delivery dates, not timestamps, so same-day arrivals aren't late", async () => {
    const [r] = await q("SELECT COUNT(*) FILTER (delivered_late) AS late, COUNT(*) FILTER (delivered_late IS NULL) AS undelivered FROM $orders");
    expect(Number(r.late)).toBe(6535);
    expect(Number(r.undelivered)).toBe(2965);
  });

  it("has an English category for every product", async () => {
    const rows = await q("SELECT DISTINCT category FROM $products");
    const names = rows.map((r) => r.category);
    expect(names).toContain("health_beauty");
    expect(names).toContain("kitchen_portables_and_food_preparators");
    expect(names).toContain("unknown");
    expect(names).not.toContain(null);
    expect(names).not.toContain("beleza_saude");
  });

  it("links every row to its parent table", async () => {
    const [r] = await q(`SELECT
      (SELECT COUNT(*) FROM $order_items WHERE order_id NOT IN (SELECT order_id FROM $orders)) AS items,
      (SELECT COUNT(*) FROM $order_items WHERE product_id NOT IN (SELECT product_id FROM $products)) AS products,
      (SELECT COUNT(*) FROM $order_items WHERE seller_id NOT IN (SELECT seller_id FROM $sellers)) AS sellers,
      (SELECT COUNT(*) FROM $orders WHERE customer_id NOT IN (SELECT customer_id FROM $customers)) AS customers,
      (SELECT COUNT(*) FROM $payments WHERE order_id NOT IN (SELECT order_id FROM $orders)) AS payments,
      (SELECT COUNT(*) FROM $reviews WHERE order_id NOT IN (SELECT order_id FROM $orders)) AS reviews`);
    expect(Object.values(r).map(Number)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("leaves out the customers' free-text review comments", async () => {
    const cols = await q("DESCRIBE SELECT * FROM $reviews");
    expect(cols.map((c) => c.column_name)).toEqual(["order_id", "review_score", "reviewed_at"]);
  });
});
