import { DuckDBInstance, StatementType, type DuckDBConnection } from "@duckdb/node-api";
import path from "node:path";
import { config } from "@/lib/config";
import { DATASET } from "./dataset";
import { ALLOWED_FUNCTIONS, functionNames } from "./duckdb-functions";
import { toJsonSafe } from "./serialize";
import type { ColumnInfo, DataSource, QueryOptions, QueryResult, TableSchema } from "./types";

const DATA_DIR = path.join(process.cwd(), "data", DATASET.dir);
/** Text columns with at most this many distinct values get their values listed in the schema. */
const MAX_SAMPLE_VALUES = 80;

/**
 * In-memory DuckDB loaded from the committed Parquet files named in dataset.ts (spec §5.2).
 *
 * After loading, external access is switched off and the configuration is
 * locked, so even a query that slips past the SQL guard cannot read files,
 * reach the network or change settings.
 */
export class DuckDbDataSource implements DataSource {
  readonly dialect = "duckdb" as const;
  private instance: Promise<DuckDBInstance> | null = null;
  private schema: Promise<TableSchema[]> | null = null;

  private getInstance(): Promise<DuckDBInstance> {
    this.instance ??= (async () => {
      const db = await DuckDBInstance.create(":memory:");
      const conn = await db.connect();
      for (const { name } of DATASET.tables) {
        await conn.run(`CREATE TABLE ${name} AS SELECT * FROM read_parquet('${path.join(DATA_DIR, `${name}.parquet`)}')`);
      }
      // Resource caps first: DuckDB defaults to 80% of the host's RAM and every core,
      // and the host is bigger than the function. No spilling to disk either.
      await conn.run(`SET memory_limit = '${config.DUCKDB_MEMORY_LIMIT}'`);
      await conn.run(`SET threads = ${config.DUCKDB_THREADS}`);
      await conn.run("SET max_temp_directory_size = '0B'");
      await conn.run("SET temp_directory = ''"); // no temp folder at all (the deploy folder is read-only)
      await conn.run("SET enable_external_access = false");
      await conn.run("SET lock_configuration = true");
      conn.closeSync();
      return db;
    })();
    return this.instance;
  }

  getSchema(): Promise<TableSchema[]> {
    this.schema ??= this.loadSchema();
    return this.schema;
  }

  private async loadSchema(): Promise<TableSchema[]> {
    const conn = await (await this.getInstance()).connect();
    try {
      const schema: TableSchema[] = [];
      for (const { name, description } of DATASET.tables) schema.push(await describeTable(conn, name, description));
      return schema;
    } finally {
      conn.closeSync();
    }
  }

  async runReadOnlyQuery(sql: string, { maxRows, timeoutMs }: QueryOptions): Promise<QueryResult> {
    // One connection per query: interrupting it on timeout cannot affect other requests.
    const conn = await (await this.getInstance()).connect();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      conn.interrupt();
    }, timeoutMs);
    const started = performance.now();
    try {
      await assertSingleSelect(conn, sql);
      // Fetch one extra row to detect truncation without counting the whole result.
      // Newlines keep a trailing "-- comment" in the model's SQL from swallowing the ")".
      const reader = await conn.runAndReadAll(`SELECT * FROM (\n${sql}\n) AS q LIMIT ${maxRows + 1}`);
      const durationMs = Math.round(performance.now() - started);
      const all = reader.getRowObjects();
      const truncated = all.length > maxRows;
      const rows = all.slice(0, maxRows).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, toJsonSafe(v)])),
      );
      return { columns: reader.columnNames(), rows, rowCount: rows.length, truncated, durationMs };
    } catch (err) {
      if (timedOut) throw new Error(`Query timed out after ${timeoutMs} ms`);
      throw err;
    } finally {
      clearTimeout(timer);
      conn.closeSync();
    }
  }
}

async function describeTable(conn: DuckDBConnection, table: string, description: string): Promise<TableSchema> {
  const read = async (sql: string) => (await conn.runAndReadAll(sql)).getRowObjects();
  const columns: ColumnInfo[] = [];
  let dateRange: TableSchema["dateRange"];
  for (const row of await read(`DESCRIBE ${table}`)) {
    const name = String(row.column_name);
    const type = String(row.column_type);
    const col: ColumnInfo = { name, type };
    if (type === "VARCHAR") {
      const [{ n }] = await read(`SELECT COUNT(DISTINCT "${name}") AS n FROM ${table}`);
      if (Number(n) <= MAX_SAMPLE_VALUES) {
        const values = await read(`SELECT DISTINCT "${name}" AS v FROM ${table} ORDER BY 1`);
        col.sampleValues = values.map((v) => String(v.v));
      }
    }
    if ((type === "DATE" || type === "TIMESTAMP") && !dateRange) {
      const [r] = await read(`SELECT MIN("${name}")::DATE AS lo, MAX("${name}")::DATE AS hi FROM ${table}`);
      dateRange = { column: name, min: String(r.lo), max: String(r.hi) };
    }
    columns.push(col);
  }
  const [{ n }] = await read(`SELECT COUNT(*) AS n FROM ${table}`);
  return { table, description, rowCount: Number(n), columns, dateRange };
}

/**
 * Use DuckDB's own parser to require exactly one SELECT statement, so the
 * `SELECT * FROM (<sql>)` wrapper below cannot be escaped with a stacked
 * statement such as `1) AS x; DELETE FROM orders; SELECT * FROM (SELECT 1`.
 * This sits in the data layer on purpose: it holds even if the SQL guard
 * above it is bypassed or changed.
 */
async function assertSingleSelect(conn: DuckDBConnection, sql: string): Promise<void> {
  const extracted = await conn.extractStatements(sql);
  if (extracted.count !== 1) {
    throw new Error("Only a single SELECT statement is allowed");
  }
  // Before prepare: planning folds constants, so prepare alone would already
  // evaluate something like range(1000000000).
  await assertAllowedFunctions(conn, sql);
  const prepared = await extracted.prepare(0);
  try {
    if (prepared.statementType !== StatementType.SELECT) {
      throw new Error("Only a single SELECT statement is allowed");
    }
  } finally {
    prepared.destroySync();
  }
}

/**
 * Reject any function outside ALLOWED_FUNCTIONS before running the query.
 * DuckDB parses the SQL itself, so quoting ("repeat"), casing and syntax
 * sugar (EXTRACT, LIKE) can't hide a function name the way they could from
 * a regular expression.
 */
async function assertAllowedFunctions(conn: DuckDBConnection, sql: string): Promise<void> {
  const reader = await conn.runAndReadAll("SELECT json_serialize_sql($1::VARCHAR) AS tree", [sql]);
  const tree = JSON.parse(String(reader.getRowObjects()[0]?.tree)) as { error?: boolean; error_message?: string };
  // json_serialize_sql only accepts SELECT statements.
  if (tree.error) throw new Error("Only a single SELECT statement is allowed");
  const blocked = functionNames(tree).find((name) => !ALLOWED_FUNCTIONS.has(name));
  if (blocked) {
    throw new Error(`The function ${blocked} isn't available here; use standard aggregates, window, date and text functions`);
  }
}
