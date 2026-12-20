import { describe, expect, it } from "vitest";
import type { Message } from "@openuidev/react-headless";
import { chatStatus, queriesFor, toCsv, errorText } from "@/lib/client/chat-view";

const user = { id: "u", role: "user", content: "q" } as Message;
const asst = (id: string, content = "") =>
  ({
    id,
    role: "assistant",
    content,
    toolCalls: [{ id: `${id}-c`, type: "function", function: { name: "run_query", arguments: '{"sql":"SELECT 1","purpose":"p"}' } }],
  }) as Message;
const toolMsg = (callId: string, content: string) => ({ id: `t-${callId}`, role: "tool", toolCallId: callId, content }) as Message;
const result = { sql: "SELECT region, profit FROM t", columns: ["region", "profit"], rows: [{ region: "West", profit: 1.5 }, { region: 'Say "hi", ok', profit: null }], rowCount: 2, truncated: false, durationMs: 4 };

describe("chatStatus", () => {
  it("maps thread state to the chat component's status", () => {
    expect(chatStatus({ isRunning: false, messages: [user], hasError: false })).toBe("ready");
    expect(chatStatus({ isRunning: true, messages: [user], hasError: false })).toBe("submitted");
    expect(chatStatus({ isRunning: true, messages: [user, asst("a", "x")], hasError: false })).toBe("streaming");
    expect(chatStatus({ isRunning: false, messages: [user], hasError: true })).toBe("error");
  });

  it("treats an answer followed by its tool result as streaming", () => {
    expect(chatStatus({ isRunning: true, messages: [user, asst("a"), toolMsg("a-c", "{}")], hasError: false })).toBe("streaming");
  });
});

describe("queriesFor", () => {
  it("pairs an answer's run_query calls with their parsed results", () => {
    const a = asst("a");
    const all = [user, a, toolMsg("a-c", JSON.stringify(result))];
    const qs = queriesFor(a as never, all);
    expect(qs).toHaveLength(1);
    expect(qs[0]).toMatchObject({ status: "complete", view: { kind: "result", rowCount: 2 } });
  });

  it("reports a running query with its SQL and no result yet", () => {
    const a = asst("a");
    const qs = queriesFor(a as never, [user, a]);
    expect(qs[0]).toMatchObject({ status: "streaming", sql: "SELECT 1", view: null });
  });
});

describe("toCsv", () => {
  it("writes a header and quotes values with commas or quotes", () => {
    expect(toCsv({ kind: "result", ...result })).toBe('region,profit\nWest,1.5\n"Say ""hi"", ok",');
  });
});

describe("errorText", () => {
  it("prefers the server's message", () => {
    expect(errorText(new Error("You've reached the demo limit"))).toBe("You've reached the demo limit");
    expect(errorText("plain")).toBe("plain");
    expect(errorText(null)).toBeNull();
  });
});

describe("retryPlan", async () => {
  const { retryPlan } = await import("@/lib/client/chat-view");
  const q1 = { id: "q1", role: "user", content: "first" } as Message;
  const a1 = asst("a1", "answer");
  const q2 = { id: "q2", role: "user", content: "second" } as Message;

  it("retrying an answer re-asks the question before it and removes both", () => {
    expect(retryPlan([q1, a1], "a1")).toEqual({ question: "first", remove: ["q1", "a1"] });
  });

  it("retrying a failed question re-asks that question", () => {
    expect(retryPlan([q1, a1, q2], "q2")).toEqual({ question: "second", remove: ["q2"] });
  });

  it("returns null for an unknown id", () => {
    expect(retryPlan([q1], "nope")).toBeNull();
  });
});

