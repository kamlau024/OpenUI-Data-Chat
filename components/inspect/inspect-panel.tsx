"use client";

import { useThread } from "@openuidev/react-headless";
import { useSelection } from "@/components/chat/selection";
import { groupAnswers, questionBefore } from "@/lib/client/chat-view";
import { AnswerLog } from "./answer-log";
import { DatasetView } from "./dataset-view";

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-2 flex justify-between text-[11px] text-zinc-400 uppercase tracking-wider">{children}</p>
);

export function InspectPanel() {
  const { messages, executingToolCallIds } = useThread();
  const { activeId } = useSelection();
  const answers = groupAnswers(messages, executingToolCallIds);

  if (answers.length === 0) {
    return (
      <div className="p-4">
        <Label>The dataset</Label>
        <DatasetView />
      </div>
    );
  }

  const entries = answers.map((a) => ({ id: a.id, question: questionBefore(messages, a), queries: a.queries }));

  return (
    <div className="flex flex-col gap-2 p-4">
      <Label>How this was answered</Label>
      <AnswerLog activeId={activeId} entries={entries} />
      <p className="px-3 text-[11.5px] text-zinc-400">Scroll the chat or click an answer to follow its queries.</p>
    </div>
  );
}
