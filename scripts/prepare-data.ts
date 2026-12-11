/**
 * One-off data preparation (spec §5.2).
 *
 * The Superstore CSV is Windows-1252 encoded, uses M/D/YYYY dates and has
 * column names with spaces and hyphens. This script converts it once into a
 * clean, typed Parquet snapshot that the app loads at runtime.
 *
 *   pnpm prepare:data
 */
import { DuckDBInstance } from "@duckdb/node-api";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "data", "Sample - Superstore.csv");
const OUT = path.join(ROOT, "data", "orders.parquet");

/** CSV header → snake_case column name, in output order. */
const COLUMNS: Array<[string, string]> = [
  ["Row ID", "row_id"],
  ["Order ID", "order_id"],
  ["Order Date", "order_date"],
  ["Ship Date", "ship_date"],
  ["Ship Mode", "ship_mode"],
  ["Customer ID", "customer_id"],
  ["Customer Name", "customer_name"],
  ["Segment", "segment"],
  ["Country", "country"],
  ["City", "city"],
  ["State", "state"],
  ["Postal Code", "postal_code"],
  ["Region", "region"],
  ["Product ID", "product_id"],
  ["Category", "category"],
  ["Sub-Category", "sub_category"],
  ["Product Name", "product_name"],
  ["Sales", "sales"],
  ["Quantity", "quantity"],
  ["Discount", "discount"],
  ["Profit", "profit"],
];

async function main() {
  const tmp = mkdtempSync(path.join(tmpdir(), "superstore-"));
  const utf8Csv = path.join(tmp, "superstore-utf8.csv");
  try {
    const text = new TextDecoder("windows-1252").decode(readFileSync(SRC));
    writeFileSync(utf8Csv, text, "utf8");

    const db = await DuckDBInstance.create(":memory:");
    const conn = await db.connect();
    const select = COLUMNS.map(([src, dst]) => `"${src}" AS ${dst}`).join(",\n  ");
    await conn.run(`
      CREATE TABLE orders AS
      SELECT
        ${select}
      FROM read_csv('${utf8Csv}',
        header = true,
        dateformat = '%m/%d/%Y',
        types = {
          'Row ID': 'INTEGER', 'Order Date': 'DATE', 'Ship Date': 'DATE',
          'Postal Code': 'VARCHAR', 'Sales': 'DOUBLE', 'Quantity': 'INTEGER',
          'Discount': 'DOUBLE', 'Profit': 'DOUBLE'
        })
    `);
    await conn.run(`COPY orders TO '${OUT}' (FORMAT parquet)`);
    const reader = await conn.runAndReadAll("SELECT COUNT(*) AS n FROM orders");
    console.log(`Wrote ${OUT} (${reader.getRowObjectsJson()[0].n} rows)`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
