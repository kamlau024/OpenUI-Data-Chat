"use client";

import { ChatProvider, useThread, useToolActivities, type AssistantMessage, type Message } from "@openuidev/react-headless";
import { Renderer } from "@openuidev/react-lang";
import { library, ThemeProvider } from "@openuidev/intelligent-ui-library";
import { useState } from "react";
import { llm } from "@/lib/client/llm";
import { parseQueryOutput } from "@/lib/client/query-activity";

function AssistantBubble({ message, all, streaming }: { message: AssistantMessage; all: Message[]; streaming: boolean }) {
  const activities = useToolActivities(message, all);
  return (
    <div className="space-y-2">
      {activities.map((a) => {
        const q = a.status === "complete" || a.status === "error" ? parseQueryOutput(a.result) : null;
        return (
          <pre key={a.id} data-testid="tool-activity" className="text-xs bg-zinc-100 p-2 rounded whitespace-pre-wrap">
            {a.toolName} [{a.status}] {q?.sql ?? (a.input as { sql?: string })?.sql}
            {q?.kind === "result" ? ` → ${q.rowCount} rows, ${q.durationMs} ms` : ""}
            {q?.kind === "error" ? ` → error: ${q.error}` : ""}
          </pre>
        );
      })}
      {message.content ? <Renderer response={message.content} library={library} isStreaming={streaming} /> : null}
    </div>
  );
}

function Thread() {
  const { messages, isRunning, processMessage, threadError } = useThread();
  const [text, setText] = useState("");
  const send = () => {
    const q = text.trim();
    if (!q || isRunning) return;
    setText("");
    void processMessage({ role: "user", content: q });
  };
  return (
    <div className="mx-auto max-w-3xl p-6 space-y-4">
      {messages.map((m, i) =>
        m.role === "user" ? (
          <div key={m.id} className="text-right">{typeof m.content === "string" ? m.content : ""}</div>
        ) : m.role === "assistant" ? (
          <AssistantBubble key={m.id} message={m} all={messages} streaming={isRunning && i === messages.length - 1} />
        ) : null,
      )}
      {threadError ? <p className="text-red-600">{String(threadError.message ?? threadError)}</p> : null}
      <div className="flex gap-2">
        <textarea className="flex-1 border rounded p-2" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="border rounded px-4" onClick={send} disabled={isRunning}>Send</button>
      </div>
    </div>
  );
}

export function ChatRoot() {
  return (
    <ChatProvider llm={llm}>
      <ThemeProvider mode="light">
        <Thread />
      </ThemeProvider>
    </ChatProvider>
  );
}
