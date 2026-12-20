"use client";

import { useSystemThemeMode } from "@openuidev/react-ui";
import { useCallback, useId, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { darkTheme, lightTheme } from "@/components/chat/theme";
import { type ChartFormat, chartValueText, formatFull, formatShort, shareOf, showsShare } from "@/lib/charts/format";
import { barLayout, pieLayout, truncateLabel, valueAxis } from "./layout";
import { averageOf, type ChartRow } from "./prepare";

export type ChartType = "bar" | "line" | "area" | "pie" | "donut" | "scatter";

export type RechartsChartProps = {
  type: ChartType;
  rows: ChartRow[];
  category: string;
  series: string[];
  format?: ChartFormat;
  stacked?: boolean;
  height?: number;
  /** A fixed size instead of filling the column; used where there is no layout, such as tests. */
  size?: { width: number; height: number };
};

const DEFAULT_HEIGHT = 320;
const ANIMATION_MS = 700;
/** Bars lie down when there are many categories or long names, so every label fits. */
const HORIZONTAL_AFTER = 6;
const LONG_NAME = 14;

type Palette = { series: string[]; ink: string; muted: string; grid: string; card: string; border: string; average: string };

function paletteFor(mode: "light" | "dark"): Palette {
  const t = mode === "dark" ? darkTheme : lightTheme;
  const series = [t.intelligentChart1, t.intelligentChart2, t.intelligentChart3, t.intelligentChart4, t.intelligentChart5, t.intelligentChart6].map(
    (c) => c ?? "#6366f1",
  );
  return {
    series,
    ink: t.intelligentInk ?? "#18181b",
    muted: t.intelligentMuted ?? "#71717a",
    grid: t.intelligentBorder ?? "#e4e4e7",
    card: t.intelligentCanvas ?? "#ffffff",
    border: t.intelligentBorderStrong ?? "#d4d4d8",
    average: t.intelligentChart4 ?? "#f59e0b",
  };
}

/**
 * Animate the first drawing only: a resize or a style switch shouldn't replay it.
 * Animation is switched off when the first one ends, never part-way: Recharts
 * holds pie labels back until it hears the end, so cutting it short hides them.
 */
function useFirstDrawAnimation(): { animate: boolean; onAnimationEnd: () => void } {
  const [animate, setAnimate] = useState(true);
  const onAnimationEnd = useCallback(() => setAnimate(false), []);
  return { animate, onAnimationEnd };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

type TooltipEntry = { name?: string | number; value?: unknown; color?: string; payload?: ChartRow };

function HoverCard({
  active,
  payload,
  label,
  palette,
  format,
  type,
  total,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  palette: Palette;
  format?: ChartFormat;
  type: ChartType;
  total: number | null;
}) {
  if (!active || !payload?.length) return null;
  const title = label ?? payload[0].name;
  const single = payload.length === 1;
  const share = single && total !== null ? shareOf(num(payload[0].value), total) : null;
  return (
    <div className="rounded-xl px-3 py-2 text-[13px] shadow-lg" style={{ background: palette.card, border: `1px solid ${palette.border}`, color: palette.ink }}>
      {title !== undefined && title !== "" ? <div className="font-medium">{String(title)}</div> : null}
      <div className="mt-1 grid grid-cols-[auto_auto] gap-x-4 tabular-nums" style={{ color: palette.muted }}>
        {payload.map((p, i) => (
          <div className="contents" key={String(p.name)}>
            <span className="flex items-center gap-1.5">
              {single ? null : <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />}
              {String(p.name)}
            </span>
            <span className="text-right" style={{ color: palette.ink }}>
              {chartValueText(num(p.value), { type, format, axis: type === "scatter" && i === 0 ? "x" : "y" }, "full")}
            </span>
          </div>
        ))}
        {share !== null && showsShare(type, format) ? (
          <>
            <span>Share</span>
            <span className="text-right" style={{ color: palette.ink }}>
              {formatFull(share, "percent")} of total
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** An answer's chart, drawn with Recharts in the app's style. */
export function RechartsChart({ type, rows, category, series, format, stacked, height, size }: RechartsChartProps) {
  const mode = useSystemThemeMode();
  const palette = paletteFor(mode === "dark" ? "dark" : "light");
  const { animate, onAnimationEnd } = useFirstDrawAnimation();
  const gradientId = `chart-${useId().replace(/:/g, "")}`;
  // The card's measured width: one of three charts side by side gets about 200px.
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const onResize = useCallback((w: number) => setMeasured((prev) => (prev === w ? prev : w)), []);
  const width = size?.width ?? measured;
  if (!rows.length || !category || !series.length) return null;

  const plotHeight = size?.height ?? (typeof height === "number" && height > 0 ? height : DEFAULT_HEIGHT);
  const axisTick = { fill: palette.muted, fontSize: 12 };
  const short = (v: unknown) => chartValueText(num(v), { type, format }, "short");
  const axis = valueAxis(width, format);
  const colour = (i: number) => palette.series[i % palette.series.length];
  const singleTotal = series.length === 1 ? rows.reduce((sum, r) => sum + num(r[series[0]]), 0) : 0;
  const tooltip = (total: number | null) => (
    <Tooltip
      content={(p) => <HoverCard {...(p as object)} format={format} palette={palette} total={total} type={type} />}
      cursor={{ fill: palette.grid, opacity: 0.45 }}
      isAnimationActive={false}
    />
  );
  const legend = series.length > 1 ? <Legend iconSize={8} iconType="circle" wrapperStyle={{ fontSize: 12, color: palette.muted }} /> : null;

  const fit = (chart: React.ReactElement<{ width?: number; height?: number }>) =>
    size ? (
      <chart.type {...chart.props} height={size.height} width={size.width} />
    ) : (
      <ResponsiveContainer height={plotHeight} onResize={onResize} width="100%">
        {chart}
      </ResponsiveContainer>
    );

  if (type === "pie" || type === "donut") {
    const key = series[0];
    const total = singleTotal;
    // A label must be an SVG <text>; slivers under 4% get none so labels don't pile up.
    const { labels } = pieLayout(width);
    const sliceLabel = ({ x, y, textAnchor, value, percent }: { x?: number; y?: number; textAnchor?: string; value?: unknown; percent?: number }) => {
      if (x === undefined || y === undefined || (percent ?? 0) < 0.04) return null;
      const text = format === "percent" ? formatShort(percent ?? 0, "percent") : short(value);
      return (
        <text dominantBaseline="central" fill={palette.muted} fontSize={12} textAnchor={textAnchor as "start" | "middle" | "end"} x={x} y={y}>
          {text}
        </text>
      );
    };
    return fit(
      <PieChart>
        <Pie
          animationDuration={ANIMATION_MS}
          data={rows}
          dataKey={key}
          innerRadius={type === "donut" ? "55%" : 0}
          isAnimationActive={animate}
          onAnimationEnd={onAnimationEnd}
          label={labels ? sliceLabel : false}
          labelLine={false}
          nameKey={category}
          outerRadius={labels ? "80%" : "90%"}
          paddingAngle={type === "donut" ? 2 : 0}
          stroke={palette.card}
        >
          {rows.map((r, i) => (
            <Cell fill={colour(i)} key={String(r[category])} />
          ))}
        </Pie>
        {tooltip(total > 0 ? total : null)}
        <Legend iconSize={8} iconType="circle" wrapperStyle={{ fontSize: 12, color: palette.muted }} />
      </PieChart>,
    );
  }

  if (type === "scatter") {
    return fit(
      <ScatterChart margin={{ top: 12, right: 16, bottom: 8, left: 8 }}>
        <CartesianGrid stroke={palette.grid} strokeDasharray="3 4" />
        <XAxis axisLine={false} dataKey={category} name={category} tick={axisTick} tickLine={false} type="number" />
        <YAxis axisLine={false} tick={axisTick} tickFormatter={short} tickLine={false} type="number" hide={axis.hide} width={axis.width} />
        {tooltip(null)}
        {legend}
        {series.map((key, i) => (
          <Scatter animationDuration={ANIMATION_MS} data={rows} dataKey={key} fill={colour(i)} isAnimationActive={animate}
          onAnimationEnd={onAnimationEnd} key={key} name={key} />
        ))}
      </ScatterChart>,
    );
  }

  if (type === "line" || type === "area") {
    const Chart = type === "line" ? LineChart : AreaChart;
    const dots = rows.length <= 24;
    return fit(
      <Chart data={rows} margin={{ top: 12, right: 16, bottom: 8, left: 8 }}>
        {type === "area" ? (
          <defs>
            {series.map((key, i) => (
              <linearGradient id={`${gradientId}-${i}`} key={key} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={colour(i)} stopOpacity={0.35} />
                <stop offset="100%" stopColor={colour(i)} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
        ) : null}
        <CartesianGrid stroke={palette.grid} strokeDasharray="3 4" vertical={false} />
        <XAxis axisLine={false} dataKey={category} minTickGap={16} tick={axisTick} tickLine={false} />
        <YAxis axisLine={false} tick={axisTick} tickFormatter={short} tickLine={false} hide={axis.hide} width={axis.width} />
        {tooltip(null)}
        {legend}
        {series.map((key, i) =>
          type === "line" ? (
            <Line
              activeDot={{ r: 5 }}
              animationDuration={ANIMATION_MS}
              dataKey={key}
              dot={dots ? { r: 2.5, fill: colour(i), strokeWidth: 0 } : false}
              isAnimationActive={animate}
          onAnimationEnd={onAnimationEnd}
              key={key}
              stroke={colour(i)}
              strokeWidth={2.5}
              type="monotone"
            />
          ) : (
            <Area
              animationDuration={ANIMATION_MS}
              dataKey={key}
              fill={`url(#${gradientId}-${i})`}
              isAnimationActive={animate}
          onAnimationEnd={onAnimationEnd}
              key={key}
              stackId={stacked ? "stack" : undefined}
              stroke={colour(i)}
              strokeWidth={2}
              type="monotone"
            />
          ),
        )}
      </Chart>,
    );
  }

  // Bars.
  const single = series.length === 1;
  const names = rows.map((r) => String(r[category] ?? ""));
  const horizontal = rows.length > HORIZONTAL_AFTER || names.some((n) => n.length > LONG_NAME);
  const values = single ? rows.map((r) => num(r[series[0]])) : [];
  const leader = single ? values.indexOf(Math.max(...values)) : -1;
  const average = single ? averageOf(rows, series[0]) : null;
  const longest = Math.max(...names.map((n) => n.length), 4);
  const bars = barLayout({ width, longestName: longest, valueLabels: single });
  const label = (v: unknown) => (bars.maxLabelChars === null ? String(v) : truncateLabel(String(v), bars.maxLabelChars));
  const corner = 6;
  const radius: [number, number, number, number] = horizontal ? [0, corner, corner, 0] : [corner, corner, 0, 0];
  const barHeight = horizontal && !size ? Math.max(plotHeight, rows.length * 34 + 40) : plotHeight;
  const gradient = (
    <defs>
      <linearGradient id={gradientId} x1="0" x2={horizontal ? "1" : "0"} y1={horizontal ? "0" : "1"} y2="0">
        <stop offset="0%" stopColor={palette.series[0]} />
        <stop offset="100%" stopColor={palette.series[1]} />
      </linearGradient>
    </defs>
  );

  const chart = (
    <BarChart
      data={rows}
      layout={horizontal ? "vertical" : "horizontal"}
      margin={{ top: average !== null ? 22 : 12, right: horizontal ? bars.rightMargin : 16, bottom: 8, left: 8 }}
    >
      {gradient}
      <CartesianGrid horizontal={!horizontal} stroke={palette.grid} strokeDasharray="3 4" vertical={horizontal} />
      {horizontal ? (
        <>
          <XAxis axisLine={false} tick={axisTick} tickFormatter={short} tickLine={false} type="number" />
          <YAxis
            axisLine={false}
            dataKey={category}
            interval={0}
            tick={{ ...axisTick, fill: palette.ink }}
            tickFormatter={label}
            tickLine={false}
            type="category"
            width={bars.labelWidth} // long names wrap, and are cut short in narrow cards so the bars keep room
          />
        </>
      ) : (
        <>
          <XAxis axisLine={false} dataKey={category} interval={0} tick={axisTick} tickLine={false} />
          <YAxis axisLine={false} tick={axisTick} tickFormatter={short} tickLine={false} hide={axis.hide} width={axis.width} />
        </>
      )}
      {tooltip(single && singleTotal > 0 ? singleTotal : null)}
      {legend}
      {average !== null ? (
        <ReferenceLine
          label={{ value: `avg ${short(average)}`, position: horizontal ? "top" : "insideTopRight", fill: palette.average, fontSize: 11 }}
          stroke={palette.average}
          strokeDasharray="5 4"
          {...(horizontal ? { x: average } : { y: average })}
        />
      ) : null}
      {series.map((key, i) => (
        <Bar
          animationDuration={ANIMATION_MS}
          dataKey={key}
          fill={colour(i)}
          isAnimationActive={animate}
          onAnimationEnd={onAnimationEnd}
          key={key}
          maxBarSize={horizontal ? 24 : 48}
          radius={stacked && i < series.length - 1 ? 0 : radius}
          stackId={stacked ? "stack" : undefined}
        >
          {single
            ? rows.map((r, j) => <Cell fill={j === leader ? `url(#${gradientId})` : colour(0)} fillOpacity={j === leader ? 1 : 0.55} key={String(r[category])} />)
            : null}
          {single && horizontal && bars.valueLabels ? <LabelList dataKey={key} formatter={short} position="right" style={{ fill: palette.muted, fontSize: 12 }} /> : null}
        </Bar>
      ))}
    </BarChart>
  );

  return size ? (
    <BarChart {...chart.props} height={size.height} width={size.width} />
  ) : (
    <ResponsiveContainer height={barHeight} onResize={onResize} width="100%">
      {chart}
    </ResponsiveContainer>
  );
}
