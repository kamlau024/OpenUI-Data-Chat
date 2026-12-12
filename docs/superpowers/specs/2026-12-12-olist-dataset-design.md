---
title: OpenUIDataChat — switch to the Olist dataset
status: approved
date: 2026-12-12
claude_sessions:
  - "2026-12-12 · CSV data chat app with OpenUI · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Switch to the Olist dataset

**Goal:** replace Superstore (one table, 9,994 rows) with the [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) (about 100,000 orders), so the experiment runs on data shaped like a real business database.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **Seven linked tables (chosen)** | Realistic, needs joins; the model must be told how to avoid double-counting |
| One flat table | Simpler SQL, but payments and reviews repeat per item, so totals come out wrong |

## Tables

`orders`, `order_items`, `products`, `customers`, `sellers`, `payments`, `reviews`, stored as Parquet in `data/olist/`. The raw CSVs stay out of the repo; `pnpm prepare:data <folder>` rebuilds the Parquet files from them.

Left out: geolocation (half the download, only useful for maps), and review titles and comments (Portuguese free text written by customers: large, personal, and a way to smuggle instructions to the model).

## Data traps, and where each is handled

| Trap | Handling |
| --- | --- |
| `customer_id` is new for every order | Table note: count people with `customer_unique_id` |
| Only 2017-01 to 2018-08 are complete months | Dataset note: limit trends to them |
| Estimated delivery is a date stored as midnight | Computed once as `orders.delivered_late`, comparing dates |
| Items, payments and reviews have several rows per order | Query rule: total each one per order before combining them |
| Products have no names | Table note: use the category |
| Categories are in Portuguese, two lack a translation, 610 products have none | Translated during preparation; missing becomes `unknown` |

## Where it lives

`lib/data/dataset.ts` holds everything specific to the dataset (name, link, table notes, join rules, starter questions). The header, prompt, side panel and DuckDB loader all read it, so the next dataset is one file plus its Parquet.

Chats saved in the browser get a new storage key: old chats quote Superstore numbers and their follow-ups would fail.

## Checks

Unit tests on the prepared files, plus `pnpm eval`, whose expected numbers are computed straight from the raw CSVs.
