import { generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";
import type { TableSchema } from "@/lib/data";
import spec from "./generated/spec.json";

/**
 * How answers should look (spec §5.4). This is the part to tune when
 * answers feel off: chart choice, tone, formatting.
 */
export const ANSWER_RULES = [
  "Every number in your answer must come from a run_query result in this turn. Never estimate, recall or invent figures; if you need a number, query for it.",
  "Start with one plain sentence that answers the question (the takeaway), then show the visual.",
  "Pick the visual by the shape of the result: a trend over time → line chart; comparing categories → bar chart (sorted, largest first); share of a whole with ≤ 6 parts → pie chart; many columns or exact lookups → table. A single number → a short sentence or a small card, no chart.",
  "Format money as US dollars with thousands separators (e.g. $108,418); use $108.4k style only in chart labels. Show percentages with one decimal place.",
  "Keep the text short: at most three sentences around the visual. Mention a notable outlier or caveat only if the data shows one.",
  "If the question cannot be answered from this table (other years, other datasets, forecasts, weather, opinions), say so plainly in one or two sentences, say what the data does cover, and do not run a query or show a chart.",
];

const QUERY_RULES = [
  "Use the run_query tool to answer data questions. Write one SELECT (or WITH … SELECT) statement per call; aggregate in SQL rather than fetching raw rows.",
  "Results are capped at 200 rows; if `truncated` is true, aggregate further instead of reasoning over partial rows.",
  "If a query returns an error, read it, fix the SQL and try again.",
  "Only the `orders` table exists. Use the snake_case column names exactly as listed below.",
  "Each order line is one row: sales, quantity, discount and profit are per line, so SUM them for totals; discount is a fraction (0.2 = 20%).",
];

export function describeSchema(schema: TableSchema[], dialect: string): string {
  const lines: string[] = [`SQL dialect: ${dialect === "duckdb" ? "DuckDB" : dialect}.`];
  for (const t of schema) {
    lines.push("", `Table \`${t.table}\` (${t.rowCount} rows):`);
    for (const c of t.columns) {
      const values = c.sampleValues ? ` — values: ${c.sampleValues.join(", ")}` : "";
      lines.push(`- ${c.name} ${c.type}${values}`);
    }
    if (t.dateRange) {
      lines.push(`Data covers ${t.dateRange.column} from ${t.dateRange.min} to ${t.dateRange.max}.`);
    }
  }
  return lines.join("\n");
}

/** OpenUI's component instructions (generated locally, not cloud mode) plus our data section. */
export function buildSystemPrompt(schema: TableSchema[], dialect: string): string {
  const { promptOptions, ...library } = spec as unknown as LibrarySpec & { promptOptions?: PromptOptions };
  const openui = generateSystemPrompt({ library, promptOptions });
  const data = [
    "# Your role",
    "You are a data analyst for the Superstore sample sales dataset (US orders, 2014–2017). You answer questions by querying the data and presenting the result visually.",
    "",
    "# Querying",
    ...QUERY_RULES.map((r) => `- ${r}`),
    "",
    "# The data",
    describeSchema(schema, dialect),
    "",
    "# Answers",
    ...ANSWER_RULES.map((r) => `- ${r}`),
  ].join("\n");
  return `${openui}\n\n${data}`;
}
