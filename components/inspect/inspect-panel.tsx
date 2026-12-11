"use client";

import { useThread } from "@openuidev/react-headless";
import { useSelection } from "@/components/chat/selection";
import { groupAnswers } from "@/lib/client/chat-view";
import { DatasetView } from "./dataset-view";
import { QueryView } from "./query-view";

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-2 flex justify-between text-[11px] text-zinc-400 uppercase tracking-wider">{children}</p>
);

export function InspectPanel() {
  const { messages, executingToolCallIds } = useThread();
  const { selectedId } = useSelection();
  const answers = groupAnswers(messages, executingToolCallIds);

  if (answers.length === 0) {
    return (
      <div className="p-4">
        <Label>The dataset</Label>
        <DatasetView />
      </div>
    );
  }

  const index = Math.max(0, selectedId ? answers.findIndex((a) => a.id === selectedId) : answers.length - 1);
  const queries = (answers[index] ?? answers.at(-1)!).queries;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Label>
        <span>How this was answered</span>
        <span>
          {index + 1} of {answers.length}
        </span>
      </Label>
      {queries.length === 0 ? (
        <p className="text-[12.5px] text-zinc-500">This answer didn&apos;t query the data.</p>
      ) : (
        queries.map((q, i) => <QueryView index={i} key={q.id} query={q} total={queries.length} />)
      )}
      <p className="text-[11.5px] text-zinc-400">Click any answer to inspect its queries.</p>
    </div>
  );
}
