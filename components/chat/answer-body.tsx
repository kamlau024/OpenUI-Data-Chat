"use client";

import { library } from "@/lib/ai/library";
import { createParser, Renderer } from "@openuidev/react-lang";
import { useMemo } from "react";
import AIToolCalls, { type ToolCallItem } from "@/components/kokonutui/ai-tool-calls";
import AITextLoading from "@/components/kokonutui/ai-text-loading";
import type { QueryActivity } from "@/lib/client/chat-view";
import { dropMissingData, reattachOrphans } from "@/lib/client/missing-data";
import { isProseAnswer } from "@/lib/client/prose";

const STATE: Record<QueryActivity["status"], ToolCallItem["state"]> = {
  streaming: "input-streaming",
  executing: "input-available",
  complete: "output-available",
  error: "output-error",
};

function toCall(q: QueryActivity): ToolCallItem {
  const view = q.view;
  const failed = q.status === "error" || view?.kind === "error";
  return {
    id: q.id,
    tool: "run_query",
    running: "Querying the data",
    done: "Ran run_query",
    detail: q.purpose || undefined,
    state: failed ? "output-error" : STATE[q.status],
    result: view?.kind === "result" ? `${view.rowCount} rows · ${view.durationMs} ms` : undefined,
    error: view?.kind === "error" ? view.error : undefined,
  };
}

let parser: ReturnType<typeof createParser> | undefined;
/**
 * A finished answer with the charts it wrote under other names put back, and
 * without the cards whose data it never wrote. While it streams, a missing
 * name may just not have arrived yet, so it stays as is.
 */
function finished(content: string, streaming: boolean): string {
  if (streaming || !content) return content;
  parser ??= createParser(library.toJSONSchema(), library.root);
  try {
    const first = parser.parse(content).meta;
    const reattached = reattachOrphans(content, first.unresolved, first.orphaned);
    return dropMissingData(reattached, parser.parse(reattached).meta.unresolved);
  } catch {
    return content;
  }
}

/** One answer: its queries (folding to one line), then the OpenUI-rendered response. */
export function AnswerBody({ content, queries, streaming }: { content: string; queries: QueryActivity[]; streaming: boolean }) {
  const response = useMemo(() => finished(content, streaming), [content, streaming]);
  return (
    <div className="flex flex-col gap-3">
      {queries.length > 0 ? <AIToolCalls calls={queries.map(toCall)} className="max-w-full" /> : null}
      {isProseAnswer(content) ? (
        // The model sometimes answers in plain sentences; OpenUI would draw nothing for them.
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{content.trim()}</p>
      ) : content ? (
        <Renderer isStreaming={streaming} library={library} response={response} />
      ) : streaming ? (
        <AITextLoading className="justify-start font-medium text-[14px] text-zinc-500 dark:text-zinc-400" interval={1800} texts={["Querying the data…", "Crunching the numbers…", "Picking a chart…"]} />
      ) : null}
    </div>
  );
}
