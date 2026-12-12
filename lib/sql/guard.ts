/**
 * SQL guard (spec §5.3): the first check on SQL the AI writes, before it
 * reaches any DataSource.
 *
 * It is one of three layers:
 *   1. this guard: rejects anything that is not a plain read query, with a
 *      reason the AI can read and act on;
 *   2. the DataSource: DuckDB's parser must see exactly one SELECT;
 *   3. the database: external access is off and settings are locked.
 * So the guard can favor clear, friendly rejections over exhaustive parsing.
 */

export type GuardResult = { ok: true; sql: string } | { ok: false; reason: string };

/**
 * Replace string literals and comments with spaces, keeping the length, so
 * keywords inside them ('please DELETE me', -- drop this) are not matched.
 */
export function stripCommentsAndStrings(sql: string): string {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const two = sql.slice(i, i + 2);
    if (two === "--") {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      out += " ".repeat(stop - i);
      i = stop;
    } else if (two === "/*") {
      const end = sql.indexOf("*/", i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      out += " ".repeat(stop - i);
      i = stop;
    } else if (sql[i] === "'") {
      // SQL escapes a quote inside a string by doubling it: 'it''s'
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      const stop = Math.min(j + 1, sql.length);
      out += "'" + " ".repeat(Math.max(stop - i - 2, 0)) + (stop - i > 1 ? "'" : "");
      i = stop;
    } else {
      out += sql[i];
      i++;
    }
  }
  return out;
}

/**
 * Decide whether a cleaned-up query (comments and string contents already
 * blanked out, single statement, no trailing semicolon) is dangerous.
 *
 * Return a short reason the AI can understand ("Only SELECT or WITH queries
 * are allowed"), or null if the query is fine.
 */
export function findForbiddenReason(cleanSql: string): string | null {
  const firstWord = cleanSql.match(/^\(*\s*([a-z]+)/i)?.[1]?.toUpperCase();
  if (firstWord !== "SELECT" && firstWord !== "WITH") {
    return "Only SELECT or WITH queries are allowed";
  }
  // \b treats "_" as part of a word, so a column like set_id does not match SET.
  const keyword = cleanSql.match(FORBIDDEN_KEYWORDS)?.[1];
  if (keyword) return `The keyword ${keyword.toUpperCase()} is not allowed; queries are read-only`;
  const fn = cleanSql.match(FILE_FUNCTIONS)?.[1];
  if (fn) return `The function ${fn} is not allowed; query the listed tables instead`;
  const builder = cleanSql.match(STRING_BUILDERS)?.[1];
  if (builder) return `The function ${builder} is not allowed`;
  return null;
}

const FORBIDDEN_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|ATTACH|DETACH|COPY|EXPORT|IMPORT|INSTALL|LOAD|PRAGMA|SET|CALL)\b/i;
/** Table functions that read files or URLs, e.g. read_csv(...), parquet_scan(...). */
const FILE_FUNCTIONS = /\b(read_\w+|\w+_scan|glob)\s*\(/i;
/** Cheap first filter only; the real control is the parser-based allowlist in lib/data/duckdb-functions.ts. */
const STRING_BUILDERS = /\b(repeat|lpad|rpad)\s*\(/i;

export function validateSql(sql: string): GuardResult {
  const trimmed = sql.trim().replace(/;\s*$/, "").trim();
  if (!trimmed) return { ok: false, reason: "The query is empty" };

  const clean = stripCommentsAndStrings(trimmed);
  if (clean.includes(";")) {
    return { ok: false, reason: "Only one statement is allowed per query" };
  }

  const reason = findForbiddenReason(clean.trim());
  return reason ? { ok: false, reason } : { ok: true, sql: trimmed };
}
