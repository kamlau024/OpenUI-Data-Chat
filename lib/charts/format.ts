/** How a chart's values read: plain numbers, shares (0–1), or Brazilian reais. */
export type ChartFormat = "number" | "percent" | "currency";

const MILLION = 1_000_000;

/** Compact number: two decimals from a million up for money, one for plain numbers. */
function compact(value: number, decimals: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: decimals }).format(value);
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

/** Money keeps its sign in front of the currency: -R$ 2K, not R$ -2K. */
const money = (value: number, body: (abs: number) => string) => `${value < 0 ? "-" : ""}R$ ${body(Math.abs(value))}`;

/** Axis ticks and bar labels: R$ 1.26M, R$ 848K, 9.7K, 7.6%. */
export function formatShort(value: number, format: ChartFormat = "number"): string {
  if (format === "percent") return percent(value);
  if (format === "currency") return money(value, (abs) => compact(abs, abs >= MILLION ? 2 : 0));
  return compact(value, 1);
}

/** Hover cards: R$ 1,258,681, 11,115, 7.6%. Money is written as the app's tables write it. */
export function formatFull(value: number, format: ChartFormat = "number"): string {
  if (format === "percent") return percent(value);
  if (format === "currency") return money(value, (abs) => Math.round(abs).toLocaleString("en"));
  return value.toLocaleString("en", { maximumFractionDigits: 2 });
}

/** The value's share of the total (0–1), or null when a share means nothing (total zero or negative). */
export function shareOf(value: number, total: number): number | null {
  return total > 0 ? value / total : null;
}
