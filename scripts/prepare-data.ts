/**
 * One-off data preparation: turns the raw Olist CSVs into the small, typed
 * Parquet files in data/olist that the app loads at runtime.
 *
 * Download and unzip https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce
 * (the CSVs aren't in this repo), then:
 *
 *   pnpm prepare:data <folder with the CSVs>
 */
import { DuckDBInstance } from "@duckdb/node-api";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { DATASET } from "../lib/data/dataset";

const src = process.argv[2];
if (!src || !existsSync(path.join(src, "olist_orders_dataset.csv"))) {
  console.error("Usage: pnpm prepare:data <folder with the Olist CSVs>");
  process.exit(1);
}
const OUT = path.resolve(import.meta.dirname, "..", "data", DATASET.dir);

const csv = (name: string) => `read_csv('${path.resolve(src, `${name}.csv`)}', header = true, sample_size = -1)`;

/** Sorting by a column with repeated values keeps equal values together, which compresses better. */
const TABLES: Record<string, string> = {
  orders: `
    SELECT order_id, customer_id, order_status,
      order_purchase_timestamp AS purchased_at,
      order_approved_at AS approved_at,
      order_delivered_carrier_date AS shipped_at,
      order_delivered_customer_date AS delivered_at,
      order_estimated_delivery_date::DATE AS estimated_delivery_date,
      date_diff('day', order_purchase_timestamp::DATE, order_delivered_customer_date::DATE)::INTEGER AS delivery_days,
      -- The estimate is a date stored as midnight: compare dates, or same-day arrivals count as late.
      order_delivered_customer_date::DATE > order_estimated_delivery_date::DATE AS delivered_late
    FROM ${csv("olist_orders_dataset")} ORDER BY order_purchase_timestamp`,
  order_items: `
    SELECT order_id, order_item_id::INTEGER AS item_number, product_id, seller_id,
      price::DOUBLE AS price, freight_value::DOUBLE AS freight_value
    FROM ${csv("olist_order_items_dataset")} ORDER BY seller_id, product_id`,
  products: `
    SELECT p.product_id,
      COALESCE(t.product_category_name_english, CASE p.product_category_name
        WHEN 'pc_gamer' THEN 'pc_gamer'
        WHEN 'portateis_cozinha_e_preparadores_de_alimentos' THEN 'kitchen_portables_and_food_preparators'
      END, 'unknown') AS category,
      p.product_photos_qty::INTEGER AS photos, p.product_weight_g::INTEGER AS weight_g,
      p.product_length_cm::INTEGER AS length_cm, p.product_height_cm::INTEGER AS height_cm, p.product_width_cm::INTEGER AS width_cm
    FROM ${csv("olist_products_dataset")} p
    LEFT JOIN ${csv("product_category_name_translation")} t USING (product_category_name)
    ORDER BY category`,
  customers: `
    SELECT customer_id, customer_unique_id, customer_city, customer_state
    FROM ${csv("olist_customers_dataset")} ORDER BY customer_state, customer_city`,
  sellers: `
    SELECT seller_id, seller_city, seller_state
    FROM ${csv("olist_sellers_dataset")} ORDER BY seller_state, seller_city`,
  payments: `
    SELECT order_id, payment_sequential::INTEGER AS payment_number, payment_type,
      payment_installments::INTEGER AS installments, payment_value::DOUBLE AS payment_value
    FROM ${csv("olist_order_payments_dataset")} ORDER BY payment_type, payment_installments`,
  // Titles and comments are left out: free text from real customers, and untrusted input for the model.
  reviews: `
    SELECT order_id, review_score::INTEGER AS review_score, review_creation_date::DATE AS reviewed_at
    FROM ${csv("olist_order_reviews_dataset")} ORDER BY review_creation_date`,
};

async function main() {
  mkdirSync(OUT, { recursive: true });
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  for (const { name } of DATASET.tables) {
    const file = path.join(OUT, `${name}.parquet`);
    await conn.run(`COPY (${TABLES[name]}) TO '${file}' (FORMAT parquet, COMPRESSION zstd)`);
    const [r] = (await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM '${file}'`)).getRowObjectsJson();
    console.log(`${name.padEnd(12)} ${String(r.n).padStart(7)} rows  ${(statSync(file).size / 1e6).toFixed(1)} MB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
