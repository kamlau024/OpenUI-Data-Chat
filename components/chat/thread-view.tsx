"use client";

import { useThread, type AssistantMessage, type Message } from "@openuidev/react-headless";
import { useMemo } from "react";
import AIChat, { type ChatMessage } from "@/components/kokonutui/ai-chat";
import { chatStatus, errorText, queriesFor, retryPlan, toCsv, type QueryActivity } from "@/lib/client/chat-view";
import { AnswerBody } from "./answer-body";
import { EmptyState } from "./empty-state";
import { useSelection } from "./selection";

const textOf = (m: Message) => (typeof m.content === "string" ? m.content : "");

export function ThreadView() {
  const { messages, isRunning, threadError, executingToolCallIds, processMessage, cancelMessage, deleteMessage } =
    useThread();
  const { selectedId, select } = useSelection();

  const send = (text: string) => {
    if (isRunning || !text.trim()) return;
    select(null); // follow the new answer
    void processMessage({ role: "user", content: text.trim() });
  };

  // Queries behind each answer, keyed by message id.
  const queries = useMemo(() => {
    const map = new Map<string, QueryActivity[]>();
    for (const m of messages) {
      if (m.role === "assistant") map.set(m.id, queriesFor(m as AssistantMessage, messages, executingToolCallIds));
    }
    return map;
  }, [messages, executingToolCallIds]);

  const chatMessages: ChatMessage[] = messages.flatMap((m): ChatMessage[] => {
    if (m.role === "user") return [{ id: m.id, role: "user", text: textOf(m) }];
    if (m.role !== "assistant") return [];
    const last = queries.get(m.id)?.findLast((q) => q.view?.kind === "result")?.view;
    return [{ id: m.id, role: "assistant", text: textOf(m), copyText: last?.kind === "result" ? toCsv(last) : "" }];
  });

  const retry = (id: string) => {
    const plan = retryPlan(messages, id);
    if (!plan) return;
    for (const mid of plan.remove) deleteMessage(mid);
    send(plan.question);
  };

  if (messages.length === 0 && !isRunning) return <EmptyState onSend={send} />;

  const latestAnswer = chatMessages.findLast((m) => m.role === "assistant")?.id ?? null;

  return (
    <AIChat
      className="mx-auto h-full max-w-3xl"
      errorText={errorText(threadError)}
      messages={chatMessages}
      onRetry={retry}
      onSelect={(id) => select(id)}
      onSend={send}
      onStop={cancelMessage}
      placeholder="Ask about the data…"
      renderReply={(m, streaming) => <AnswerBody content={m.text} queries={queries.get(m.id) ?? []} streaming={streaming} />}
      selectedId={selectedId ?? latestAnswer}
      status={chatStatus({ isRunning, messages, hasError: Boolean(threadError) })}
      thinkingLabel="Querying the orders table…"
    />
  );
}
