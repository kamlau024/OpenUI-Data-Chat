import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartView } from "@/components/charts/chart";
import { ChartStyleProvider } from "@/components/chat/chart-style";
import { type ChartStyle, createChartStyleStore } from "@/lib/client/chart-style";
import type { KeyValueStore } from "@/lib/client/threads-storage";

function storeWith(style: ChartStyle) {
  const data = new Map<string, string>();
  const kv: KeyValueStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
  const store = createChartStyleStore(kv);
  store.set(style);
  return store;
}

const rows = [
  { category: "Health & beauty", sales: 1258681.34, units: 9670 },
  { category: "Watches & gifts", sales: 1205005.68, units: 5991 },
  { category: "Bed, bath & table", sales: 1036988.68, units: 11115 },
];

type Props = Parameters<typeof ChartView>[0]["props"];
const draw = (props: Props, style: ChartStyle = "recharts") =>
  renderToStaticMarkup(
    <ChartStyleProvider store={storeWith(style)}>
      <ChartView props={props} size={{ width: 800, height: 320 }} />
    </ChartStyleProvider>,
  );

describe("ChartView", () => {
  it("draws every chart type with Recharts", () => {
    for (const type of ["bar", "line", "area", "pie", "donut"] as const) {
      expect(draw({ type, data: rows, x: "category", series: ["sales"] }), type).toContain("recharts-");
    }
    const points = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
    expect(draw({ type: "scatter", data: points, x: "x", series: ["y"] })).toContain("recharts-");
  });

  // Recharts 3 draws its SVG only after mounting, so server markup holds the wrapper alone.
  // These tests prove our part runs without throwing; axis labels are checked in a real browser.
  it("draws half-streamed and text-valued data without throwing", () => {
    const partial = [{ category: "A", sales: 10 }, { category: "B" }, null, { category: "C", sales: "R$ 108.4k" }] as unknown as Props["data"];
    for (const type of ["bar", "line", "area", "pie", "donut", "scatter"] as const) {
      expect(() => draw({ type, data: partial, format: "currency" }), type).not.toThrow();
    }
  });

  it("draws a single bar without an average line", () => {
    expect(() => draw({ type: "bar", data: [{ category: "A", sales: 1 }] })).not.toThrow();
  });

  it("hands off to OpenUI's chart when chosen", () => {
    const html = draw({ type: "bar", data: rows, x: "category", series: ["sales"], format: "currency" }, "openui");
    expect(html).not.toContain("recharts-");
    expect(html.length).toBeGreaterThan(0);
  });

  it("draws nothing for empty data", () => {
    expect(draw({ type: "bar", data: [] })).toBe("");
  });
});
