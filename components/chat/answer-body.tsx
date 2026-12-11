"use client";

import { library } from "@openuidev/intelligent-ui-library";
import { Renderer } from "@openuidev/react-lang";
import AIToolCalls, { type ToolCallItem } from "@/components/kokonutui/ai-tool-calls";
import AITextLoading from "@/components/kokonutui/ai-text-loading";
import type { QueryActivity } from "@/lib/client/chat-view";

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
    running: "Querying the orders table",
    done: "Ran run_query",
    detail: q.purpose || undefined,
    state: failed ? "output-error" : STATE[q.status],
    result: view?.kind === "result" ? `${view.rowCount} rows · ${view.durationMs} ms` : undefined,
    error: view?.kind === "error" ? view.error : undefined,
  };
}

/** One answer: its queries (folding to one line), then the OpenUI-rendered response. */
export function AnswerBody({ content, queries, streaming }: { content: string; queries: QueryActivity[]; streaming: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {queries.length > 0 ? <AIToolCalls calls={queries.map(toCall)} className="max-w-full" /> : null}
      {content ? (
        <Renderer isStreaming={streaming} library={library} response={content} />
      ) : streaming ? (
        <AITextLoading className="justify-start font-medium text-[14px] text-zinc-500 dark:text-zinc-400" interval={1800} texts={["Querying the orders table…", "Crunching the numbers…", "Picking a chart…"]} />
      ) : null}
    </div>
  );
}
