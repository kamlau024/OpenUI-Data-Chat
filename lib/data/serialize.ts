import { DuckDBDecimalValue, type DuckDBValue } from "@duckdb/node-api";
import type { JsonCell } from "./types";

/**
 * Convert a DuckDB value into something JSON.stringify accepts.
 * BIGINT/HUGEINT come back as `bigint` (JSON.stringify throws on those),
 * DECIMAL as a value object, and DATE/TIMESTAMP as objects whose
 * toString() is their ISO form.
 */
export function toJsonSafe(value: DuckDBValue): JsonCell {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
  if (value instanceof DuckDBDecimalValue) return value.toDouble();
  return String(value);
}
