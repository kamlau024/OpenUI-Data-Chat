import { tool } from "ai";
import { z } from "zod";
import { config } from "@/lib/config";
import { getDataSource, type DataSource, type QueryResult } from "@/lib/data";
import { validateSql } from "@/lib/sql/guard";

export type RunQueryInput = { sql: string; purpose: string };
export type RunQueryOutput = (QueryResult & { sql: string }) | { error: string; sql: string };

/**
 * Floats come back with noise (20002.17999999999). The model copies numbers
 * into its answer as written, so noise costs output tokens and looks wrong.
 * Two decimals from 1 up (money, averages); four significant digits below 1 (shares).
 */
function tidy<T>(value: T): T {
  if (typeof value !== "number" || Number.isInteger(value) || !Number.isFinite(value)) return value;
  return (Math.abs(value) >= 1 ? Math.round(value * 100) / 100 : Number(value.toPrecision(4))) as T;
}

/** A number that means a time (q1, month_2, week3) or a year (sales_2017) names its column well enough. */
const TIME_NUMBER = /(?:^|[^a-z])(?:q|quarter|m|month|w|week|d|day|h|hour|year|y)_?\d+/i;
const YEAR = /(?:19|20)\d\d/;

/**
 * Columns numbered instead of named, such as state_1_sales and state_2_sales,
 * or sales_1 and sales_2. The model once numbered the top states
 * alphabetically, then labelled them by sales rank: four of five lines carried
 * the wrong state's name. Numbers that mean a time or a year are fine.
 */
export function numberedColumns(columns: readonly string[]): string[] {
  const groups = new Map<string, string[]>();
  for (const c of columns) {
    if (!/\d/.test(c) || !/[a-z]/i.test(c) || TIME_NUMBER.test(c) || YEAR.test(c)) continue;
    const key = c.replace(/\d+/g, "#");
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].filter((g) => g.length >= 2).flat();
}

/** Guard, then run. Never throws: errors go back to the AI as a result it can fix. */
export async function executeRunQuery(ds: DataSource, { sql }: RunQueryInput): Promise<RunQueryOutput> {
  const checked = validateSql(sql);
  if (!checked.ok) return { error: checked.reason, sql };
  try {
    const result = await ds.runReadOnlyQuery(checked.sql, {
      maxRows: config.MAX_ROWS,
      timeoutMs: config.QUERY_TIMEOUT_MS,
    });
    const numbered = numberedColumns(result.columns);
    if (numbered.length > 0) {
      return {
        error: `Columns ${numbered.join(", ")} are numbered, so nobody can tell which state or category each one holds. Name each pivoted column after what it holds, e.g. SUM(CASE WHEN c.customer_state = 'SP' THEN oi.price END) AS "São Paulo", and run the query again.`,
        sql: checked.sql,
      };
    }
    const rows = result.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, tidy(v)])));
    return { ...result, rows, sql: checked.sql };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err), sql: checked.sql };
  }
}

export const runQueryTool = tool({
  description:
    "Run one read-only SQL SELECT against the dataset's tables and get the result rows (max 200). Aggregate in SQL.",
  inputSchema: z.object({
    sql: z.string().describe("A single SELECT or WITH … SELECT statement"),
    purpose: z.string().describe("One short phrase saying what this query finds, shown to the user"),
  }),
  execute: (input) => executeRunQuery(getDataSource(), input),
});
