---
title: OpenUIDataChat — Recharts charts implementation plan
status: implemented
date: 2026-12-18
claude_sessions:
  - "2026-12-18 · OpenUI Data Chat · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Recharts Charts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Answers draw their charts with Recharts in the app's style, the model can mark money with `format: "currency"`, and a temporary switch lets visitors compare with OpenUI's chart.

**Architecture:** Our own `Chart` component replaces OpenUI's in the library built in `lib/ai/library.ts`. It keeps OpenUI's settings, adds one `format` value, and draws with Recharts or hands off to OpenUI's `Chart` depending on a chart-style setting kept in the browser. Ratings carry the style to Langfuse.

**Tech Stack:** Next.js 16, React 19, `@openuidev/react-lang` (`defineComponent`, `createLibrary`), `@openuidev/intelligent-ui-library` 0.0.5, Recharts 3.11.3, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-recharts-charts-design.md`

## Global Constraints

- Component name stays `Chart`; settings stay in OpenUI's order: `type, data, x, series, format, stacked, height`. Every line the old `Chart` accepted must still be accepted.
- `format` is `"number" | "percent" | "currency"` and applies to every chart type.
- Money: short labels `R$ 1.26M` (two decimals from one million up), `R$ 848K` (none below); hover card `R$ 1,258,681`.
- Chart style values are `"recharts"` and `"openui"`; anything missing or unreadable means `"recharts"`. Stored under `${STORAGE_PREFIX}:chart-style`.
- Switch label: **Recharts | OpenUI**, in the header beside the dataset caption; in the Chats drawer on phones.
- Rating body gains optional `chartStyle: "recharts" | "openui"`; ratings without it stay valid.
- All switch code lives in `lib/client/chart-style.ts`, `components/chat/chart-style.tsx` and the branch in `components/charts/chart.tsx`, so removing it later touches only those plus two call sites.
- New dependency: `recharts@3.11.3` only. No shadcn chart wrapper (builder's call, recorded here).
- Commits use the noreply email and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A chart while the answer is still streaming:** rows arrive part-written, a series key is missing from some rows, or `data` is briefly not an array. The chart draws what it has and never throws (Task 3 test `prepareRows tolerates half-streamed rows`).
2. **Text in a number column:** the prompt asks for "R$ 108.4k" style in chart labels, so the model may put strings like `"R$ 108.4k"` in a series. Those points count as missing, not as a crash or NaN on the axis (Task 3 test `prepareRows drops non-numeric series values`).
3. **No data or one row:** an empty chart draws nothing, and one bar draws without an average line (Task 3 tests).
4. **Storage blocked or corrupt:** the switch still works for the visit, and a stored value like `"plotly"` reads as Recharts (Task 2 tests).
5. **Shares that can't be computed:** a total of zero or negative values gives no "NaN%" in the hover card; the share line is left out (Task 1 test `shareOf returns null when the total isn't positive`).

---

### Task 1: Money and number formatting

**Files:**
- Create: `lib/charts/format.ts`
- Test: `tests/charts/format.test.ts`

**Interfaces:**
- Produces: `type ChartFormat = "number" | "percent" | "currency"`; `formatShort(value: number, format?: ChartFormat): string`; `formatFull(value: number, format?: ChartFormat): string`; `shareOf(value: number, total: number): number | null` (fraction 0–1).

- [ ] **Step 1: Write the failing tests**

```ts
it("shortens money with two decimals from a million", () => {
  expect(formatShort(1258681.34, "currency")).toBe("R$ 1.26M");
  expect(formatShort(847640, "currency")).toBe("R$ 848K");
  expect(formatShort(0, "currency")).toBe("R$ 0");
});
it("writes money in full for the hover card", () => expect(formatFull(1258681.34, "currency")).toBe("R$ 1,258,681"));
it("shortens plain numbers without a currency sign", () => expect(formatShort(9670, "number")).toBe("9.7K"));
it("shows percent values with one decimal", () => expect(formatFull(0.076, "percent")).toBe("7.6%"));
it("shareOf returns null when the total isn't positive", () => {
  expect(shareOf(5, 0)).toBeNull();
  expect(shareOf(5, -10)).toBeNull();
  expect(shareOf(25, 100)).toBe(0.25);
});
```

`formatShort(9670, "number")` uses one decimal below a million so counts stay readable. `"percent"` treats the value as a fraction.

- [ ] **Step 2: Run** `pnpm vitest run tests/charts/format.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** with `Intl.NumberFormat("en", { notation: "compact" })` and `"R$ "` as a prefix (the app writes R$ 1,258,681 elsewhere, so no pt-BR separators).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(charts): money and number formatting for charts`.

### Task 2: The chart-style setting and switch

**Files:**
- Create: `lib/client/chart-style.ts`, `components/chat/chart-style.tsx`
- Modify: `components/chat/app-shell.tsx` (provider; switch in the Chats drawer), `components/chat/header.tsx` (switch beside the dataset caption, `hidden md:flex`)
- Test: `tests/client/chart-style.test.ts`, `tests/client/header.test.tsx`

