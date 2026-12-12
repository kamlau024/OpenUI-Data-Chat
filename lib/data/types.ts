/**
 * The data layer contract (spec §5.2). Everything above this file — the SQL
 * guard, the AI tool, the prompt and the UI — depends only on these types,
 * so a Postgres implementation can replace DuckDB by adding one class.
 */
export type ColumnInfo = {
  name: string;
  type: string;
  /** All distinct values, for low-cardinality text columns only. */
  sampleValues?: string[];
};

export type TableSchema = {
  table: string;
  /** What a row is and how to read the columns, for the prompt and the side panel. */
  description?: string;
  rowCount: number;
  columns: ColumnInfo[];
  dateRange?: { column: string; min: string; max: string };
};

export type JsonCell = string | number | boolean | null;

export type QueryResult = {
  columns: string[];
  rows: Record<string, JsonCell>[];
  rowCount: number;
  truncated: boolean;
  durationMs: number;
};

export type QueryOptions = { maxRows: number; timeoutMs: number };

export interface DataSource {
  readonly dialect: "duckdb" | "postgres";
  getSchema(): Promise<TableSchema[]>;
  runReadOnlyQuery(sql: string, opts: QueryOptions): Promise<QueryResult>;
}
