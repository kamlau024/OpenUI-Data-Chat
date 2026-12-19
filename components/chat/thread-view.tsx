"use client";

import { useThread, type Message } from "@openuidev/react-headless";
import { useMemo, useSyncExternalStore } from "react";
import AIChat, { type ChatMessage, type Feedback } from "@/components/kokonutui/ai-chat";
import { answerInView, nextActive } from "@/lib/client/answer-in-view";
import { type Answer, answerKey, chatStatus, errorText, followUpTarget, groupAnswers, questionBefore, retryPlan, toCsv } from "@/lib/client/chat-view";
import type { PromptHistory } from "@/lib/client/prompt-history";
import { type Ratings, sendRating } from "@/lib/client/ratings";
import type { SuggestionCache } from "@/lib/client/suggestions";
import { AnswerBody } from "./answer-body";
import { useChartStyle } from "./chart-style";
import { EmptyState } from "./empty-state";
import { FollowUpPills } from "./follow-up-pills";
import { RecordingNotice } from "./recording-notice";
import { useSelection } from "./selection";
import { useFollowUps } from "./use-follow-ups";

const textOf = (m: Message) => (typeof m.content === "string" ? m.content : "");

export function ThreadView({
  promptHistory,
  ratings,
  recording,
  suggestionCache,
}: {
  promptHistory: PromptHistory;
  ratings: Ratings;
  recording: boolean;
  suggestionCache: SuggestionCache;
}) {
  const { messages, isRunning, threadError, executingToolCallIds, processMessage, cancelMessage, deleteMessage } =
    useThread();
  const { selectedId, select, activeId, view } = useSelection();
  useSyncExternalStore(ratings.subscribe, ratings.version);

  const send = (text: string) => {
    if (isRunning || !text.trim()) return;
    select(null); // follow the new answer
    promptHistory.add(text.trim());
    void processMessage({ role: "user", content: text.trim() });
  };

  // One answer per turn, however many assistant steps it took.
  const answers = useMemo(() => groupAnswers(messages, executingToolCallIds), [messages, executingToolCallIds]);
  const byId = new Map(answers.map((a) => [a.id, a]));

  const chartStyle = useChartStyle();

  const keyOf = (a: Answer) => answerKey(questionBefore(messages, a), a.content);

  const chatMessages: ChatMessage[] = messages.flatMap((m): ChatMessage[] => {
    if (m.role === "user") return [{ id: m.id, role: "user", text: textOf(m) }];
    const answer = byId.get(m.id);
    if (!answer) return []; // tool results and later steps of a grouped answer
    const last = answer.queries.findLast((q) => q.view?.kind === "result")?.view;
    const recorded = ratings.get(keyOf(answer));
    return [{
      id: answer.id,
      role: "assistant",
      text: answer.content,
      copyText: last?.kind === "result" ? toCsv(last) : "",
      rating: recorded ? recorded.value : false, // no thumbs under an answer that wasn't recorded
    }];
  });

  const followUps = useFollowUps(followUpTarget(messages, { isRunning, hasError: Boolean(threadError) }), suggestionCache);

  const retry = (id: string) => {
    const plan = retryPlan(messages, id);
    if (!plan) return;
    for (const mid of plan.remove) deleteMessage(mid);
    send(plan.question);
  };

  const rate = (id: string, value: Feedback) => {
    const answer = byId.get(id);
    if (!answer) return;
    ratings.rate(keyOf(answer), value);
    const rating = ratings.get(keyOf(answer));
    if (rating) sendRating(rating, chartStyle);
  };

  if (messages.length === 0 && !isRunning) {
    return <EmptyState getPrompts={promptHistory.list} onSend={send} recording={recording} />;
  }

  const latestAnswer = chatMessages.findLast((m) => m.role === "assistant")?.id ?? null;

  return (
    <div className="flex h-full flex-col">
      <AIChat
        aboveComposer={<FollowUpPills onPick={send} suggestions={followUps} />}
        className="mx-auto min-h-0 max-w-6xl flex-1"
        errorText={errorText(threadError)}
        getPrompts={promptHistory.list}
        messages={chatMessages}
        onFeedback={rate}
        onRetry={retry}
        onSelect={(id) => select(id)}
        onViewAnswer={(boxes, height) => {
          // Only the chat drives the panel: the answer read here becomes the panel's.
          const next = nextActive(answerInView(boxes, height * 0.4), latestAnswer, activeId);
          if (next !== undefined) view(next);
        }}
        onSend={send}
        onStop={cancelMessage}
        placeholder="Ask about the data…"
        renderReply={(m, streaming) => <AnswerBody content={m.text} queries={byId.get(m.id)?.queries ?? []} streaming={streaming} />}
        selectedId={selectedId ?? latestAnswer}
        status={chatStatus({ isRunning, messages, hasError: Boolean(threadError) })}
        thinkingLabel="Querying the data…"
      />
      {recording ? <RecordingNotice /> : null}
    </div>
  );
}
