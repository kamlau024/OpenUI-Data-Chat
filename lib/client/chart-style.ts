import { STORAGE_PREFIX, type KeyValueStore } from "./threads-storage";

/**
 * How answer charts are drawn. Temporary: once Recharts is trusted, this
 * setting, its switch and OpenUI's chart go away (see
 * docs/superpowers/specs/2026-12-18-recharts-charts-design.md).
 */
export type ChartStyle = "recharts" | "openui";

export const DEFAULT_CHART_STYLE: ChartStyle = "recharts";
const KEY = `${STORAGE_PREFIX}:chart-style`;

const isChartStyle = (v: unknown): v is ChartStyle => v === "recharts" || v === "openui";

/** The visitor's chart style, kept in their browser. Anything missing or unreadable means Recharts. */
export function createChartStyleStore(store: KeyValueStore) {
  let current: ChartStyle | null = null; // also kept here, so a blocked store still switches for the visit

  return {
    get(): ChartStyle {
      if (current) return current;
      try {
        const saved = store.getItem(KEY);
        current = isChartStyle(saved) ? saved : DEFAULT_CHART_STYLE;
      } catch {
        current = DEFAULT_CHART_STYLE;
      }
      return current;
    },
    set(style: ChartStyle): void {
      current = style;
      try {
        store.setItem(KEY, style);
      } catch {
        // Storage full or blocked: the choice lasts until the tab closes.
      }
    },
  };
}

export type ChartStyleStore = ReturnType<typeof createChartStyleStore>;
