"use client";

import { useEffect, useRef } from "react";
import type { QueryActivity } from "@/lib/client/chat-view";
import { cn } from "@/lib/utils";
import { QueryView } from "./query-view";

export type LogEntry = { id: string; question: string; queries: QueryActivity[] };

const smooth = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/**
 * Every answer's queries, oldest first, like the chat. The active answer (the
 * one the chat is on, or the newest) is highlighted and scrolled to the top
 * whenever it changes; scrolling here by hand moves nothing else.
 */
export function AnswerLog({ entries, activeId }: { entries: LogEntry[]; activeId: string | null }) {
  const active = entries.some((e) => e.id === activeId) ? activeId : (entries.at(-1)?.id ?? null);
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (!active) return;
    const section = root.current?.querySelector<HTMLElement>(`[data-answer-id="${CSS.escape(active)}"]`);
    section?.scrollIntoView({ block: "start", behavior: first.current ? "auto" : smooth() });
    first.current = false;
  }, [active]);

  return (
    <div className="flex flex-col gap-3" ref={root}>
      {entries.map((entry, i) => {
        const isActive = entry.id === active;
        return (
          <section
            className={cn(
              "flex scroll-mt-3 flex-col gap-3 rounded-lg border-2 p-3 transition-colors",
              isActive
                ? "border-indigo-400 bg-white shadow-sm dark:border-indigo-400/70 dark:bg-zinc-950"
                : "border-transparent"
            )}
            data-active={isActive ? "true" : undefined}
            data-answer-id={entry.id}
            key={entry.id}
          >
            <header className="flex flex-col gap-1 border-zinc-200 border-b pb-2.5 dark:border-zinc-800">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-[11px] text-indigo-600 uppercase tracking-wide dark:text-indigo-400">Prompt:</span>
                <span className="shrink-0 text-[11px] text-zinc-400 tabular-nums">
                  {i + 1} of {entries.length}
                </span>
              </div>
              <p className="line-clamp-2 font-medium text-[13px] text-zinc-900 leading-snug dark:text-zinc-100" title={entry.question}>
                {entry.question || "Answer"}
              </p>
            </header>
            {entry.queries.length === 0 ? (
              <p className="text-[12.5px] text-zinc-500">This answer didn&apos;t query the data.</p>
            ) : (
              entry.queries.map((q, qi) => <QueryView index={qi} key={q.id} query={q} total={entry.queries.length} />)
            )}
          </section>
        );
      })}
    </div>
  );
}