**Interfaces:**
- Consumes: `KeyValueStore`, `STORAGE_PREFIX`, `safeStore` from `lib/client/threads-storage.ts`.
- Produces: `type ChartStyle = "recharts" | "openui"`; `createChartStyleStore(store: KeyValueStore): { get(): ChartStyle; set(style: ChartStyle): void }`; `ChartStyleProvider({ store, children })`; `useChartStyle(): ChartStyle` (returns `"recharts"` outside a provider); `ChartStyleSwitch({ className? })`, two buttons with `aria-pressed`.

- [ ] **Step 1: Write the failing tests**

```ts
it("starts on Recharts", () => expect(createChartStyleStore(memoryStore()).get()).toBe("recharts"));
it("remembers the choice", () => {
  const store = memoryStore();
  createChartStyleStore(store).set("openui");
  expect(createChartStyleStore(store).get()).toBe("openui");
  expect(store.getItem(`${STORAGE_PREFIX}:chart-style`)).toBe("openui");
});
it("reads an unknown value as Recharts", () =>
  expect(createChartStyleStore(memoryStore({ [`${STORAGE_PREFIX}:chart-style`]: "plotly" })).get()).toBe("recharts"));
it("keeps working when storage throws", () => {
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} };
  const s = createChartStyleStore(broken);
  s.set("openui");
  expect(s.get()).toBe("openui");
});
```

