"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { type ChartStyle, type ChartStyleStore, DEFAULT_CHART_STYLE } from "@/lib/client/chart-style";
import { cn } from "@/lib/utils";

const ChartStyleContext = createContext<{ style: ChartStyle; setStyle: (style: ChartStyle) => void }>({
  style: DEFAULT_CHART_STYLE,
  setStyle: () => {},
});

/** Holds the visitor's chart style and writes each change through to their browser. */
export function ChartStyleProvider({ store, children }: { store: ChartStyleStore; children: React.ReactNode }) {
  const [style, setState] = useState<ChartStyle>(() => store.get());
  const setStyle = useCallback(
    (next: ChartStyle) => {
      store.set(next);
      setState(next);
    },
    [store],
  );
  return <ChartStyleContext.Provider value={{ style, setStyle }}>{children}</ChartStyleContext.Provider>;
}

/** The chart style to draw with: Recharts unless the visitor chose OpenUI. */
export function useChartStyle(): ChartStyle {
  return useContext(ChartStyleContext).style;
}

const OPTIONS: { value: ChartStyle; label: string }[] = [
  { value: "recharts", label: "Recharts" },
  { value: "openui", label: "OpenUI" },
];

/** Two small segments that switch every chart on screen between the two styles. */
export function ChartStyleSwitch({ className }: { className?: string }) {
  const { style, setStyle } = useContext(ChartStyleContext);
  return (
    <div aria-label="Chart style" className={cn("items-center gap-1.5 text-[12px] text-zinc-500", className)} role="group">
      <span>Charts:</span>
      <span className="inline-flex rounded-full border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-900">
        {OPTIONS.map((o) => (
          <button
            aria-pressed={style === o.value}
            className={cn(
              "rounded-full px-2 py-px transition-colors",
              style === o.value
                ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100",
            )}
            key={o.value}
            onClick={() => setStyle(o.value)}
            type="button"
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}
