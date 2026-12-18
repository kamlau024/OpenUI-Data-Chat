"use client";

import { intelligentComponents } from "@openuidev/intelligent-ui-library";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { useChartStyle } from "@/components/chat/chart-style";
import { prepareRows } from "./prepare";
import { type ChartType, RechartsChart } from "./recharts-chart";

/** OpenUI's own Chart: its settings are the base of ours, and it draws when the visitor picks OpenUI. */
const openuiChart = intelligentComponents.find((c) => c.name === "Chart");
if (!openuiChart) throw new Error("OpenUI's intelligent UI library no longer has a Chart component");
const OpenUIChartView = openuiChart.component as React.ComponentType<{ props: Record<string, unknown> }>;

/**
 * OpenUI's settings, in the same order so every old answer still draws, with
 * one more `format` value. `format` now applies to every chart type.
 */
export const ChartSchema = (openuiChart.props as unknown as z.ZodObject<z.ZodRawShape>).extend({
  format: z.enum(["number", "percent", "currency"]).optional(),
});

export type ChartProps = {
  type: ChartType;
  data: Record<string, string | number>[];
  x?: string;
  series?: string[];
  format?: "number" | "percent" | "currency";
  stacked?: boolean;
  height?: number;
};

const DESCRIPTION =
  'Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format: "currency" shows values as Brazilian reais (use it for money), "percent" shows pie and donut slices as shares of the total, and on other charts marks values that are already percentages (7.6 means 7.6%), "number" plain values. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves.';

/**
 * Draws one chart in the visitor's chosen style. The OpenUI branch exists
 * only while visitors compare the two styles; remove it with the switch.
 */
export function ChartView({ props, size }: { props: ChartProps; size?: { width: number; height: number } }) {
  const style = useChartStyle();
  if (style === "openui") {
    return <OpenUIChartView props={{ ...props, format: props.format === "currency" ? "number" : props.format }} />;
  }
  const { rows, category, series } = prepareRows(props.data, props.x, props.series);
  return (
    <RechartsChart
      category={category}
      format={props.format}
      height={props.height}
      rows={rows}
      series={series}
      size={size}
      stacked={props.stacked === true}
      type={props.type}
    />
  );
}

export const Chart = defineComponent({
  name: "Chart",
  props: ChartSchema,
  description: DESCRIPTION,
  component: ({ props }) => <ChartView props={props as unknown as ChartProps} />,
});
