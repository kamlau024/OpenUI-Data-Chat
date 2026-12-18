---
title: OpenUIDataChat — Recharts charts with a temporary style switch
status: approved
date: 2026-12-18
claude_sessions:
  - "2026-12-18 · OpenUI Data Chat · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Recharts charts with a temporary style switch

**Goal:** answers draw their charts with Recharts, styled like the rest of the app (Kokonut). For a while, visitors can switch any chart back to OpenUI's own chart to compare the two styles.

## Why

OpenUI's chart looks plain: the model can set few options, money axes read "1.2M" with no R$, long category names get cut off, and the chart drawing package (`@openuidev/react-components`) has no number formatting. A throwaway mockup with the real "Top 10 categories" numbers showed what Recharts adds: rounded gradient bars, a highlighted leader, an average line, R$ on axes and labels, and a hover card with sales, units and share.

The switch exists to compare the two styles on real answers. **It is temporary.** Once the owner trusts the Recharts version, the switch and OpenUI's chart are removed and Recharts is the only style. So the switch must be cheap to delete.

## Goals

- Every `Chart(...)` in an answer draws with Recharts by default, for all six types the model can ask for: bar, line, area, pie, donut, scatter, with `stacked` and `height` kept.
- A new value for the existing `format` setting, `"currency"`, applies to every chart type and shows money as Brazilian reais. The model is told about it through the regenerated prompt.
- A switch, **Charts: Recharts | OpenUI**, changes how every chart on screen is drawn, including saved chats. The choice is remembered in the visitor's browser and starts as Recharts.
- Every thumbs up or down records which chart style was on screen, so Langfuse can compare the two.

## Non-goals

- New settings beyond `format: "currency"`. No titles (the model already writes a `Title` and a summary line above each chart), no colours, no annotations the model controls.
- Changing what the model writes for any other component.
- Charts with thousands of points. Query results stop at 200 rows.

## Anti-goals (a failure even if it works)

- Old answers, saved in visitors' browsers before this change, stop showing their charts. The new `Chart` must accept every line the old one accepted.
- The model starts writing worse answers, measured by `pnpm eval`, because of the prompt change.
- Removing the switch later means editing code all over the app.

## Decisions

### How it plugs in

`lib/ai/library.ts` stops re-exporting OpenUI's `library` unchanged. It builds the library with OpenUI's `createLibrary` from OpenUI's own components, with OpenUI's `Chart` replaced by ours. The root, functions and component groups stay OpenUI's. Our `Chart` keeps the name `Chart`, the same settings in the same order, and one more `format` value. `pnpm generate` rebuilds `lib/ai/generated/spec.json` from this file as it does today, so the prompt and the answer check (`renders`) learn `"currency"` automatically.

### Our Chart

- **Settings:** OpenUI's schema, with `format` widened to `"number" | "percent" | "currency"`. It always applies, not only to pie and donut.
- **Drawing:** our component reads the visitor's chart style. For OpenUI, it hands the same settings to OpenUI's `Chart` component, turning `"currency"` into `"number"` because OpenUI's chart has no money format. For Recharts, it draws with Recharts.
- **Recharts look (fixed in the component, not chosen by the model):**
  - Colours from the app's chart palette in `components/chat/theme.ts`, following light and dark mode.
  - Bars: rounded ends. A single-series bar chart highlights its largest bar with the indigo→fuchsia gradient and draws the rest in soft indigo. With many or long category names, bars lie horizontal.
  - A dashed average line on single-series bar charts.
  - Values with `"currency"` read "R$ 1.26M" on axes and labels and "R$ 1,258,681" in the hover card.
  - The hover card in the Kokonut style. For a single series it also shows the share of the total.
  - The entry animation runs once and does not replay when the column is resized or the chart switches style.
  - Pie and donut keep `format: "percent"` behaviour (slices as shares).
- **Rounding:** short labels show two decimals for millions (R$ 1.26M) and none below (R$ 848K).

### The switch

- In the header beside the dataset caption, as two small segments: **Recharts | OpenUI**. On phones, where the header is full, it moves into the Chats drawer.
- Stored in the browser under the app's existing storage prefix. A missing or unreadable value means Recharts.
- All switch code lives in a few files (the setting, the header control, the branch inside our `Chart`), so removing it later is a small, self-contained change.

### Ratings

The rating sent to `/api/feedback` gains a `chartStyle` field, `"recharts"` or `"openui"`. The server checks it and saves it with the `visitor_rating` score in Langfuse. A rating without it, from a tab opened before the deploy, is still accepted.

### Checks before shipping

- Unit tests for the settings (old lines still accepted, `"currency"` accepted), the money formatting, the stored switch value, and the rating's new field.
- `pnpm eval` passes as it does today, after the prompt is regenerated.
- In a browser, light and dark, at the widths of the wider layout: a bar chart, a line chart over months, a pie, and the same answers switched to OpenUI.

## Approaches considered

1. **Hand-built D3 charts.** Full control, but every chart type, axis, tooltip, legend and resize would be written from scratch: several hundred lines for what Recharts already provides. Kept in mind for one-of-a-kind graphics (a map of states), not for ordinary charts.
2. **Wrap OpenUI's chart and expose more of its options.** Cheapest, but its drawing package has no number formatting, so R$ on axes is impossible, and the look changes little.
3. **Recharts (chosen).** React draws, D3 does the maths underneath, and nearly every part can be styled or replaced. It covers the six chart types the model uses, and money formatting.

On the switch, the owner chose letting visitors compare both styles, starting on Recharts. On the prompt, the owner chose adding `format: "currency"` (one new value on a setting the model already knows) over leaving the model's output untouched. This tilts the comparison slightly toward Recharts, since OpenUI's chart ignores the new value.

## Left to the builder

- Exactly when bars turn horizontal (for example, more than six categories or a name longer than 14 characters).
- Whether to use shadcn's chart wrapper or plain Recharts with our own tooltip and colours.
- Line and area details: dots, curve style, gradient fill under areas.
