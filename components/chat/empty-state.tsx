"use client";

import AISuggestions, { type Suggestion } from "@/components/kokonutui/ai-suggestions";
import { DATASET } from "@/lib/data/dataset";
import { Logo } from "./logo";
import { RecordingNotice } from "./recording-notice";

export const STARTERS: Suggestion[] = DATASET.starters;

export function EmptyState({ getPrompts, onSend, recording }: { getPrompts: () => string[]; onSend: (text: string) => void; recording: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4">
      <div className="mb-6 text-center">
        <Logo className="mx-auto mb-3 size-12" />
        <h1 className="font-semibold text-[22px] tracking-tight">Ask anything about 100,000 online orders</h1>
        <p className="text-[14px] text-zinc-500">Answers come back as charts and tables, with the SQL behind them.</p>
      </div>
      <AISuggestions
        className="min-h-0 max-w-2xl"
        getPrompts={getPrompts}
        greeting="Try one of these, or ask your own"
        onSend={onSend}
        placeholder="Ask about the data…"
        suggestions={STARTERS}
      />
      {recording ? <RecordingNotice /> : null}
    </div>
  );
}
