"use client";

import { useThread, type Message } from "@openuidev/react-headless";
import { useMemo } from "react";
import AIChat, { type ChatMessage } from "@/components/kokonutui/ai-chat";
import { chatStatus, errorText, followUpTarget, groupAnswers, retryPlan, toCsv } from "@/lib/client/chat-view";
import type { PromptHistory } from "@/lib/client/prompt-history";
import type { SuggestionCache } from "@/lib/client/suggestions";
import { AnswerBody } from "./answer-body";
import { EmptyState } from "./empty-state";
import { FollowUpPills } from "./follow-up-pills";
import { useSelection } from "./selection";
import { useFollowUps } from "./use-follow-ups";

const textOf = (m: Message) => (typeof m.content === "string" ? m.content : "");

export function ThreadView({ promptHistory, suggestionCache }: { promptHistory: PromptHistory; suggestionCache: SuggestionCache }) {
  const { messages, isRunning, threadError, executingToolCallIds, processMessage, cancelMessage, deleteMessage } =
    useThread();
  const { selectedId, select } = useSelection();

  const send = (text: string) => {
    if (isRunning || !text.trim()) return;
    select(null); // follow the new answer
    promptHistory.add(text.trim());
    void processMessage({ role: "user", content: text.trim() });
  };

  // One answer per turn, however many assistant steps it took.
  const answers = useMemo(() => groupAnswers(messages, executingToolCallIds), [messages, executingToolCallIds]);
  const byId = new Map(answers.map((a) => [a.id, a]));

  const chatMessages: ChatMessage[] = messages.flatMap((m): ChatMessage[] => {
    if (m.role === "user") return [{ id: m.id, role: "user", text: textOf(m) }];
    const answer = byId.get(m.id);
    if (!answer) return []; // tool results and later steps of a grouped answer
    const last = answer.queries.findLast((q) => q.view?.kind === "result")?.view;
    return [{ id: answer.id, role: "assistant", text: answer.content, copyText: last?.kind === "result" ? toCsv(last) : "" }];
  });

  const followUps = useFollowUps(followUpTarget(messages, { isRunning, hasError: Boolean(threadError) }), suggestionCache);

  const retry = (id: string) => {
    const plan = retryPlan(messages, id);
    if (!plan) return;
    for (const mid of plan.remove) deleteMessage(mid);
    send(plan.question);
  };

  if (messages.length === 0 && !isRunning) return <EmptyState getPrompts={promptHistory.list} onSend={send} />;

  const latestAnswer = chatMessages.findLast((m) => m.role === "assistant")?.id ?? null;

  return (
    <AIChat
      aboveComposer={<FollowUpPills onPick={send} suggestions={followUps} />}
      className="mx-auto h-full max-w-3xl"
      errorText={errorText(threadError)}
      getPrompts={promptHistory.list}
      messages={chatMessages}
      onRetry={retry}
      onSelect={(id) => select(id)}
      onSend={send}
      onStop={cancelMessage}
      placeholder="Ask about the data…"
      renderReply={(m, streaming) => <AnswerBody content={m.text} queries={byId.get(m.id)?.queries ?? []} streaming={streaming} />}
      selectedId={selectedId ?? latestAnswer}
      status={chatStatus({ isRunning, messages, hasError: Boolean(threadError) })}
      thinkingLabel="Querying the data…"
    />
  );
}