In `header.test.tsx`: `it("offers the chart-style switch", …)` asserts the markup contains `Recharts` and `OpenUI` and one `aria-pressed="true"`. Reuse the `memoryStore` helper from `tests/client/ratings.test.ts` (move it to `tests/fixtures/memory-store.ts` if it isn't shared yet).

- [ ] **Step 2: Run** `pnpm vitest run tests/client/chart-style.test.ts tests/client/header.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** The store keeps the last value in memory as well, so a throwing store still switches for the visit. The provider holds the style in React state and writes through to the store. `Header` renders `ChartStyleSwitch` with no new props.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(charts): remember the visitor's chart style, with a header switch`.

### Task 3: Our Chart, its settings and the library

**Files:**
- Create: `components/charts/chart.tsx` (`defineComponent` `Chart` that branches on style), `components/charts/prepare.ts` (rows, series, category, average, highlight), `components/charts/recharts-chart.tsx`
- Modify: `lib/ai/library.ts`, `package.json` (`recharts@3.11.3`), regenerated `lib/ai/generated/spec.json`
- Test: `tests/charts/prepare.test.ts`, `tests/charts/chart.test.tsx`, `tests/ai/library.test.ts`

**Interfaces:**
- Consumes: Task 1 formatters; Task 2 `useChartStyle()`; `lightTheme`/`darkTheme` from `components/chat/theme.ts`; the theme mode the app already computes (`useSystemThemeMode` from `@openuidev/react-ui`).
- Produces: `ChartSchema` (OpenUI's chart props with `format` widened); `prepareRows(data: unknown, x?: string, series?: string[]): { rows: Record<string, string | number>[]; category: string; series: string[] }`; `averageOf(rows, key): number | null`; `library` and `promptOptions` exported from `lib/ai/library.ts` as today.

- [ ] **Step 1: Write the failing tests**

`tests/charts/prepare.test.ts`:

```ts
it("prepareRows tolerates half-streamed rows", () => {
  const r = prepareRows([{ category: "A", sales: 10 }, { category: "B" }, null, "x"], undefined, undefined);
  expect(r.category).toBe("category");
  expect(r.series).toEqual(["sales"]);
  expect(r.rows).toHaveLength(2);
});
it("prepareRows drops non-numeric series values", () => {
  const r = prepareRows([{ c: "A", v: "R$ 108.4k" }, { c: "B", v: 5 }], "c", ["v"]);
  expect(r.rows.map((x) => x.v)).toEqual([undefined, 5]);
});
it("prepareRows returns nothing for data that isn't a list", () => expect(prepareRows(undefined).rows).toEqual([]));
it("averageOf skips the line for a single row", () => expect(averageOf([{ c: "A", v: 3 }], "v")).toBeNull());
```

`tests/ai/library.test.ts`, using `createParser` with `lib/ai/generated/spec.json` the way `lib/observability/scores.ts` does:

```ts
it("still accepts every old Chart line", () => {
  for (const line of [
    'Chart("bar", rows, "category", ["sales"], "number", false, 320)',
    'Chart("pie", rows, "method", ["share"], "percent")',
    'Chart("line", rows)',
  ]) expect(errorsIn(`root = Col([c])\nc = ${line}\nrows = [{"category":"A","sales":1}]`)).toEqual([]);
});
it("accepts the currency format", () =>
  expect(errorsIn('root = Col([c])\nc = Chart("bar", rows, "category", ["sales"], "currency")\nrows = [{"category":"A","sales":1}]')).toEqual([]));
it("tells the model what currency means", () => expect(chartSignature()).toContain('"currency"'));
```

`tests/charts/chart.test.tsx` renders with `renderToStaticMarkup`, a fixed size (Recharts 3 `ResponsiveContainer` `initialDimension={{ width: 800, height: 320 }}`), and `ChartStyleProvider` around it:
- `it("draws every chart type with Recharts")`: each of the six types gives markup containing `recharts-` without throwing.
- `it("shows money on the axis")`: a currency bar chart's markup contains `R$`.
- `it("hands off to OpenUI's chart when chosen")`: with style `openui`, markup contains no `recharts-`.

- [ ] **Step 2: Run** `pnpm vitest run tests/charts tests/ai/library.test.ts`. Expected: FAIL.
- [ ] **Step 3: Install** `pnpm add recharts@3.11.3`.
- [ ] **Step 4: Implement.**
  - `ChartSchema`: take OpenUI's `Chart` from `intelligentComponents` (its `props`) and `.extend` `format` with the three values. Description: OpenUI's text, with the `format` sentence replaced by: `format: "currency" shows values as Brazilian reais (use it for money), "percent" shows pie and donut slices as shares, "number" plain values.`
  - `library.ts`: `createLibrary({ root: "Col", components: intelligentComponents.map(swap Chart), functions: library.functions, componentGroups })`, with OpenUI's `library` imported under another name. Keep exporting `promptOptions` unchanged.
  - `chart.tsx`: `useChartStyle()`; `"openui"` renders OpenUI's own `Chart` component with `format: "currency"` turned into `"number"`; otherwise `<RechartsChart>`.
  - `recharts-chart.tsx`, the look from the spec: palette from `theme.ts` (`intelligentChart1…6`) by mode; rounded bars; single-series bars highlight the largest with an `intelligentChart1→intelligentChart2` gradient, the rest at 55% opacity; dashed average `ReferenceLine` on single-series bars when `averageOf` isn't null; horizontal bars when there are more than 6 categories or any name is longer than 14 characters; axis ticks `formatShort`, hover card `formatFull` plus a share line from `shareOf` for single series; pie and donut honour `percent`; `stacked` for bar and area; `height` default 320; `isAnimationActive` only on first mount (keep it off after a resize or a style switch).
- [ ] **Step 5: Regenerate** with `pnpm generate`, then run the tests. Expected: PASS.
- [ ] **Step 6: Commit** `feat(charts): draw answer charts with Recharts and add the currency format`.

### Task 4: Ratings carry the chart style

**Files:**
- Modify: `lib/client/ratings.ts`, `components/chat/thread-view.tsx`, `app/api/feedback/route.ts`
- Test: `tests/client/ratings.test.ts`, `tests/api/feedback.test.ts`

**Interfaces:**
- Consumes: Task 2 `ChartStyle`, `useChartStyle()`.
- Produces: `createRatingSender(fetcher)` returns `(rating: Rating, chartStyle?: ChartStyle) => void`; the POST body is `{ traceId, value, chartStyle? }`.

- [ ] **Step 1: Write the failing tests**
  - `ratings.test.ts` `it("sends the chart style with the rating")`: the fetcher's parsed body equals `{ traceId, value: "up", chartStyle: "openui" }`.
  - `feedback.test.ts` `it("saves the chart style with the score")`: `score.create` is called with `metadata: { chartStyle: "recharts" }`. `it("accepts a rating without a chart style")`: status 204, no metadata. `it("rejects an unknown chart style")`: `chartStyle: "plotly"` gives 400.
- [ ] **Step 2: Run** `pnpm vitest run tests/client/ratings.test.ts tests/api/feedback.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `bodySchema` gains `chartStyle: z.enum(["recharts", "openui"]).optional()`; `score.create` gets `metadata` only when it is present. `thread-view.tsx` passes `useChartStyle()` to `sendRating`. Check that the installed Langfuse client's `score.create` accepts `metadata`; if it doesn't, use `comment: "chart: recharts"` and record a ruling.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(charts): record which chart style a rating was given under`.

### Task 5: Check it end to end and open the pull request

**Files:**
- Modify: `README.md` (one line under "What it shows" about the switch and that it's temporary), `docs/superpowers/plans/2026-12-18-recharts-charts.md` (status)

- [ ] **Step 1: Run** `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Expected: all pass.
- [ ] **Step 2: Run** `pnpm eval` against `pnpm dev`. Expected: 13/13 pass, as before the change.
- [ ] **Step 3: Browser check** in Chrome at 1280, 1440 and 1920 wide, light and dark: "Top 10 categories" (bars, horizontal, R$, highlighted leader, average line), "Monthly sales trend" (line), "How do customers pay?" (pie or donut). Switch to OpenUI and back: the same answers redraw, the choice survives a reload, and no console errors appear. Rate one answer and confirm the request body carries `chartStyle`.
- [ ] **Step 4: Commit, push and open the PR** with the summary, the eval and test results, and screenshots described in words. Don't merge.
