/** One chart row: the category plus each series' number. A missing or non-numeric value is left out. */
export type ChartRow = Record<string, string | number | undefined>;

type Raw = Record<string, unknown>;

const isRow = (r: unknown): r is Raw => typeof r === "object" && r !== null && !Array.isArray(r);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Turns the model's `data` into rows a chart can draw. It runs on every
 * streamed update, so it never throws: rows that are still arriving, values
 * written as text ("R$ 108.4k") and non-lists are all tolerated.
 */
export function prepareRows(data: unknown, x?: string, series?: string[]): { rows: ChartRow[]; category: string; series: string[] } {
  const raw = Array.isArray(data) ? data.filter(isRow) : [];
  const first = raw[0] ?? {};
  const category = x || Object.keys(first).find((k) => typeof first[k] === "string") || Object.keys(first)[0] || "";
  const keys = series?.length ? series : Object.keys(first).filter((k) => k !== category && isNumber(first[k]));

  const rows = raw.map((r) => {
    const row: ChartRow = { [category]: typeof r[category] === "number" ? r[category] : String(r[category] ?? "") };
    for (const key of keys) row[key] = isNumber(r[key]) ? r[key] : undefined;
    return row;
  });
  return { rows, category, series: keys };
}

/** The average of a series, or null when there are fewer than two values to compare. */
export function averageOf(rows: ChartRow[], key: string): number | null {
  const values = rows.map((r) => r[key]).filter(isNumber);
  return values.length < 2 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}