describe("groupAnswers", async () => {
  const { groupAnswers } = await import("@/lib/client/chat-view");
  const q = (id: string) => ({ id, role: "user", content: id }) as Message;

  it("joins consecutive assistant steps of one turn into one answer with all its queries", () => {
    const step1 = asst("s1"); // tool call, no text
    const step2 = asst("s2"); // second tool call, no text
    const final = { id: "s3", role: "assistant", content: "chart" } as Message;
    const msgs = [q("q1"), step1, toolMsg("s1-c", JSON.stringify(result)), step2, toolMsg("s2-c", JSON.stringify(result)), final];
    const answers = groupAnswers(msgs);
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ id: "s1", content: "chart", afterUserId: "q1" });
    expect(answers[0].queries.map((x) => x.id)).toEqual(["s1-c", "s2-c"]);
  });

  it("groups a redone reply into one answer showing the redo's text and both rounds' queries", () => {
    const first = { id: "s2", role: "assistant", content: "first answer" } as Message;
    const redo = { id: "s4", role: "assistant", content: "redone answer" } as Message;
    const msgs = [q("q1"), asst("s1"), toolMsg("s1-c", JSON.stringify(result)), first, asst("s3"), toolMsg("s3-c", JSON.stringify(result)), redo];
    const answers = groupAnswers(msgs);
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ content: "redone answer", afterUserId: "q1" });
    expect(answers[0].queries.map((x) => x.id)).toEqual(["s1-c", "s3-c"]);
  });

  it("keeps separate turns separate", () => {
    const msgs = [q("q1"), { id: "a1", role: "assistant", content: "one" } as Message, q("q2"), { id: "a2", role: "assistant", content: "two" } as Message];
    expect(groupAnswers(msgs).map((a) => [a.id, a.content])).toEqual([["a1", "one"], ["a2", "two"]]);
  });
});

describe("followUpTarget", async () => {
  const { followUpTarget } = await import("@/lib/client/chat-view");
  const q = (id: string, content = id) => ({ id, role: "user", content }) as Message;
  const a = (id: string, content = "root = Card()") => ({ id, role: "assistant", content }) as Message;
  const idle = { isRunning: false, hasError: false };

  it("targets the latest finished answer with its question and query purposes", () => {
    const step = { ...asst("s1"), toolCalls: [{ id: "s1-c", type: "function", function: { name: "run_query", arguments: JSON.stringify({ sql: "SELECT 1", purpose: "Profit by region" }) } }] } as Message;
    const msgs = [q("q1", "Profit by region?"), step, toolMsg("s1-c", JSON.stringify(result)), a("a2")];
    expect(followUpTarget(msgs, idle)).toMatchObject({ question: "Profit by region?", queries: ["Profit by region"] });
  });

  it("summarises the last result's first rows for the suggestion call", () => {
    const step = { ...asst("s1"), toolCalls: [{ id: "s1-c", type: "function", function: { name: "run_query", arguments: '{"sql":"x","purpose":"p"}' } }] } as Message;
    const target = followUpTarget([q("q1"), step, toolMsg("s1-c", JSON.stringify(result)), a("a2")], idle)!;
    expect(target.findings).toBe('region, profit\nWest, 1.5\nSay "hi", ok, ');
  });

  it("keys the answer by its text, so the key survives the chat being saved and reloaded", () => {
    const live = followUpTarget([q("q1", "Profit?"), a("live-id", "root = Card()")], idle)!;
    const reloaded = followUpTarget([q("other-id", "Profit?"), a("saved-id", "root = Card()")], idle)!;
    expect(live.key).toBe(reloaded.key);
    expect(followUpTarget([q("q1", "Profit?"), a("x", "root = Table()")], idle)!.key).not.toBe(live.key);
  });

  it("is null while an answer is streaming, after an error, or when a question is unanswered", () => {
    const msgs = [q("q1"), a("a1")];
    expect(followUpTarget(msgs, { isRunning: true, hasError: false })).toBeNull();
    expect(followUpTarget(msgs, { isRunning: false, hasError: true })).toBeNull();
    expect(followUpTarget([...msgs, q("q2")], idle)).toBeNull();
    expect(followUpTarget([], idle)).toBeNull();
  });

  it("is null for an answer with no text (stopped before it wrote anything)", () => {
    expect(followUpTarget([q("q1"), a("a1", "")], idle)).toBeNull();
  });
});
