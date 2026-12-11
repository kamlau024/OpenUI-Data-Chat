import type { QueryResult } from "@/lib/data/types";

/** A run_query tool result as the browser sees it (spec §6 inspect panel). */
export type QueryView =
  | ({ kind: "result"; sql: string } & QueryResult)
  | { kind: "error"; sql: string; error: string };

/** Parse a tool result (OpenUI hands it over as JSON text). Never throws. */
export function parseQueryOutput(raw: unknown): QueryView | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.sql !== "string") return null;
  if (typeof v.error === "string") return { kind: "error", sql: v.sql, error: v.error };
  if (Array.isArray(v.rows) && Array.isArray(v.columns)) {
    return { kind: "result", ...(v as unknown as QueryResult), sql: v.sql };
  }
  return null;
}
