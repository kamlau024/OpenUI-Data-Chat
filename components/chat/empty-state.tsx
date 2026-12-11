"use client";

import AISuggestions, { type Suggestion } from "@/components/kokonutui/ai-suggestions";

export const STARTERS: Suggestion[] = [
  { text: "What's total profit by region?", label: "Profit by region" },
  { text: "What are the top 10 products by sales?", label: "Top 10 products by sales" },
  { text: "Show monthly sales in 2017.", label: "Monthly sales in 2017" },
  { text: "Do discounts hurt profit?", label: "Do discounts hurt profit?" },
];

export function EmptyState({ onSend }: { onSend: (text: string) => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4">
      <div className="mb-6 text-center">
        <span aria-hidden className="mx-auto mb-3 block size-10 rounded-xl bg-[conic-gradient(from_200deg,#38bdf8,#6366f1,#d946ef,#38bdf8)]" />
        <h1 className="font-semibold text-[22px] tracking-tight">Ask anything about four years of sales</h1>
        <p className="text-[14px] text-zinc-500">Answers come back as charts and tables, with the SQL behind them.</p>
      </div>
      <AISuggestions
        className="min-h-0 max-w-xl"
        greeting="Try one of these, or ask your own"
        onSend={onSend}
        placeholder="Ask about the data…"
        suggestions={STARTERS}
      />
    </div>
  );
}
