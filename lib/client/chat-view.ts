import { pairToolActivity, type AssistantMessage, type Message } from "@openuidev/react-headless";
import type { ChatStatus } from "@/components/kokonutui/ai-chat";
import { parseQueryOutput, type QueryView } from "./query-activity";

export function chatStatus(s: { isRunning: boolean; messages: Message[]; hasError: boolean }): ChatStatus {
  if (s.isRunning) {
    // Tool results are their own messages; look past them to the latest visible turn.
    const latest = s.messages.findLast((m) => m.role === "user" || m.role === "assistant");
    return latest?.role === "assistant" ? "streaming" : "submitted";
  }
  return s.hasError ? "error" : "ready";
}

export type QueryActivity = {
  id: string;
  status: "streaming" | "executing" | "complete" | "error";
  sql: string;
  purpose: string;
  view: QueryView | null;
};

/** The run_query calls behind one answer, oldest first, with parsed results. */
export function queriesFor(
  message: AssistantMessage,
  all: ReadonlyArray<Message>,
  executing?: ReadonlySet<string>,
): QueryActivity[] {
  return pairToolActivity(message, all, executing)
    .filter((a) => a.toolName === "run_query")
    .map((a) => {
      const input = (a.input ?? {}) as { sql?: string; purpose?: string };
      const view = a.status === "complete" || a.status === "error" ? parseQueryOutput(a.result) : null;
      return { id: a.id, status: a.status, sql: view?.sql ?? input.sql ?? "", purpose: input.purpose ?? "", view };
    });
}

const csvCell = (v: unknown) => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** A query result as CSV, for the Copy button. */
export function toCsv(view: Extract<QueryView, { kind: "result" }>): string {
  return [view.columns.join(","), ...view.rows.map((r) => view.columns.map((c) => csvCell(r[c])).join(","))].join("\n");
}

export function errorText(err: unknown): string | null {
  if (!err) return null;
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  const m = (err as { message?: unknown }).message;
  return typeof m === "string" ? m : "Something went wrong.";
}

/** What Retry should re-ask, and which messages to remove first. */
export function retryPlan(messages: Message[], id: string): { question: string; remove: string[] } | null {
  const i = messages.findIndex((m) => m.id === id);
  if (i === -1) return null;
  const qIndex = messages[i].role === "user" ? i : messages.slice(0, i).findLastIndex((m) => m.role === "user");
  if (qIndex === -1) return null;
  const question = messages[qIndex];
  return {
    question: typeof question.content === "string" ? question.content : "",
    remove: messages.slice(qIndex).map((m) => m.id),
  };
}

/** One visible answer: every assistant step between two questions. */
export type Answer = {
  /** The first step's id: stable while later steps stream in. */
  id: string;
  afterUserId: string | null;
  stepIds: string[];
  /** The latest step's text: the OpenUI response (earlier steps rarely have any). */
  content: string;
  queries: QueryActivity[];
};

/**
 * With several tool steps, one turn arrives as several assistant messages
 * (tool calls first, final text last). Group them so the chat shows one
 * answer and the inspect panel sees all of its queries.
 */
export function groupAnswers(messages: ReadonlyArray<Message>, executing?: ReadonlySet<string>): Answer[] {
  const answers: Answer[] = [];
  let lastUser: string | null = null;
  let current: Answer | null = null;
  for (const m of messages) {
    if (m.role === "user") {
      lastUser = m.id;
      current = null;
    } else if (m.role === "assistant") {
      if (!current) {
        current = { id: m.id, afterUserId: lastUser, stepIds: [], content: "", queries: [] };
        answers.push(current);
      }
      current.stepIds.push(m.id);
      const text = typeof m.content === "string" ? m.content : "";
      if (text) current.content = text;
      current.queries.push(...queriesFor(m as AssistantMessage, messages, executing));
    }
  }
  return answers;
}

/** The answer that should get follow-up suggestions, with what the suggestion call needs. */
export type FollowUpTarget = {
  /** Stable across save and reload (message ids aren't): derived from the question and answer text. */
  key: string;
  question: string;
  queries: string[];
  /** The last result's header and first rows, so suggestions don't ask what the answer already shows. */
  findings: string;
};

const FINDINGS_ROWS = 5;
const FINDINGS_MAX_CHARS = 800;

/** Small, fast string hash (djb2); only used as a cache key. */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Identifies an answer by what it says. Message ids change between the live
 * chat and the saved one, so anything kept per answer uses this.
 */
export const answerKey = (question: string, content: string): string => hash(`${question}\n${content}`);

/** The key of the latest answer in a conversation, or null when it has no text. */
export function latestAnswerKey(messages: ReadonlyArray<Message>): string | null {
  const latest = groupAnswers(messages).at(-1);
  if (!latest?.content.trim()) return null;
  return answerKey(questionBefore(messages, latest), latest.content);
}

export function questionBefore(messages: ReadonlyArray<Message>, answer: Answer): string {
  const asked = messages.find((m) => m.id === answer.afterUserId);
  return typeof asked?.content === "string" ? asked.content : "";
}

/**
 * Follow-ups belong to the latest answer, once it has finished and has text:
 * not while it streams, not after an error, and not when a newer question is
 * still waiting for its answer.
 */
export function followUpTarget(
  messages: ReadonlyArray<Message>,
  state: { isRunning: boolean; hasError: boolean },
): FollowUpTarget | null {
  if (state.isRunning || state.hasError) return null;
  const latest = groupAnswers(messages).at(-1);
  if (!latest?.content.trim() || !latest.afterUserId) return null;
  const lastUser = messages.findLast((m) => m.role === "user");
  if (lastUser?.id !== latest.afterUserId) return null;
  const question = typeof lastUser.content === "string" ? lastUser.content : "";
  if (!question.trim()) return null;
  const last = latest.queries.findLast((q) => q.view?.kind === "result")?.view;
  const findings =
    last?.kind === "result"
      ? [last.columns.join(", "), ...last.rows.slice(0, FINDINGS_ROWS).map((r) => last.columns.map((c) => r[c] ?? "").join(", "))]
          .join("\n")
          .slice(0, FINDINGS_MAX_CHARS)
      : "";
  return {
    key: answerKey(question, latest.content),
    question,
    queries: latest.queries.map((q) => q.purpose).filter(Boolean).slice(0, 5),
    findings,
  };
}
