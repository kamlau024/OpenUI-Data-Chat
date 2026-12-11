export type SqlToken = { type: "keyword" | "function" | "string" | "number" | "comment" | "plain"; text: string };

const KEYWORDS = [
  "GROUP BY", "ORDER BY", "PARTITION BY", "UNION ALL", "LEFT JOIN", "RIGHT JOIN", "INNER JOIN", "FULL JOIN", "CROSS JOIN",
  "SELECT", "FROM", "WHERE", "HAVING", "LIMIT", "OFFSET", "WITH", "AS", "ON", "JOIN", "AND", "OR", "NOT", "IN", "IS",
  "NULL", "LIKE", "ILIKE", "BETWEEN", "CASE", "WHEN", "THEN", "ELSE", "END", "DISTINCT", "ASC", "DESC", "OVER",
  "FILTER", "UNION", "EXCEPT", "INTERSECT", "CAST", "INTERVAL", "TRUE", "FALSE",
];
const keywordPattern = KEYWORDS.map((k) => k.replace(" ", "\\s+")).join("|");

// One alternation, tried left to right at each position; group order = token type.
const TOKEN = new RegExp(
  [
    "(--[^\\n]*|/\\*[\\s\\S]*?\\*/)", // 1 comment
    "('(?:[^']|'')*'?)", // 2 string ('' escapes a quote)
    `\\b(${keywordPattern})\\b`, // 3 keyword
    "\\b([A-Za-z_][A-Za-z0-9_]*)(?=\\s*\\()", // 4 function name before "("
    "\\b(\\d+(?:\\.\\d+)?)\\b", // 5 number
  ].join("|"),
  "gi",
);
const TYPES: SqlToken["type"][] = ["comment", "string", "keyword", "function", "number"];

/** Split SQL into typed tokens for highlighting; joining the texts gives back the input. */
export function tokenizeSql(sql: string): SqlToken[] {
  const out: SqlToken[] = [];
  let last = 0;
  for (const m of sql.matchAll(TOKEN)) {
    if (m.index > last) out.push({ type: "plain", text: sql.slice(last, m.index) });
    const group = m.slice(1).findIndex((g) => g !== undefined);
    out.push({ type: TYPES[group], text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < sql.length) out.push({ type: "plain", text: sql.slice(last) });
  return out;
}
