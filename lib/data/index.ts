import { DuckDbDataSource } from "./duckdb";
import type { DataSource } from "./types";

export type { DataSource, QueryResult, TableSchema, ColumnInfo, JsonCell } from "./types";

let instance: DataSource | null = null;

/**
 * The app's data source, picked by DATA_SOURCE (default "duckdb").
 * To add Postgres: implement DataSource in lib/data/postgres.ts and add a case here.
 */
export function getDataSource(): DataSource {
  if (instance) return instance;
  const kind = process.env.DATA_SOURCE || "duckdb";
  switch (kind) {
    case "duckdb":
      instance = new DuckDbDataSource();
      return instance;
    default:
      throw new Error(`Unknown DATA_SOURCE "${kind}"`);
  }
}
