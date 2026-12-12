import { tool } from "ai";
import { z } from "zod";
import { config } from "@/lib/config";
import { getDataSource, type DataSource, type QueryResult } from "@/lib/data";
import { validateSql } from "@/lib/sql/guard";

export type RunQueryInput = { sql: string; purpose: string };
export type RunQueryOutput = (QueryResult & { sql: string }) | { error: string; sql: string };

/** Guard, then run. Never throws: errors go back to the AI as a result it can fix. */
export async function executeRunQuery(ds: DataSource, { sql }: RunQueryInput): Promise<RunQueryOutput> {
  const checked = validateSql(sql);
  if (!checked.ok) return { error: checked.reason, sql };
  try {
    const result = await ds.runReadOnlyQuery(checked.sql, {
      maxRows: config.MAX_ROWS,
      timeoutMs: config.QUERY_TIMEOUT_MS,
    });
    return { ...result, sql: checked.sql };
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
